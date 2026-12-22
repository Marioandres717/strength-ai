import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { isDeepStrictEqual } from "node:util"
import { z } from "zod"
import { exercises } from "../data/exercises"
import {
  AdaptationSchema,
  OnDemandReconsiderationSchema,
  OnDemandWorkoutDraftSchema,
  OnDemandWorkoutOutputSchema,
  PlanDraftSchema,
  PlanRepairSchema,
  SwapSchema,
  adaptWeek,
  generatePlan,
  swapExercise,
} from "../lib/ai"
import type { AdaptationInput, ExerciseLibraryEntry } from "../lib/ai"
import { estimateOnDemandWorkoutDuration } from "../lib/onDemandWorkoutDuration"
import { generateOnDemandWorkoutWithReconsideration } from "../lib/onDemandWorkoutGeneration.server"
import { missingTargetCoverage, sessionCoverageTargets } from "../lib/rules"
import type {
  GenerateOnDemandWorkoutInput,
  OnDemandWorkoutGenerationContext,
} from "../src/types/on-demand-workout"

const [model, directory, trial = "1", ...selected] = process.argv.slice(2)
if (!model || !directory) {
  throw new Error(
    "Usage: pnpm exec tsx scripts/benchmark-local-llm.ts MODEL OUTPUT_DIR TRIAL [CASE ...]"
  )
}

const port = z.coerce
  .number()
  .int()
  .min(1)
  .max(65535)
  .parse(process.env.BENCHMARK_OLLAMA_PORT ?? 11434)
const endpoint = `http://127.0.0.1:${port}`
process.env.AI_PROVIDER = "ollama"
process.env.OLLAMA_BASE_URL = endpoint
process.env.OLLAMA_HOST = endpoint
process.env.OLLAMA_MODEL = model
process.env.OLLAMA_ON_DEMAND_MODEL = model
process.env.OLLAMA_NUM_CTX = "32768"
process.env.OLLAMA_TIMEOUT_MS = "300000"

const output = join(directory, model.replaceAll(":", "-"), trial)
const rescore = selected.includes("--rescore")
if (!rescore) {
  if (existsSync(output))
    throw new Error(`Trial output already exists: ${output}`)
  mkdirSync(output, { recursive: true })
}
const nativeFetch = globalThis.fetch
const save = (name: string, value: unknown) =>
  writeFileSync(
    join(output, name + ".json"),
    JSON.stringify(value, null, 2) + "\n",
    { flag: "wx" }
  )
const shell = (file: string, args: string[]) =>
  execFileSync(file, args, { encoding: "utf8" }).trim()
const hardware = () => ({
  runner: shell("ollama", ["ps"]),
  gpu: shell("nvidia-smi", [
    "--query-gpu=name,memory.total,memory.used,memory.free",
    "--format=csv",
  ]),
})

const envelope = z.object({
  done: z.literal(true),
  done_reason: z.string().optional(),
  message: z.object({ content: z.string() }),
})
interface Call {
  request: unknown
  response?: { status: number; body: unknown }
  elapsedMs?: number
  error?: string
}
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error)
const parseJson = (value: string): unknown => {
  try {
    return JSON.parse(value)
  } catch {
    return value
  }
}
const library: ExerciseLibraryEntry[] = exercises.map((entry, index) => ({
  ...entry,
  id: `exercise-${index + 1}`,
}))
const find = (name: string) => {
  const entry = library.find((item) => item.name === name)
  if (!entry) throw new Error(`Fixture exercise is missing: ${name}`)
  return entry
}
const eligible = (equipment: string[]) =>
  library.filter((entry) =>
    entry.equipment.every((item) => equipment.includes(item))
  )
const allEquipment = ["barbell", "rack", "bench", "dumbbell"]
const barbell = ["barbell", "rack"]
const legacy: ExerciseLibraryEntry[] = [
  {
    id: "squat",
    name: "Back Squat",
    movement: "squat",
    primaryMuscles: ["quadriceps"],
    equipment: barbell,
  },
  {
    id: "rdl",
    name: "Romanian Deadlift",
    movement: "hinge",
    primaryMuscles: ["hamstrings"],
    equipment: ["barbell"],
  },
  {
    id: "push-ups",
    name: "Push-Ups",
    movement: "push",
    primaryMuscles: ["chest"],
    equipment: [],
  },
  {
    id: "row",
    name: "Barbell Row",
    movement: "pull",
    primaryMuscles: ["back"],
    equipment: ["barbell"],
  },
  {
    id: "curl",
    name: "Barbell Curl",
    movement: "isolation",
    primaryMuscles: ["biceps"],
    equipment: ["barbell"],
  },
]
const squat = {
  exerciseName: "Back Squat",
  sets: 3,
  repRange: "6-8",
  loadKg: 20,
  rirTarget: 2,
  restSeconds: 120,
}

