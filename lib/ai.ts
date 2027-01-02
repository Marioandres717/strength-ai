import type {
  GenerateOnDemandWorkoutInput,
  OnDemandWorkoutGenerationContext,
} from "../src/types/on-demand-workout"
import { constraintsSchema } from "../src/types/on-demand-workout"
import {
  exerciseTargetSchema,
  workoutBlockSchema,
  type WorkoutBlock,
  workoutEffortSchema,
} from "../src/types/workout-blocks"
import {
  ON_DEMAND_WORKOUT_GENERATION_PROMPT,
  LOCAL_WORKOUT_CHOICES_PROMPT,
  ON_DEMAND_WORKOUT_RECONSIDERATION_PROMPT,
  FLAT_WORKOUT_RECONSIDERATION_PROMPT,
  FLAT_WORKOUT_GENERATION_PROMPT,
  buildOnDemandWorkoutUserMessage,
} from "./prompts"
import Anthropic, {
  APIError as AnthropicAPIError,
  AuthenticationError as AnthropicAuthenticationError,
  RateLimitError as AnthropicRateLimitError,
} from "@anthropic-ai/sdk"
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod"
import OpenAI, {
  APIError as OpenAIAPIError,
  AuthenticationError as OpenAIAuthenticationError,
  RateLimitError as OpenAIRateLimitError,
} from "openai"
import { zodTextFormat } from "openai/helpers/zod"
import { z } from "zod"
import { estimateOnDemandWorkoutDuration } from "./onDemandWorkoutDuration"
import { generationWorkoutDuration } from "./onDemandWorkoutProgramming"
import { planLocalLayout } from "./onDemandWorkoutLayout"
import {
  hasExerciseEquipment,
  missingTargetCoverage,
  parseRepRangeLower,
  parseRepRangeUpper,
  planCoverageTargets,
  sessionCoverageTargets,
} from "./rules"
import type { CoverageTarget } from "./rules"
import {
  ADAPTATION_PROMPT,
  PLAN_GENERATION_PROMPT,
  PLAN_SESSION_REPAIR_PROMPT,
  SWAP_PROMPT,
  buildAdaptationUserMessage,
  buildPlanUserMessage,
  buildSwapUserMessage,
} from "./prompts"

// ── Model ──────────────────────────────────────────────────────────────────────
const ANTHROPIC_MODEL = "claude-sonnet-4-6" as const
const OPENAI_MODEL = "gpt-4o-mini" as const

// ── Error types ────────────────────────────────────────────────────────────────
export type AIErrorCode =
  | "MISSING_API_KEY"
  | "VALIDATION_ERROR"
  | "EXERCISE_NAME_MISMATCH"
  | "API_ERROR"
  | "RATE_LIMITED"

export class AICallError extends Error {
  readonly code: AIErrorCode

  constructor(code: AIErrorCode, message: string, cause?: unknown) {
    super(message)
    this.name = "AICallError"
    this.code = code
    this.cause = cause
  }
}

// ── Client singleton ───────────────────────────────────────────────────────────
// ── Input types ────────────────────────────────────────────────────────────────
// Input types are plain TS interfaces — they come from our own DB, not from AI,
// so runtime validation via Zod is not needed here.

export interface ExerciseLibraryEntry {
  id: string
  name: string
  movement: "squat" | "hinge" | "push" | "pull" | "carry" | "isolation"
  primaryMuscles: string[]
  equipment: string[]
}

export interface PlanGenerationInput {
  goal: "strength" | "hypertrophy" | "both" | "recomp" | "fat_loss"
  experience: "beginner" | "intermediate" | "advanced"
  equipment: string[]
  sessionsPerWeek: number
  sessionLengthMin: number
  customDirectives?: string
  exerciseLibrary: ExerciseLibraryEntry[]
}

export interface PlannedExerciseSummary {
  exerciseName: string
  sets: number
  repRange: string
  loadKg: number
  rirTarget: number
  restSeconds: number
}

export interface SessionPlanSummary {
  dayLabel: string
  focus: "strength" | "hypertrophy" | "mixed"
  exercises: PlannedExerciseSummary[]
}

export interface SetLogSummary {
  exerciseName: string
  setNumber: number
  weightKg: number
  reps: number
  rirActual: number | null
}

export interface SessionLogSummary {
  dayLabel: string
  focus: "strength" | "hypertrophy" | "mixed"
  fatigueRating: number | null
  notes: string | null
  sets: SetLogSummary[]
}

export interface AdaptationInput {
  weekNumber: number
  sessions: SessionPlanSummary[]
  logs: SessionLogSummary[]
  exerciseLibrary: ExerciseLibraryEntry[]
}

export interface SwapInput {
  exerciseToReplace: ExerciseLibraryEntry
  sessionContext: PlannedExerciseSummary[]
  availableEquipment: string[]
  exerciseLibrary: ExerciseLibraryEntry[]
}

// ── Output Zod schemas ─────────────────────────────────────────────────────────
// These validate AI responses at runtime. Types are inferred — not written by hand.
// Schemas and types must always evolve together, so they live in the same file.