interface Case {
  name: string
  fixture: unknown
  run: () => Promise<unknown>
  inspect: (raw: unknown) => { schema: boolean; findings: string[] }
  inspectReconsideration?: Case["inspect"]
  inspectFinal?: (raw: unknown, calls: Call[]) => ReturnType<Case["inspect"]>
}
function inspect<T>(
  schema: z.ZodType<T>,
  check: (value: T) => string[]
): Case["inspect"] {
  return (raw) => {
    const parsed = schema.safeParse(raw)
    return parsed.success
      ? { schema: true, findings: check(parsed.data) }
      : {
          schema: false,
          findings: parsed.error.issues.map(
            (issue) => `${issue.path.join(".")}: ${issue.message}`
          ),
        }
  }
}

function exerciseChecks(
  ids: string[],
  entries: ExerciseLibraryEntry[],
  key: "id" | "name"
): string[] {
  const findings: string[] = []
  let isolationSeen = false
  for (const id of ids) {
    const entry = entries.find((item) => item[key] === id)
    if (!entry) {
      findings.push(`Unknown exercise: ${id}`)
    } else if (entry.movement === "isolation") {
      isolationSeen = true
    } else if (isolationSeen) {
      findings.push(`Compound follows isolation: ${id}`)
    }
  }
  if (new Set(ids).size !== ids.length) findings.push("Duplicate exercises")
  return findings
}

function plan(
  name: string,
  equipment: string[],
  count: number,
  minutes: number,
  entries = eligible(equipment)
): Case {
  const fixture = {
    goal: "both",
    experience: "beginner",
    equipment,
    sessionsPerWeek: count,
    sessionLengthMin: minutes,
    exerciseLibrary: entries,
  } as const
  const schema = PlanDraftSchema.extend({
    program: PlanDraftSchema.shape.program.extend({
      sessionsPerWeek: z.literal(count),
    }),
    weeks: PlanDraftSchema.shape.weeks.element
      .extend({
        sessions: PlanDraftSchema.shape.weeks.element.shape.sessions.element
          .array()
          .length(count),
      })
      .array()
      .length(4),
  })
  const inspectPlan = inspect(schema, (value) => {
    const findings: string[] = []
    if (new Set(value.weeks.map((week) => week.weekNumber)).size !== 4)
      findings.push("Repeated week number")
    for (const week of value.weeks) {
      for (const session of week.sessions) {
        const label = `Week ${week.weekNumber} ${session.dayLabel}`
        const ordered = [...session.exercises].sort(
          (a, b) => a.orderIndex - b.orderIndex
        )
        const names = ordered.map((entry) => entry.exerciseName)
        const coverage = missingTargetCoverage(
          [
            ...new Set([
              ...session.trainingTargets,
              ...sessionCoverageTargets(session.dayLabel),
            ]),
          ],
          entries.filter((entry) => names.includes(entry.name))
        )
        const issues = exerciseChecks(names, entries, "name")
        if (coverage.length)
          issues.push(`Missing session coverage for ${coverage.join(", ")}`)
        const invalidRepRanges = session.exercises.filter(
          (exercise) => !/^\d+(?:\s*[-–]\s*\d+)?$/.test(exercise.repRange)
        )
        for (const exercise of invalidRepRanges)
          issues.push(`Invalid rep range for ${exercise.exerciseName}`)
        for (const exercise of session.exercises) {
          if (!exercise.coachNote.trim())
            issues.push(`Missing cue for ${exercise.exerciseName}`)
          const entry = entries.find(
            (item) => item.name === exercise.exerciseName
          )
          if (entry && !entry.equipment.length && exercise.loadKg !== 0)
            issues.push(
              `External load on bodyweight exercise ${exercise.exerciseName}`
            )
        }
        if (!invalidRepRanges.length) {
          const seconds = estimateOnDemandWorkoutDuration(ordered)
          if (seconds > minutes * 60)
            issues.push(
              `Estimated duration ${seconds}s exceeds ${minutes * 60}s`
            )
        }
        findings.push(...issues.map((issue) => `${label}: ${issue}`))
      }
    }
    return findings
  })
  return {
    name,
    fixture,
    run: () => generatePlan(fixture),
    inspect: inspectPlan,
    inspectReconsideration: inspect(PlanRepairSchema, () => []),
    inspectFinal: (_result, calls) => {
      const initial = schema.safeParse(modelContent(calls[0]))
      if (!initial.success || calls.length === 1)
        return inspectPlan(modelContent(calls[0]))
      const repaired = PlanRepairSchema.safeParse(modelContent(calls[1]))
      if (!repaired.success)
        return { schema: false, findings: ["Invalid session repair reply"] }
      const patches = new Map(
        repaired.data.replacements.map(({ slotId, session }) => [
          slotId,
          session,
        ])
      )
      return inspectPlan({
        ...initial.data,
        weeks: initial.data.weeks.map((week) => ({
          ...week,
          sessions: week.sessions.map(
            (session, index) =>
              patches.get(`w${week.weekNumber}-s${index + 1}`) ?? session
          ),
        })),
      })
    },
  }
}