const FocusSchema = z.enum(["strength", "hypertrophy", "mixed"])

const PlannedExerciseOutputSchema = z.object({
  exerciseName: z.string(),
  orderIndex: z.number().int().min(0),
  sets: z.number().int().min(1).max(10),
  repRange: z.string(),
  loadKg: z.number().min(0),
  rirTarget: z.number().int().min(0).max(5),
  restSeconds: z.number().int().min(30).max(600),
  coachNote: z.string(),
})

const SessionOutputSchema = z.object({
  dayLabel: z.string(),
  focus: FocusSchema,
  exercises: z.array(PlannedExerciseOutputSchema),
})

const WeekOutputSchema = z.object({
  weekNumber: z.number().int().min(1).max(4),
  sessions: z.array(SessionOutputSchema),
})

export const PlanGenerationSchema = z.object({
  program: z.object({
    name: z.string(),
    weeksTotal: z.literal(4),
    sessionsPerWeek: z.number().int().min(1).max(7),
    aiRationale: z.string(),
  }),
  weeks: z.array(WeekOutputSchema).min(4).max(4),
})

const PlanSessionDraftSchema = SessionOutputSchema.extend({
  trainingTargets: z
    .array(z.enum(planCoverageTargets))
    .min(1)
    .max(planCoverageTargets.length),
  exercises: z.array(PlannedExerciseOutputSchema).min(1),
})
const PlanWeekDraftSchema = WeekOutputSchema.extend({
  sessions: z.array(PlanSessionDraftSchema),
})
export const PlanDraftSchema = PlanGenerationSchema.extend({
  weeks: z.array(PlanWeekDraftSchema).length(4),
})
export const PlanRepairSchema = z.object({
  replacements: z.array(
    z.object({ slotId: z.string(), session: PlanSessionDraftSchema })
  ),
})
type PlanSessionDraft = z.infer<typeof PlanSessionDraftSchema>

export const AdaptationSchema = z.object({
  changes: z.array(
    z.object({
      sessionDayLabel: z.string(),
      exerciseName: z.string(),
      field: z.enum([
        "sets",
        "repRange",
        "loadKg",
        "rirTarget",
        "restSeconds",
        "exerciseSwap",
      ]),
      oldValue: z.union([z.string(), z.number()]),
      newValue: z.union([z.string(), z.number()]),
      reason: z.string(),
    })
  ),
  reasoning: z.string(),
})

export const SwapSchema = z.object({
  candidates: z
    .array(
      z.object({
        exerciseName: z.string(),
        rank: z.number().int().min(1).max(3),
        reason: z.string(),
      })
    )
    .min(1)
    .max(3),
  reasoning: z.string(),
})

export type PlanGenerationOutput = z.infer<typeof PlanGenerationSchema>
export type AdaptationOutput = z.infer<typeof AdaptationSchema>
export type SwapOutput = z.infer<typeof SwapSchema>

// ── Logging ────────────────────────────────────────────────────────────────────

function logSuccess(
  fnName: string,
  latencyMs: number,
  summary: string,
  operation?: AIOperation
): void {
  console.warn(
    `[AI] ${fnName} ${providerLabel(operation)} completed in ${latencyMs}ms | ${summary}`
  )
}

function logFailure(
  fnName: string,
  latencyMs: number,
  error: string,
  operation?: AIOperation
): void {
  console.error(
    `[AI] ${fnName} ${providerLabel(operation)} failed in ${latencyMs}ms | ${error}`
  )
}

// ── SDK error wrapping ─────────────────────────────────────────────────────────

export type AIProviderName = "anthropic" | "openai" | "ollama"
type AIOperation = "default" | "on-demand"

interface StructuredGenerationRequest<T> {
  systemPrompt: string
  userPrompt: string
  schemaName: string
  schema: z.ZodType<T>
  maxOutputTokens: number
  model?: string
  maxRetries?: number
  timeout?: number
}

interface AIProvider {
  generateObject<T>(request: StructuredGenerationRequest<T>): Promise<T>
}

export function resolveAIProvider(
  value = process.env.AI_PROVIDER
): AIProviderName {
  if (!value || value === "anthropic") return "anthropic"
  if (value === "openai" || value === "ollama") return value

  throw new AICallError(
    "API_ERROR",
    `Unsupported AI_PROVIDER "${value}". Use "anthropic", "openai", or "ollama".`
  )
}