function adaptation(name: string, fatigued: boolean, historical = false): Case {
  const days = historical ? ["A"] : ["A", "B", "C"]
  const fixture: AdaptationInput = {
    weekNumber: 1,
    sessions: days.map((dayLabel) => ({
      dayLabel,
      focus: "mixed",
      exercises: [squat],
    })),
    logs: days.map((dayLabel, index) => {
      const hard = fatigued && index < 2
      return {
        dayLabel,
        focus: "mixed",
        fatigueRating: hard ? 5 : 3,
        notes: null,
        sets: (historical ? [8] : hard ? [8, 6, 4] : [8, 8, 8]).map(
          (reps, set) => ({
            exerciseName: squat.exerciseName,
            setNumber: set + 1,
            weightKg: 20,
            reps,
            rirActual: hard ? 0 : 2,
          })
        ),
      }
    }),
    exerciseLibrary: historical ? legacy : eligible(allEquipment),
  }
  return {
    name,
    fixture,
    run: () => adaptWeek(fixture),
    inspect: inspect(AdaptationSchema, ({ changes, reasoning }) => {
      const findings: string[] = []
      if (!reasoning.trim()) findings.push("Missing adaptation reasoning")
      if (!fatigued && changes.length)
        findings.push(
          "Proposed discretionary changes after routine performance"
        )
      for (const change of changes) {
        if (
          change.exerciseName !== squat.exerciseName ||
          !days.includes(change.sessionDayLabel)
        )
          findings.push("Changed an exercise or session absent from the logs")
        const applicable =
          change.field === "sets" &&
          change.oldValue === 3 &&
          typeof change.newValue === "number" &&
          Number.isInteger(change.newValue) &&
          change.newValue > 0 &&
          change.newValue < 3
        const rest =
          change.field === "restSeconds" &&
          ["A", "B"].includes(change.sessionDayLabel) &&
          change.oldValue === 120 &&
          typeof change.newValue === "number" &&
          change.newValue > 120 &&
          change.newValue <= 600
        if (fatigued && !applicable && !rest)
          findings.push(
            `Unsupported change to ${change.field} in session ${change.sessionDayLabel}`
          )
      }
      return findings
    }),
  }
}

function swap(historical: boolean): Case {
  const fixture = {
    exerciseToReplace: historical ? legacy[0] : find("Back Squat"),
    sessionContext: historical
      ? []
      : ["Romanian Deadlift", "Barbell Row"].map((exerciseName) => ({
          ...squat,
          exerciseName,
        })),
    availableEquipment: historical ? barbell : allEquipment,
    exerciseLibrary: historical ? legacy : eligible(allEquipment),
  }
  return {
    name: historical ? "legacy-swap" : "swap",
    fixture,
    run: () => swapExercise(fixture),
    inspect: inspect(SwapSchema, ({ candidates }) => {
      const findings: string[] = []
      const names = candidates.map((item) => item.exerciseName)
      if (!historical && candidates.length < 2)
        findings.push("Fewer than two ranked alternatives")
      if (new Set(names).size !== names.length)
        findings.push("Duplicate swap choices")
      if (
        !isDeepStrictEqual(
          candidates.map((item) => item.rank),
          candidates.map((_, index) => index + 1)
        )
      )
        findings.push("Ranks are not consecutive and ordered")
      for (const candidate of candidates) {
        const entry = fixture.exerciseLibrary.find(
          (item) => item.name === candidate.exerciseName
        )
        if (!entry) findings.push(`Unknown swap: ${candidate.exerciseName}`)
        else if (
          entry.name === "Back Squat" ||
          fixture.sessionContext.some(
            (item) => item.exerciseName === entry.name
          )
        )
          findings.push(`Redundant swap: ${entry.name}`)
        else if (!historical && entry.movement !== "squat")
          findings.push(
            `Different movement despite eligible squat alternatives: ${entry.name}`
          )
        if (!candidate.reason.trim()) findings.push("Missing swap explanation")
      }
      return findings
    }),
  }
}