export function ollamaConfiguration(operation: AIOperation = "default"): {
  baseUrl: string
  model: string
  timeout: number
  numCtx: number
} {
  const baseUrl = process.env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434"
  const modelVariable =
    operation === "on-demand" ? "OLLAMA_ON_DEMAND_MODEL" : "OLLAMA_MODEL"
  const model = process.env[modelVariable] ?? "qwen3:14b"
  const positiveInteger = (name: string, fallback: number): number => {
    const value = Number(process.env[name] ?? fallback)
    if (!Number.isSafeInteger(value) || value <= 0 || value > 2147483647) {
      throw new AICallError(
        "API_ERROR",
        `${name} must be a positive integer no greater than 2147483647`
      )
    }
    return value
  }
  try {
    const url = new URL(baseUrl)
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw new Error("Invalid URL")
  } catch {
    throw new AICallError(
      "API_ERROR",
      "OLLAMA_BASE_URL must be an HTTP(S) URL without credentials, query, or fragment"
    )
  }
  if (!model.trim())
    throw new AICallError("API_ERROR", `${modelVariable} must not be empty`)
  return {
    baseUrl: baseUrl.replace(/\/+$/, ""),
    model,
    timeout: positiveInteger("OLLAMA_TIMEOUT_MS", 300000),
    numCtx: positiveInteger("OLLAMA_NUM_CTX", 32768),
  }
}

export function validateAIConfiguration(
  operation: AIOperation = "default"
): void {
  const name = resolveAIProvider()
  if (name === "ollama") {
    ollamaConfiguration(operation)
    return
  }
  const keyName = name === "openai" ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY"
  const key = process.env[keyName]?.trim()
  if (!key || key === "your_api_key_here")
    throw new AICallError(
      "MISSING_API_KEY",
      `Configure ${keyName} before generating.`
    )
}

function providerLabel(operation?: AIOperation): string {
  const name = resolveAIProvider()
  const model =
    name === "ollama"
      ? ollamaConfiguration(operation).model
      : name === "openai"
        ? (process.env.OPENAI_MODEL ?? OPENAI_MODEL)
        : (process.env.ANTHROPIC_MODEL ?? ANTHROPIC_MODEL)
  return `provider=${name} model=${model}`
}

class OllamaProvider implements AIProvider {
  constructor(
    private readonly config: ReturnType<typeof ollamaConfiguration>
  ) {}