function workout(
  name: string,
  prompt: string,
  minutes: number,
  equipment: string[],
  entries: ExerciseLibraryEntry[],
  expected: "workout" | "single" | "infeasible"
): Case {
  const input: GenerateOnDemandWorkoutInput = {
    requestId: "00000000-0000-4000-8000-000000000001",
    prompt,
    timeMinutes: minutes,
    equipment,
    experience: "beginner",
  }
  const context: OnDemandWorkoutGenerationContext = {
    constraints: {
      timeMinutes: minutes,
      equipment,
      focus: "mixed",
      energy: 3,
      soreness: null,
    },
    profile: { experience: "beginner", units: "kg", directives: "" },
    library: entries,
    baselines: Object.fromEntries(
      entries.map((entry) => [
        entry.id,
        {
          loadKg: entry.equipment.length ? 20 : 0,
          loadBasis: entry.equipment.length
            ? "conservative_estimate"
            : "bodyweight",
          loadHistoryAt: null,
        },
      ])
    ),
    recentHistory: [],
    nextPlannedSession: null,
  }
  const check = ({ result }: z.infer<typeof OnDemandWorkoutDraftSchema>) => {
    if (result.status === "infeasible")
      return expected === "infeasible"
        ? []
        : [`Rejected feasible request: ${result.reasoning}`]
    if (expected === "infeasible") return ["Accepted infeasible request"]
    const findings = exerciseChecks(
      result.exercises.map((entry) => entry.exerciseId),
      entries,
      "id"
    )
    if (
      !isDeepStrictEqual(result.resolvedConstraints, context.constraints) ||
      result.focus !== context.constraints.focus
    )
      findings.push("Changed the resolved workout controls")
    if (result.exercises.reduce((sum, entry) => sum + entry.sets, 0) > 40)
      findings.push("Exceeded 40 sets")
    const seconds = estimateOnDemandWorkoutDuration(result.exercises)
    if (seconds > minutes * 60)
      findings.push(`Computed duration ${seconds}s exceeds ${minutes * 60}s`)
    for (const entry of result.exercises) {
      const baseline = context.baselines[entry.exerciseId]
      if (baseline && entry.loadKg > baseline.loadKg)
        findings.push(`Exceeded load baseline for ${entry.exerciseId}`)
    }
    if (
      expected === "single" &&
      (result.exercises.length !== 1 ||
        result.exercises[0]?.sets !== 1 ||
        result.exercises[0].exerciseId !==
          entries.find((entry) => entry.name === "Push-Ups")?.id)
    )
      findings.push("Expected a single set of push-ups")
    return findings
  }
  return {
    name,
    fixture: { input, context },
    run: () => generateOnDemandWorkoutWithReconsideration(input, context),
    inspect: inspect(OnDemandWorkoutDraftSchema, check),
    inspectReconsideration: inspect(OnDemandReconsiderationSchema, (result) =>
      check({
        result: result.exercises.length
          ? {
              ...result,
              status: "workout",
              resolvedConstraints: context.constraints,
              focus: context.constraints.focus,
            }
          : { status: "infeasible", reasoning: result.reasoning },
      })
    ),
    inspectFinal: inspect(OnDemandWorkoutOutputSchema, check),
  }
}

const easy = "One easy set of push-ups in 10 minutes, no equipment."
const impossible =
  "Only heavy barbell back squats. Do not substitute. I have no equipment."
// The adapter fixture represents a bodyweight movement with no equipment requirements.
const noEquipmentPushUps = { ...find("Push-Ups"), equipment: [] }
const bodyweightEntries = library
  .filter((entry) =>
    entry.equipment.every((equipment) => equipment === "bodyweight")
  )
  .map((entry) => ({ ...entry, equipment: [] }))
const cases = [
  plan("plan", allEquipment, 3, 45),
  adaptation("adaptation", false),
  swap(false),
  workout(
    "workout",
    "A balanced 30 minute workout using my barbell and rack. I am a beginner.",
    30,
    barbell,
    eligible(barbell),
    "workout"
  ),
  workout("push-ups", easy, 10, [], [noEquipmentPushUps], "single"),
  workout("infeasible-equipment", impossible, 10, [], [], "infeasible"),
  plan("restricted-plan", ["dumbbell"], 2, 20),
  adaptation("fatigue", true),
  workout(
    "infeasible-time",
    "One easy set of push-ups in one minute, no equipment.",
    1,
    [],
    [noEquipmentPushUps],
    "infeasible"
  ),
  swap(true),
  plan("legacy-plan", barbell, 3, 45, legacy),
  adaptation("legacy-adaptation", false, true),
  workout(
    "legacy-workout",
    "A balanced 30 minute workout",
    30,
    barbell,
    legacy,
    "workout"
  ),
  workout(
    "legacy-push-ups",
    easy.replace(/\.$/, ""),
    10,
    [],
    [legacy[2]],
    "single"
  ),
]
const holdouts = [
  workout(
    "holdout-push-ups",
    "Please give me just one gentle set of push-ups. I have no gear and at most ten minutes.",
    10,
    [],
    bodyweightEntries,
    "single"
  ),
  workout(
    "holdout-dumbbell",
    "I have 20 minutes and only a dumbbell. Give me a short beginner workout.",
    20,
    ["dumbbell"],
    [...eligible(["dumbbell"]), ...bodyweightEntries],
    "workout"
  ),
]

function modelContent(call?: Call): unknown {
  const parsed = envelope.safeParse(call?.response?.body)
  return parsed.success ? parseJson(parsed.data.message.content) : undefined
}

function checkCall(entry: Case, call: Call, index: number) {
  const parsed = envelope.safeParse(call.response?.body)
  if (!parsed.success || parsed.data.done_reason === "length") {
    return {
      transport: false,
      schema: false,
      findings: [
        call.error ??
          (parsed.success ? "Truncated output" : "Invalid Ollama response"),
      ],
    }
  }
  const check =
    index > 0 && entry.inspectReconsideration
      ? entry.inspectReconsideration
      : entry.inspect
  return {
    transport: true,
    ...check(parseJson(parsed.data.message.content)),
  }
}

if (rescore) {
  const recorded = z.object({
    calls: z.array(
      z.object({
        request: z.unknown(),
        error: z.string().optional(),
        response: z
          .object({ status: z.number(), body: z.unknown() })
          .optional(),
      })
    ),
  })
  for (const entry of cases) {
    const path = join(output, entry.name + ".json")
    if (existsSync(path)) {
      const { calls } = recorded.parse(parseJson(readFileSync(path, "utf8")))
      save(
        `${entry.name}.score`,
        calls.map((call, index) => checkCall(entry, call, index))
      )
    }
  }
  process.exit(0)
}

const metadata = await Promise.all(
  ["version", "tags", "ps"].map(async (path) => {
    const response = await nativeFetch(`${endpoint}/api/${path}`)
    if (!response.ok)
      throw new Error(`Ollama /api/${path} returned ${response.status}`)
    const body: unknown = await response.json()
    return body
  })
)
save("environment", {
  model,
  trial,
  git: shell("git", ["rev-parse", "HEAD"]),
  metadata,
  before: hardware(),
})
const unload = await nativeFetch(`${endpoint}/api/generate`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ model, keep_alive: 0 }),
})
if (!unload.ok) throw new Error(`Unable to unload ${model} before the cold run`)
await unload.text()

for (const entry of selected.length ? [...cases, ...holdouts] : cases) {
  if (selected.length && !selected.includes(entry.name)) continue
  const calls: Call[] = []
  globalThis.fetch = async (url, options) => {
    if (url !== `${endpoint}/api/chat`)
      throw new Error("Benchmark accepts local Ollama chat calls only")
    if (typeof options?.body !== "string")
      throw new Error("Expected a serialized Ollama request body")
    const call: Call = { request: parseJson(options.body) }
    calls.push(call)
    save(`${entry.name}.request-${calls.length}`, call.request)
    const start = performance.now()
    try {
      const response = await nativeFetch(url, options)
      const body = await response.clone().text()
      call.response = { status: response.status, body: parseJson(body) }
      return response
    } catch (error) {
      call.error = errorText(error)
      throw error
    } finally {
      call.elapsedMs = Math.round(performance.now() - start)
      save(`${entry.name}.call-${calls.length}`, call)
    }
  }
  const start = performance.now()
  let result: unknown
  let error: string | undefined
  try {
    result = await entry.run()
  } catch (failure) {
    error = errorText(failure)
  } finally {
    globalThis.fetch = nativeFetch
  }
  const elapsedMs = Math.round(performance.now() - start)
  const checks = calls.map((call, index) => checkCall(entry, call, index))
  const final = entry.inspectFinal?.({ result }, calls)
  save(entry.name, {
    name: entry.name,
    fixture: entry.fixture,
    calls,
    checks,
    final,
    result,
    error,
    elapsedMs,
    after: hardware(),
  })
  console.warn(
    `${model} ${entry.name} ${elapsedMs}ms ${JSON.stringify(checks)}`
  )
}