  async generateObject<T>(request: StructuredGenerationRequest<T>): Promise<T> {
    const config = this.config
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), config.timeout)
    try {
      const response = await fetch(`${config.baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          model: config.model,
          messages: [
            { role: "system", content: request.systemPrompt },
            { role: "user", content: request.userPrompt },
          ],
          stream: false,
          think: false,
          format: z.toJSONSchema(request.schema),
          options: {
            temperature: 0,
            num_predict: request.maxOutputTokens,
            num_ctx: config.numCtx,
          },
        }),
      })
      if (!response.ok)
        throw new AICallError(
          "API_ERROR",
          response.status === 404
            ? `Ollama model ${config.model} is unavailable. Run ollama pull ${config.model} and check OLLAMA_BASE_URL.`
            : `Ollama request failed (HTTP ${response.status}). Check the Ollama server.`
        )
      try {
        const envelope = z
          .object({
            done: z.literal(true),
            done_reason: z.string().optional(),
            message: z.object({ content: z.string().min(1) }),
          })
          .parse(await response.json())
        if (envelope.done_reason === "length")
          throw new Error("Truncated output")
        return request.schema.parse(JSON.parse(envelope.message.content))
      } catch (error) {
        if (controller.signal.aborted) throw error
        throw new AICallError(
          "VALIDATION_ERROR",
          "Ollama returned incomplete or invalid structured output",
          error
        )
      }
    } catch (error) {
      if (error instanceof AICallError) throw error
      throw new AICallError(
        "API_ERROR",
        controller.signal.aborted
          ? `Ollama exceeded the ${config.timeout}ms deadline. Adjust OLLAMA_TIMEOUT_MS or use a smaller model.`
          : "Cannot reach Ollama. Start Ollama and check OLLAMA_BASE_URL.",
        error
      )
    } finally {
      clearTimeout(timer)
    }
  }
}

class AnthropicProvider implements AIProvider {
  private client: Anthropic | null = null

  private getClient(): Anthropic {
    if (!this.client) {
      const apiKey = process.env.ANTHROPIC_API_KEY
      if (!apiKey) {
        throw new AICallError(
          "MISSING_API_KEY",
          "ANTHROPIC_API_KEY environment variable is not set"
        )
      }
      this.client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true })
    }
    return this.client
  }

  async generateObject<T>(request: StructuredGenerationRequest<T>): Promise<T> {
    const response = await this.getClient().messages.parse(
      {
        model: request.model ?? process.env.ANTHROPIC_MODEL ?? ANTHROPIC_MODEL,
        max_tokens: request.maxOutputTokens,
        temperature: 0,
        system: request.systemPrompt,
        messages: [{ role: "user", content: request.userPrompt }],
        output_config: { format: zodOutputFormat(request.schema) },
      },
      { maxRetries: request.maxRetries, timeout: request.timeout }
    )

    if (!response.parsed_output) {
      throw new AICallError(
        "VALIDATION_ERROR",
        "Anthropic returned no parsed structured output"
      )
    }
    return request.schema.parse(response.parsed_output)
  }
}

class OpenAIProvider implements AIProvider {
  private client: OpenAI | null = null

  private getClient(): OpenAI {
    if (!this.client) {
      const apiKey = process.env.OPENAI_API_KEY
      if (!apiKey) {
        throw new AICallError(
          "MISSING_API_KEY",
          "OPENAI_API_KEY environment variable is not set"
        )
      }
      this.client = new OpenAI({ apiKey })
    }
    return this.client
  }

  async generateObject<T>(request: StructuredGenerationRequest<T>): Promise<T> {
    const response = await this.getClient().responses.parse(
      {
        model: request.model ?? process.env.OPENAI_MODEL ?? OPENAI_MODEL,
        instructions: request.systemPrompt,
        input: request.userPrompt,
        max_output_tokens: request.maxOutputTokens,
        temperature: 0,
        store: false,
        text: { format: zodTextFormat(request.schema, request.schemaName) },
      },
      { maxRetries: request.maxRetries, timeout: request.timeout }
    )

    if (!response.output_parsed) {
      throw new AICallError(
        "VALIDATION_ERROR",
        "OpenAI returned no parsed structured output"
      )
    }
    return request.schema.parse(response.output_parsed)
  }
}

let provider: AIProvider | null = null
let configuredProvider: AIProviderName | null = null

function getProvider(operation: AIOperation = "default"): AIProvider {
  const providerName = resolveAIProvider()
  if (providerName === "ollama")
    return new OllamaProvider(ollamaConfiguration(operation))
  validateAIConfiguration(operation)
  if (!provider || configuredProvider !== providerName) {
    provider =
      providerName === "openai" ? new OpenAIProvider() : new AnthropicProvider()
    configuredProvider = providerName
  }
  return provider
}

function wrapProviderError(err: unknown, fnName: string): AICallError {
  if (err instanceof z.ZodError) {
    return new AICallError(
      "VALIDATION_ERROR",
      `${fnName}: AI response failed schema validation`,
      err
    )
  }
  if (
    err instanceof AnthropicRateLimitError ||
    err instanceof OpenAIRateLimitError
  ) {
    return new AICallError(
      "RATE_LIMITED",
      `${fnName}: rate limit exceeded`,
      err
    )
  }
  if (
    err instanceof AnthropicAuthenticationError ||
    err instanceof OpenAIAuthenticationError
  ) {
    return new AICallError(
      "MISSING_API_KEY",
      `${fnName}: authentication failed â€” check the configured provider API key`,
      err
    )
  }
  if (err instanceof AnthropicAPIError || err instanceof OpenAIAPIError) {
    return new AICallError(
      "API_ERROR",
      `${fnName}: API error (status ${err.status}) â€” ${err.message ?? ""}`,
      err
    )
  }
  return _wrapSDKError(err, fnName)
}

function _wrapSDKError(err: unknown, fnName: string): AICallError {
  if (err instanceof AnthropicRateLimitError) {
    return new AICallError(
      "RATE_LIMITED",
      `${fnName}: rate limit exceeded`,
      err
    )
  }
  if (err instanceof AnthropicAuthenticationError) {
    return new AICallError(
      "MISSING_API_KEY",
      `${fnName}: authentication failed — check ANTHROPIC_API_KEY`,
      err
    )
  }
  if (err instanceof AnthropicAPIError) {
    const msg = err.message ?? ""
    if (
      msg.includes("Failed to parse structured output") ||
      msg.includes("Validation issues")
    ) {
      return new AICallError(
        "VALIDATION_ERROR",
        `${fnName}: AI response failed schema validation — ${msg}`,
        err
      )
    }
    return new AICallError(
      "API_ERROR",
      `${fnName}: API error (status ${err.status}) — ${msg}`,
      err
    )
  }
  return new AICallError(
    "API_ERROR",
    `${fnName}: unexpected error — ${String(err)}`,
    err
  )
}

// ── Exercise name resolution ───────────────────────────────────────────────────
// Pure function — no DB access. Applied after every generatePlan and swapExercise
// call to ensure AI-returned names map to canonical library names.

function buildNameIndex(
  library: ExerciseLibraryEntry[]
): Map<string, ExerciseLibraryEntry> {
  return new Map(library.map((e) => [e.name.toLowerCase().trim(), e]))
}

function normalizeTokens(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .split(/\s+/)
    .sort()
    .join(" ")
}

function diceSimilarity(a: string, b: string): number {
  if (a === b) return 1
  if (a.length < 2 || b.length < 2) return 0
  const bigrams = (s: string): Set<string> => {
    const set = new Set<string>()
    for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2))
    return set
  }
  const ba = bigrams(a)
  const bb = bigrams(b)
  let intersection = 0
  for (const bg of ba) {
    if (bb.has(bg)) intersection++
  }
  return (2 * intersection) / (ba.size + bb.size)
}

// Exported for unit testing.
export function resolveExerciseName(
  aiName: string,
  library: ExerciseLibraryEntry[],
  index: Map<string, ExerciseLibraryEntry>
): string {
  // Tier 1: exact case-insensitive match
  const t1 = index.get(aiName.toLowerCase().trim())
  if (t1) return t1.name

  // Tier 2: normalized token match (sort tokens, strip punctuation)
  const normalizedAi = normalizeTokens(aiName)
  const t2 = library.find((e) => normalizeTokens(e.name) === normalizedAi)
  if (t2) return t2.name

  // Tier 3: best Dice coefficient similarity ≥ 0.6
  let bestScore = 0
  let bestEntry: ExerciseLibraryEntry | null = null
  for (const entry of library) {
    const score = diceSimilarity(normalizedAi, normalizeTokens(entry.name))
    if (score > bestScore) {
      bestScore = score
      bestEntry = entry
    }
  }
  if (bestScore >= 0.6 && bestEntry !== null) {
    console.warn(
      `[AI] Exercise name fuzzy-matched: "${aiName}" → "${bestEntry.name}" (score: ${bestScore.toFixed(2)})`
    )
    return bestEntry.name
  }

  throw new AICallError(
    "EXERCISE_NAME_MISMATCH",
    `AI returned exercise name "${aiName}" that does not match any entry in the exercise library`
  )
}

function resolveNamesInSwap(
  output: SwapOutput,
  library: ExerciseLibraryEntry[]
): SwapOutput {
  const index = buildNameIndex(library)
  return {
    ...output,
    candidates: output.candidates.map((c) => ({
      ...c,
      exerciseName: resolveExerciseName(c.exerciseName, library, index),
    })),
  }
}

// ── Exported functions ─────────────────────────────────────────────────────────
// All provider calls go through these four functions only.
// Never import or call a provider SDK directly from routes or server functions.

function reviewPlanSession(
  session: PlanSessionDraft,
  library: ExerciseLibraryEntry[],
  index: Map<string, ExerciseLibraryEntry>,
  eligible: Map<string, ExerciseLibraryEntry>,
  budget: number
) {
  const problems: string[] = []
  const entries: ExerciseLibraryEntry[] = []
  const exercises = session.exercises.map((exercise) => {
    let name = exercise.exerciseName
    try {
      name = resolveExerciseName(name, library, index)
    } catch (error) {
      if (
        !(error instanceof AICallError) ||
        error.code !== "EXERCISE_NAME_MISMATCH"
      )
        throw error
    }
    const entry = eligible.get(name)
    if (entry) entries.push(entry)
    else problems.push(`unavailable exercise: ${name}`)
    return { ...exercise, exerciseName: name }
  })
  const targets = [
    ...new Set([
      ...session.trainingTargets,
      ...sessionCoverageTargets(session.dayLabel),
    ]),
  ]
  const missing = missingTargetCoverage(targets, entries)
  if (missing.length) problems.push(`missing ${missing.join(", ")}`)
  const ordered = [...exercises].sort((a, b) => a.orderIndex - b.orderIndex)
  if (
    ordered.some(
      ({ repRange }) =>
        !/^[1-9]\d*(?:\s*[-–]\s*[1-9]\d*)?$/.test(repRange.trim()) ||
        parseRepRangeLower(repRange) > parseRepRangeUpper(repRange)
    )
  ) {
    problems.push(
      "use positive numeric rep counts or ranges in ascending order"
    )
  } else {
    const seconds = estimateOnDemandWorkoutDuration(ordered)
    if (seconds > budget)
      problems.push(
        `estimated ${seconds} seconds exceeds the ${budget}-second limit by ${seconds - budget} seconds`
      )
  }
  return { session: { ...session, exercises }, targets, problems }
}

export async function generatePlan(
  input: PlanGenerationInput
): Promise<PlanGenerationOutput> {
  const aiProvider = getProvider()
  const start = Date.now()
  const schema = PlanDraftSchema.extend({
    program: PlanDraftSchema.shape.program.extend({
      sessionsPerWeek: z.literal(input.sessionsPerWeek),
    }),
    weeks: z
      .array(
        PlanWeekDraftSchema.extend({
          sessions: z
            .array(PlanSessionDraftSchema)
            .length(input.sessionsPerWeek),
        })
      )
      .length(4),
  })

  try {
    const eligible = input.exerciseLibrary.filter((exercise) =>
      hasExerciseEquipment(exercise.equipment, input.equipment)
    )
    if (!eligible.length)
      throw new AICallError(
        "VALIDATION_ERROR",
        "No exercises in the library match your available equipment."
      )

    const userPrompt = buildPlanUserMessage({
      ...input,
      exerciseLibrary: eligible,
    })
    const byName = new Map(
      eligible.map((exercise) => [exercise.name, exercise])
    )
    const index = buildNameIndex(input.exerciseLibrary)
    const budget = input.sessionLengthMin * 60
    const review = (session: PlanSessionDraft) =>
      reviewPlanSession(session, input.exerciseLibrary, index, byName, budget)
    const output = await aiProvider.generateObject({
      systemPrompt: PLAN_GENERATION_PROMPT,
      userPrompt,
      schemaName: "workout_plan",
      schema,
      maxOutputTokens: 16000,
    })
    if (new Set(output.weeks.map((week) => week.weekNumber)).size !== 4)
      throw new AICallError(
        "VALIDATION_ERROR",
        "The generated plan must contain each of weeks 1 through 4. Please try again."
      )

    const repairs = new Map<
      string,
      {
        weekNumber: number
        sessionNumber: number
        session: PlanSessionDraft
        requiredTargets: CoverageTarget[]
        problems: string[]
      }
    >()
    for (const week of output.weeks) {
      week.sessions = week.sessions.map((session, slot) => {
        const reviewed = review(session)
        if (reviewed.problems.length) {
          const requiredTargets = reviewed.targets.filter(
            (target) => !missingTargetCoverage([target], eligible).length
          )
          if (requiredTargets.length < reviewed.targets.length)
            reviewed.problems.push(
              "The catalog cannot support every original target. Use an accurate narrower label and keep all supported targets."
            )
          repairs.set(`w${week.weekNumber}-s${slot + 1}`, {
            weekNumber: week.weekNumber,
            sessionNumber: slot + 1,
            session: reviewed.session,
            requiredTargets,
            problems: reviewed.problems,
          })
        }
        return reviewed.session
      })
    }

    if (repairs.size) {
      const slots = [...repairs.keys()]
      const replacement = await aiProvider.generateObject({
        systemPrompt: PLAN_SESSION_REPAIR_PROMPT,
        userPrompt:
          userPrompt +
          "\n\nRepair these sessions only:\n" +
          JSON.stringify(
            [...repairs].map(([slotId, repair]) => ({
              slotId,
              ...repair,
              ...(aiProvider instanceof OllamaProvider && {
                requiredExerciseChoices: repair.requiredTargets.map(
                  (target) => ({
                    target,
                    includeAtLeastOneOf: eligible
                      .filter(
                        (entry) =>
                          !missingTargetCoverage([target], [entry]).length
                      )
                      .map((entry) => entry.name),
                  })
                ),
              }),
            }))
          ),
        schemaName: "workout_plan_session_repair",
        schema: PlanRepairSchema.extend({
          replacements: z
            .array(
              PlanRepairSchema.shape.replacements.element.extend({
                slotId: z.enum(slots),
              })
            )
            .length(slots.length),
        }),
        maxOutputTokens: 16000,
      })
      const bySlot = new Map(
        replacement.replacements.map(({ slotId, session }) => [slotId, session])
      )
      if (bySlot.size !== repairs.size)
        throw new AICallError(
          "VALIDATION_ERROR",
          "Plan correction must replace each requested session exactly once."
        )

      for (const week of output.weeks) {
        week.sessions = week.sessions.map((session, slot) => {
          const slotId = `w${week.weekNumber}-s${slot + 1}`
          const repair = repairs.get(slotId)
          const patch = bySlot.get(slotId)
          if (!repair || !patch) return session
          const reviewed = review({
            ...patch,
            focus: session.focus,
            trainingTargets: [
              ...new Set([...patch.trainingTargets, ...repair.requiredTargets]),
            ],
          })
          if (reviewed.problems.length)
            throw new AICallError(
              "VALIDATION_ERROR",
              `Week ${week.weekNumber}, session ${slot + 1} (${patch.dayLabel}): ${reviewed.problems.join(". ")}. Please try again.`
            )
          return reviewed.session
        })
      }
    }

    logSuccess("generatePlan", Date.now() - start, "validated response")
    return output
  } catch (err) {
    const failure =
      err instanceof AICallError ? err : wrapProviderError(err, "generatePlan")
    logFailure("generatePlan", Date.now() - start, failure.code)
    throw failure
  }
}

export async function adaptWeek(
  input: AdaptationInput
): Promise<AdaptationOutput> {
  const aiProvider = getProvider()
  const start = Date.now()
  const summary = "validated response"

  try {
    const output = await aiProvider.generateObject({
      systemPrompt: ADAPTATION_PROMPT,
      userPrompt: buildAdaptationUserMessage(input),
      schemaName: "weekly_adaptation",
      schema: AdaptationSchema,
      maxOutputTokens: 2048,
    })

    logSuccess("adaptWeek", Date.now() - start, summary)
    return output
  } catch (err) {
    if (err instanceof AICallError) {
      logFailure("adaptWeek", Date.now() - start, err.code)
      throw err
    }
    const wrapped = wrapProviderError(err, "adaptWeek")
    logFailure("adaptWeek", Date.now() - start, wrapped.code)
    throw wrapped
  }
}

export async function swapExercise(input: SwapInput): Promise<SwapOutput> {
  const aiProvider = getProvider()
  const start = Date.now()
  const summary = "validated response"

  try {
    const output = await aiProvider.generateObject({
      systemPrompt: SWAP_PROMPT,
      userPrompt: buildSwapUserMessage(input),
      schemaName: "exercise_swap",
      schema: SwapSchema,
      maxOutputTokens: 1024,
    })

    const resolved = resolveNamesInSwap(output, input.exerciseLibrary)
    logSuccess("swapExercise", Date.now() - start, summary)
    return resolved
  } catch (err) {
    if (err instanceof AICallError) {
      logFailure("swapExercise", Date.now() - start, err.code)
      throw err
    }
    const wrapped = wrapProviderError(err, "swapExercise")
    logFailure("swapExercise", Date.now() - start, wrapped.code)
    throw wrapped
  }
}

const OnDemandExerciseSchema = z.object({
  exerciseId: z.string().min(1),
  sets: z.number().int().min(1).max(10),
  repRange: z.string().regex(/^([1-9][0-9]?|100)-([1-9][0-9]?|100)$/),
  loadKg: z.number().min(0).max(500),
  rirTarget: z.number().int().min(0).max(5),
  restSeconds: z.number().int().min(30).max(600),
  coachNote: z.string().min(1).max(400),
  target: exerciseTargetSchema.optional(),
})

const StructuredOnDemandExerciseSchema = OnDemandExerciseSchema.required({
  target: true,
})
const OnDemandBlocksSchema = z.array(workoutBlockSchema).max(12)
const FlatExerciseSchema = OnDemandExerciseSchema.omit({ target: true })

export const OnDemandReconsiderationSchema = z.object({
  exercises: z.array(FlatExerciseSchema).max(12),
  title: z.string().min(1).max(100),
  reasoning: z.string().min(1).max(1000),
})

const StructuredOnDemandReconsiderationSchema =
  OnDemandReconsiderationSchema.extend({
    exercises: z.array(StructuredOnDemandExerciseSchema).max(12),
    blocks: OnDemandBlocksSchema,
  })

const OnDemandWorkoutDraft = z.object({
  status: z.literal("workout"),
  title: z.string().min(1).max(100),
  focus: FocusSchema,
  reasoning: z.string().min(1).max(1000),
  resolvedConstraints: constraintsSchema,
  exercises: z.array(OnDemandExerciseSchema).min(1).max(12),
  blocks: OnDemandBlocksSchema.min(1).optional(),
})
const OnDemandInfeasible = z.object({
  status: z.literal("infeasible"),
  reasoning: z.string().min(1).max(1000),
})

export const OnDemandWorkoutDraftSchema = z.object({
  result: z.discriminatedUnion("status", [
    OnDemandWorkoutDraft.omit({ blocks: true }).extend({
      exercises: z.array(FlatExerciseSchema).min(1).max(12),
    }),
    OnDemandInfeasible,
  ]),
})

const StructuredOnDemandWorkoutDraftSchema = z.object({
  result: z.discriminatedUnion("status", [
    OnDemandWorkoutDraft.extend({
      resolvedConstraints: constraintsSchema.extend({
        effort: workoutEffortSchema,
      }),
      exercises: z.array(StructuredOnDemandExerciseSchema).min(1).max(12),
      blocks: OnDemandBlocksSchema.min(1),
    }),
    OnDemandInfeasible,
  ]),
})

export const OnDemandWorkoutOutputSchema = z.object({
  result: z.discriminatedUnion("status", [
    OnDemandWorkoutDraft.extend({
      estimatedDurationSeconds: z.number().int().min(1),
    }),
    OnDemandInfeasible,
  ]),
})
export type OnDemandWorkoutOutput = z.infer<
  typeof OnDemandWorkoutOutputSchema
>["result"]

async function chooseLocalExercises(
  provider: AIProvider,
  input: GenerateOnDemandWorkoutInput,
  context: OnDemandWorkoutGenerationContext,
  layout: NonNullable<ReturnType<typeof planLocalLayout>>
): Promise<OnDemandWorkoutOutput> {
  const schema = z.object({
    title: z.string().min(1).max(100),
    reasoning: z.string().min(1).max(1000),
    selections: z.object(
      Object.fromEntries(
        layout.slots.map(({ key, choices }) => [
          key,
          z.object({
            name: z.enum(choices.map((e) => e.name)),
            coachNote: z.string().min(1).max(400),
          }),
        ])
      )
    ),
  })
  const { title, reasoning, selections } = await provider.generateObject({
    systemPrompt: LOCAL_WORKOUT_CHOICES_PROMPT,
    userPrompt: JSON.stringify({
      prompt: input.prompt,
      constraints: context.constraints,
      profile: context.profile,
      recentHistory: context.recentHistory,
      slots: layout.slots.map(({ key, choices, prescription: p }) => {
        const block = layout.blocks.find((b) =>
          b.exerciseIds.includes(p.exerciseId)
        )
        return {
          key,
          block: block?.title,
          format: block?.format,
          sets: p.sets,
          target: p.target,
          ...(layout.fixed && {
            restSeconds: p.restSeconds,
            rirTarget: p.rirTarget,
          }),
          choices: choices.map(({ name, equipment }) => ({ name, equipment })),
        }
      }),
    }),
    schemaName: "on_demand_workout_choices",
    schema,
    maxOutputTokens: 3072,
    maxRetries: 0,
  })
  const ids = new Map<string, string>()
  const exercises = layout.slots.map(({ key, choices, prescription }) => {
    const selection = selections[key]
    const selected = choices.find((e) => e.name === selection.name)
    if (!selected)
      throw new AICallError("VALIDATION_ERROR", "Invalid exercise choice.")
    ids.set(prescription.exerciseId, selected.id)
    return {
      ...prescription,
      exerciseId: selected.id,
      loadKg: context.baselines[selected.id].loadKg,
      coachNote: selection.coachNote,
    }
  })
  const blocks = layout.blocks.map((block) => ({
    ...block,
    exerciseIds: block.exerciseIds.map((id) => ids.get(id) ?? id),
  }))
  return OnDemandWorkoutOutputSchema.parse({
    result: {
      status: "workout",
      title,
      reasoning,
      focus: context.constraints.focus,
      resolvedConstraints: context.constraints,
      exercises,
      ...(context.constraints.effort && { blocks }),
      estimatedDurationSeconds: generationWorkoutDuration(
        exercises,
        blocks,
        context
      ),
    },
  }).result
}

// Straight sets already carry sets and rest on each exercise. Only paired
// and circuit blocks have independent rounds and between-round recovery.
function normalizeBlockTiming(blocks: WorkoutBlock[] | undefined) {
  return blocks?.map((block) =>
    block.format === "straight"
      ? { ...block, rounds: 1, recoverySeconds: 0 }
      : block
  )
}

export async function generateOnDemandWorkout(
  input: GenerateOnDemandWorkoutInput,
  context: OnDemandWorkoutGenerationContext,
  reconsider = false
): Promise<OnDemandWorkoutOutput> {
  const operation = "on-demand"
  const aiProvider = getProvider(operation)
  const start = Date.now()
  const structured = context.constraints.effort !== undefined
  try {
    if (!reconsider && aiProvider instanceof OllamaProvider) {
      const layout = planLocalLayout(input, context)
      if (
        layout &&
        (layout.fixed ||
          layout.slots.length > 2 ||
          layout.slots.some((s) => s.choices.length > 1))
      ) {
        const result = await chooseLocalExercises(
          aiProvider,
          input,
          context,
          layout
        )
        logSuccess(
          "generateOnDemandWorkout",
          Date.now() - start,
          "validated choices",
          operation
        )
        return result
      }
    }
    // Legacy local drafts have no block controls. Use the compact form, which
    // can still report infeasibility with an empty exercise list.
    if (
      reconsider ||
      (!structured &&
        aiProvider instanceof OllamaProvider &&
        context.library.length > 0)
    ) {
      const draft = await aiProvider.generateObject<
        Pick<
          z.infer<typeof OnDemandWorkoutDraft>,
          "title" | "reasoning" | "exercises" | "blocks"
        >
      >({
        systemPrompt: structured
          ? ON_DEMAND_WORKOUT_RECONSIDERATION_PROMPT
          : FLAT_WORKOUT_RECONSIDERATION_PROMPT,
        userPrompt: buildOnDemandWorkoutUserMessage(input, context),
        schemaName: "on_demand_workout_reconsideration",
        schema: structured
          ? StructuredOnDemandReconsiderationSchema
          : OnDemandReconsiderationSchema,
        maxOutputTokens: 4096,
        maxRetries: 0,
        timeout: 90000,
      })
      const blocks = normalizeBlockTiming(draft.blocks)
      const result: OnDemandWorkoutOutput =
        draft.exercises.length === 0
          ? { status: "infeasible", reasoning: draft.reasoning }
          : {
              status: "workout",
              ...draft,
              blocks,
              focus: context.constraints.focus,
              resolvedConstraints: context.constraints,
              estimatedDurationSeconds: generationWorkoutDuration(
                draft.exercises,
                blocks,
                context
              ),
            }
      const validated = OnDemandWorkoutOutputSchema.parse({ result }).result
      logSuccess(
        "generateOnDemandWorkout",
        Date.now() - start,
        "validated response",
        operation
      )
      return validated
    }
    const output = await aiProvider.generateObject<{
      result:
        | z.infer<typeof OnDemandWorkoutDraft>
        | z.infer<typeof OnDemandInfeasible>
    }>({
      systemPrompt: structured
        ? ON_DEMAND_WORKOUT_GENERATION_PROMPT
        : FLAT_WORKOUT_GENERATION_PROMPT,
      userPrompt: buildOnDemandWorkoutUserMessage(input, context),
      schemaName: "on_demand_workout",
      schema: structured
        ? StructuredOnDemandWorkoutDraftSchema
        : OnDemandWorkoutDraftSchema,
      maxOutputTokens: 4096,
      maxRetries: 0,
      timeout: 90000,
    })
    logSuccess(
      "generateOnDemandWorkout",
      Date.now() - start,
      "validated response",
      operation
    )
    const result = output.result
    if (result.status === "infeasible") return result
    const blocks = normalizeBlockTiming(result.blocks)
    return {
      ...result,
      blocks,
      estimatedDurationSeconds: generationWorkoutDuration(
        result.exercises,
        blocks,
        context
      ),
    }
  } catch (error) {
    const wrapped =
      error instanceof AICallError
        ? error
        : wrapProviderError(error, "generateOnDemandWorkout")
    logFailure(
      "generateOnDemandWorkout",
      Date.now() - start,
      wrapped.code,
      operation
    )
    throw wrapped
  }
}
