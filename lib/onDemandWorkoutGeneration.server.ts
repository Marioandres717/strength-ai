import { namedStraightLayout } from "./onDemandWorkoutLayout"
import {
  equipmentCue,
  hasNoExternalLoad,
  techniqueCues,
} from "./onDemandEquipment"
import { createHash, randomUUID } from "node:crypto"
import { and, desc, eq, isNull } from "drizzle-orm"
import {
  AICallError,
  validateAIConfiguration,
  resolveAIProvider,
  generateOnDemandWorkout,
  OnDemandWorkoutOutputSchema,
} from "./ai"
import type { OnDemandWorkoutOutput } from "./ai"
import {
  buildOnDemandWorkoutUserMessage,
  onDemandInputCharacters,
  ON_DEMAND_WORKOUT_GENERATION_PROMPT,
} from "./prompts"
import {
  appTimezone,
  onDemandWorkoutDailyCap,
  onDemandWorkoutDisableDailyCap,
} from "./env"
import {
  exercise,
  onDemandWorkout,
  onDemandWorkoutExercise,
  onDemandWorkoutGenerationRequest as requests,
  onDemandWorkoutRevision,
  program,
  sessionTemplate,
  userProfile,
  workoutLog,
} from "./schema"
import { getOnDemandWorkoutOperation } from "./onDemandWorkouts.server"
import type { WorkoutDatabase } from "./onDemandWorkouts.server"
import type {
  GenerationResult,
  GenerateOnDemandWorkoutInput,
  GenerationRequestSummary,
  OnDemandWorkoutGenerationContext,
} from "../src/types/on-demand-workout"
import {
  generateOnDemandWorkoutInputSchema,
  parseOnDemandWorkoutPrompt,
} from "../src/types/on-demand-workout"
import { onDemandWorkoutLoadEstimates } from "../data/on-demand-workout-load-estimates"
import { workoutHistory } from "./workoutHistory.server"
import { suggestLoad } from "./loadSuggestions"
import {
  hasExerciseEquipment,
  parseRepRangeLower,
  parseRepRangeUpper,
} from "./rules"
import {
  MIN_ON_DEMAND_WORKOUT_SECONDS,
  orderOnDemandWorkoutExercises,
} from "./onDemandWorkoutDuration"
import {
  generationWorkoutDuration,
  orderedWorkoutPrescriptions,
  validateWorkoutProgramming,
  workoutProgrammingPolicy,
} from "./onDemandWorkoutProgramming"
import { resolveWorkoutEffort } from "./workoutEffort"
import {
  listGenerationReceipts,
  preflightRecovery,
  readGenerationReceipt,
  recoveryDirectory,
  writeGenerationReceipt,
} from "./onDemandWorkoutRecovery.server"
import type { GenerationReceipt } from "./onDemandWorkoutRecovery.server"
import {
  eligibleSelection,
  excludedEquipment,
  namedExerciseRequests,
  resolveRequiredEquipment,
  rotateExerciseLibrary,
  selectionAvailabilityErrors,
  selectionRequirements,
  usesRequiredEquipment,
  validateSelection,
} from "./onDemandSelectionPolicy"

function quotaDay(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: appTimezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
}
function resetAt(now = new Date()) {
  const day = quotaDay(now)
  let next = now.getTime()
  while (quotaDay(new Date(next)) === day) next += 60_000
  return new Date(Math.floor(next / 60_000) * 60_000).toISOString()
}
function fail(
  requestId: string,
  code: string,
  reason: string,
  attemptConsumed = false
): GenerationResult {
  return { status: "failed", requestId, code, reason, attemptConsumed }
}
function hashInput(input: GenerateOnDemandWorkoutInput) {
  const { requestId: _id, ...rest } = input
  return createHash("sha256")
    .update(
      JSON.stringify({
        ...rest,
        equipment: rest.equipment
          ? [...new Set(rest.equipment)].sort()
          : undefined,
      })
    )
    .digest("hex")
}

// Narrow only plain lists of known muscle groups; keep the full library for
// free-form requests, where other words may express important constraints.
export function reconsiderationContext(
  input: GenerateOnDemandWorkoutInput,
  context: OnDemandWorkoutGenerationContext
): OnDemandWorkoutGenerationContext {
  if (input.tweak) return context
  const groups = input.prompt
    .toLowerCase()
    .split(/\s*(?:,|\band\b)\s*/)
    .map((group) => group.trim())
  if (
    !groups.length ||
    groups.some((group) => !/^[a-z]+(?: [a-z]+)*$/.test(group))
  )
    return context
  const matches = (muscle: string, group: string) =>
    muscle.toLowerCase().split(/\s+/).includes(group)
  if (
    groups.some(
      (group) =>
        !context.library.some((exercise) =>
          exercise.primaryMuscles.some((muscle) => matches(muscle, group))
        )
    )
  )
    return context
  const library = context.library.filter((exercise) =>
    exercise.primaryMuscles.some((muscle) =>
      groups.some((group) => matches(muscle, group))
    )
  )
  const baselines = Object.fromEntries(
    library.flatMap((exercise) =>
      context.baselines[exercise.id]
        ? [[exercise.id, context.baselines[exercise.id]]]
        : []
    )
  )
  return { ...context, library, baselines }
}

function hardInfeasibilityReason(
  input: GenerateOnDemandWorkoutInput,
  context: OnDemandWorkoutGenerationContext
): string | undefined {
  const limit = context.constraints.timeMinutes * 60
  if (limit < MIN_ON_DEMAND_WORKOUT_SECONDS)
    return `The ${limit}-second limit cannot fit the required warmup and even one rep (${MIN_ON_DEMAND_WORKOUT_SECONDS} seconds).`
  if (context.constraints.effort) {
    const { setsPerExercise, totalSets } = workoutProgrammingPolicy(
      input,
      context
    )
    if (setsPerExercise && setsPerExercise > 10)
      return "Choose up to 10 sets per exercise."
    if (totalSets && totalSets > 40)
      return "Choose up to 40 total working sets."
  }
  const errors = selectionAvailabilityErrors(
    input,
    context.library,
    context.constraints.effort !== undefined
  )
  if (errors.length) return errors.join(" ")
  const fixed = namedStraightLayout(input, context)
  if (fixed && fixed.duration > limit)
    return `These straight sets need ${Math.ceil(fixed.duration / 60)} minutes including warmup, rest and equipment changes. Increase the time or remove an exercise.`
  if (!eligibleSelection(input, context.library).length)
    return "No exercises in the available library fit the equipment, soreness, and exercise restrictions."
}

function reviewPrescription(
  input: GenerateOnDemandWorkoutInput,
  context: OnDemandWorkoutGenerationContext,
  output: Extract<OnDemandWorkoutOutput, { status: "workout" }>
) {
  const expected = context.constraints
  const actual = output.resolvedConstraints
  const errors =
    context.selectionPolicyVersion === undefined
      ? []
      : validateSelection(input, context.library, output.exercises, context)
  if (
    actual.timeMinutes !== expected.timeMinutes ||
    actual.focus !== expected.focus ||
    output.focus !== expected.focus ||
    actual.energy !== expected.energy ||
    actual.soreness !== expected.soreness ||
    actual.effort !== expected.effort ||
    JSON.stringify([...actual.equipment].sort()) !==
      JSON.stringify(expected.equipment)
  )
    errors.push(
      "Preserve the resolved time, focus, effort, energy, soreness and equipment controls."
    )
  if (
    new Set(output.exercises.map((e) => e.exerciseId)).size !==
      output.exercises.length ||
    output.exercises.reduce((n, e) => n + e.sets, 0) > 40
  )
    errors.push("Use unique exercise IDs and at most 40 working sets.")
  for (const prescription of output.exercises) {
    const entry = context.library.find(
      ({ id }) => id === prescription.exerciseId
    )
    if (
      !entry ||
      !context.baselines[prescription.exerciseId] ||
      !hasExerciseEquipment(entry.equipment, expected.equipment)
    )
      errors.push(
        `Choose an eligible exercise ID instead of ${prescription.exerciseId}.`
      )
    else if (
      parseRepRangeLower(prescription.repRange) >
      parseRepRangeUpper(prescription.repRange)
    )
      errors.push(`Use an ascending rep range for ${entry.name}.`)
  }
  if (expected.effort !== undefined)
    errors.push(
      ...validateWorkoutProgramming(
        input,
        context,
        output.exercises,
        output.blocks
      )
    )
  const duration = generationWorkoutDuration(
    output.exercises,
    output.blocks,
    context
  )
  const budget = expected.timeMinutes * 60
  const overBudget =
    duration > budget
      ? `The app calculated ${duration} seconds for the previous prescription, exceeding the ${budget}-second limit by ${duration - budget} seconds. Reduce optional exercises or sets, while preserving explicit exercise and set-count requests and appropriate recovery.`
      : undefined
  return { errors: [...new Set(errors)], duration, overBudget }
}

export async function generateOnDemandWorkoutWithReconsideration(
  input: GenerateOnDemandWorkoutInput,
  context: OnDemandWorkoutGenerationContext
): ReturnType<typeof generateOnDemandWorkout> {
  const blocked = hardInfeasibilityReason(input, context)
  if (blocked) return { status: "infeasible", reasoning: blocked }

  let response: OnDemandWorkoutOutput
  try {
    response = await generateOnDemandWorkout(input, context)
  } catch (error) {
    if (!(error instanceof AICallError) || error.code !== "VALIDATION_ERROR")
      throw error
    return reconsiderOnDemandWorkout(input, context, [
      "The previous response did not match the required workout schema. Include all required fields.",
    ])
  }
  if (response.status === "workout") {
    const { errors, overBudget } = reviewPrescription(input, context, response)
    if (overBudget)
      return reconsiderOnDemandWorkout(
        input,
        context,
        [overBudget, ...errors],
        response
      )
    if (!errors.length) return response
    response = await reconsiderOnDemandWorkout(input, context, errors)
  } else if (resolveAIProvider() === "ollama") {
    response = await reconsiderOnDemandWorkout(input, context, [])
  }
  if (response.status === "infeasible") return response
  const { errors, overBudget } = reviewPrescription(input, context, response)
  return overBudget
    ? reconsiderOnDemandWorkout(
        input,
        context,
        [overBudget, ...errors],
        response
      )
    : response
}

async function reconsiderOnDemandWorkout(
  input: GenerateOnDemandWorkoutInput,
  context: OnDemandWorkoutGenerationContext,
  validationErrors: string[],
  previous?: Extract<OnDemandWorkoutOutput, { status: "workout" }>
): ReturnType<typeof generateOnDemandWorkout> {
  console.warn("[AI] on-demand workout reconsideration started")
  const eligibleContext = reconsiderationContext(input, {
    ...context,
    validationErrors: validationErrors.slice(0, 12),
    ...(previous && {
      previousPrescription: {
        exercises: previous.exercises.map(
          ({ exerciseId, sets, repRange, restSeconds, rirTarget, target }) => ({
            exerciseId,
            sets,
            repRange,
            restSeconds,
            rirTarget,
            ...(context.constraints.effort && { target }),
          })
        ),
        ...(context.constraints.effort && { blocks: previous.blocks }),
      },
    }),
    library: eligibleSelection(input, context.library),
  })
  eligibleContext.baselines = Object.fromEntries(
    eligibleContext.library.flatMap((entry) =>
      eligibleContext.baselines[entry.id]
        ? [[entry.id, eligibleContext.baselines[entry.id]]]
        : []
    )
  )
  try {
    const reconsidered = await generateOnDemandWorkout(
      input,
      eligibleContext,
      true
    )
    console.warn(
      `[AI] on-demand workout reconsideration: ${reconsidered.status}`
    )
    return reconsidered
  } catch (error) {
    console.warn("[AI] on-demand workout reconsideration failed")
    throw error
  }
}

export function buildGenerationContext(
  database: WorkoutDatabase,
  input: GenerateOnDemandWorkoutInput
): OnDemandWorkoutGenerationContext {
  const profile = database
    .select()
    .from(userProfile)
    .where(isNull(userProfile.userId))
    .orderBy(desc(userProfile.createdAt))
    .get()
  const catalog = database
    .select()
    .from(exercise)
    .all()
    .filter((e) => Object.hasOwn(onDemandWorkoutLoadEstimates, e.name))
  const vocabulary = new Set(catalog.flatMap((e) => e.equipment))
  const parsed = parseOnDemandWorkoutPrompt(input.prompt)
  const tweakEquipment = parseOnDemandWorkoutPrompt(input.tweak ?? "").equipment
  if (tweakEquipment) parsed.equipment = tweakEquipment
  const availableEquipment = [
    ...new Set(input.equipment ?? parsed.equipment ?? profile?.equipment ?? []),
  ].sort()
  if (availableEquipment.some((k) => !vocabulary.has(k)))
    throw new Error(
      "Unknown equipment. Choose from the available equipment list."
    )
  if (!profile && (!input.experience || !(input.equipment ?? parsed.equipment)))
    throw new Error(
      "Choose experience and available equipment before generating."
    )
  const excluded = excludedEquipment(input, [...vocabulary])
  const equipment = availableEquipment.filter(
    (entry) => !excluded.includes(entry)
  )
  const requiredEquipment = resolveRequiredEquipment(input, equipment)
  const priorDefinition = input.regenerateFromId
    ? getOnDemandWorkoutOperation(database, input.regenerateFromId)
    : null
  const readinessText = `${input.prompt}. ${input.tweak ?? ""}`
  const lowEnergyFromPrompt =
    /\b(?<!no )(?<!not )(?<!avoid )low(?: on)? energy\b|\benergy (?:is )?low\b/i.test(
      readinessText
    )
  const constraints = {
    timeMinutes:
      input.timeMinutes ??
      parsed.timeMinutes ??
      profile?.sessionLengthMin ??
      30,
    equipment,
    focus:
      input.focus ??
      (profile?.goal === "strength"
        ? ("strength" as const)
        : profile?.goal === "hypertrophy"
          ? ("hypertrophy" as const)
          : ("mixed" as const)),
    energy: input.energy ?? (lowEnergyFromPrompt ? 2 : null),
    soreness: input.soreness ?? null,
    effort: resolveWorkoutEffort(input, priorDefinition?.constraints.effort),
    defaults: {
      timeMinutes:
        input.timeMinutes !== undefined
          ? ("control" as const)
          : parsed.timeMinutes
            ? ("prompt" as const)
            : profile
              ? ("profile" as const)
              : ("fallback" as const),
      equipment: input.equipment
        ? ("control" as const)
        : parsed.equipment
          ? ("prompt" as const)
          : profile
            ? ("profile" as const)
            : ("fallback" as const),
    },
  }
  const named = namedExerciseRequests(input, catalog)
  const excludedIds = new Set(
    named.filter((entry) => entry.excluded).map(({ exercise }) => exercise.id)
  )
  const equipmentLibrary = catalog
    .filter(
      (e) =>
        !excludedIds.has(e.id) &&
        !e.equipment.some((key) => excluded.includes(key)) &&
        hasExerciseEquipment(e.equipment, equipment) &&
        usesRequiredEquipment(requiredEquipment, e)
    )
    .map((e) => ({
      ...e,
      equipment: e.equipment.filter((k) => k !== "bodyweight"),
    }))
  const suitable = eligibleSelection(input, equipmentLibrary)
  for (const entry of named) {
    if (entry.excluded) continue
    if (!suitable.some(({ id }) => id === entry.exercise.id))
      throw new Error(
        `${entry.exercise.name} conflicts with available equipment, soreness or exercise restrictions.`
      )
    if (entry.sets && entry.sets > 10)
      throw new Error(
        `${entry.exercise.name} exceeds the limit of 10 sets per exercise.`
      )
  }
  if (!equipmentLibrary.length)
    throw new Error("No supported exercises match this equipment.")
  const library = rotateExerciseLibrary(
    input,
    equipmentLibrary,
    priorDefinition?.exercises.map((entry) => entry.exercise.id) ?? []
  )
  const history = workoutHistory(database)
  const units = input.units ?? profile?.units ?? "kg"
  const baselines: OnDemandWorkoutGenerationContext["baselines"] =
    Object.fromEntries(
      library.map((e) => [
        e.id,
        hasNoExternalLoad(e.equipment)
          ? { loadKg: 0, loadBasis: "bodyweight", loadHistoryAt: null }
          : suggestLoad({
              baselineKg: onDemandWorkoutLoadEstimates[e.name],
              repRange: "8-12",
              rirTarget: 2,
              units,
              history: history.latest.get(e.id),
            }),
      ])
    )
  for (const entry of library) {
    const prior = history.latest.get(entry.id),
      baseline = baselines[entry.id]
    if (!prior || !baseline || hasNoExternalLoad(entry.equipment)) continue
    const weights = prior.sets.map((s) => s.weightKg).sort((a, b) => a - b),
      middle = Math.floor(weights.length / 2)
    baseline.targetHistory = {
      completedAt: prior.completedAt,
      medianLoadKg:
        weights.length % 2
          ? weights[middle]
          : (weights[middle - 1] + weights[middle]) / 2,
      minimumReps: Math.min(...prior.sets.map((s) => s.reps)),
      minimumRir: Math.min(...prior.sets.map((s) => s.rirActual ?? 0)),
    }
  }
  const prog = database
    .select()
    .from(program)
    .where(and(eq(program.status, "active"), isNull(program.userId)))
    .orderBy(desc(program.createdAt))
    .get()
  let nextPlannedSession: string | null = null
  if (prog) {
    const currentWeek = Math.max(
      1,
      Math.min(
        prog.weeksTotal,
        Math.floor((Date.now() - prog.createdAt.getTime()) / (7 * 86400000)) + 1
      )
    )
    const templates = database
      .select()
      .from(sessionTemplate)
      .where(
        and(
          eq(sessionTemplate.programId, prog.id),
          eq(sessionTemplate.weekNumber, currentWeek)
        )
      )
      .orderBy(sessionTemplate.weekNumber, sessionTemplate.orderIndex)
      .all()
    const completed = new Set(
      database
        .select()
        .from(workoutLog)
        .where(isNull(workoutLog.userId))
        .all()
        .filter((l) => l.completedAt)
        .map((l) => l.sessionTemplateId)
    )
    const next = templates.find((t) => !completed.has(t.id))
    if (next)
      nextPlannedSession = `Next planned: ${next.dayLabel} (${next.focus}), week ${next.weekNumber}`
  }
  const context: OnDemandWorkoutGenerationContext = {
    selectionPolicyVersion: 2,
    requiredEquipment,
    constraints,
    profile: {
      experience: input.experience ?? profile?.experience ?? "beginner",
      units,
      directives: (profile?.customDirectives ?? "").slice(0, 1500),
    },
    library,
    baselines,
    recentHistory: history.recent,
    ...(priorDefinition
      ? {
          previousWorkout: {
            title: priorDefinition.title,
            exercises: priorDefinition.exercises.map((e) => ({
              exerciseId: e.exercise.id,
              sets: e.prescription.sets,
              repRange: e.prescription.repRange,
            })),
          },
        }
      : {}),
    nextPlannedSession,
  }
  // Prioritize constraints and the eligible catalog over older advisory history.
  const exceedsBudget = () =>
    buildOnDemandWorkoutUserMessage(input, context).length +
      ON_DEMAND_WORKOUT_GENERATION_PROMPT.length >
    onDemandInputCharacters
  while (exceedsBudget() && context.recentHistory.length)
    context.recentHistory.pop()
  if (exceedsBudget())
    throw new Error(
      "Generation context exceeds the input budget. Shorten the prompt."
    )
  return context
}

export function getOnDemandWorkoutGenerationOperation(
  database: WorkoutDatabase,
  requestId: string
): GenerationResult {
  const request = database
    .select()
    .from(requests)
    .where(and(eq(requests.id, requestId), isNull(requests.userId)))
    .get()
  if (!request) return { status: "unknown", requestId }
  const definition = database
    .select()
    .from(onDemandWorkout)
    .where(eq(onDemandWorkout.generationRequestId, requestId))
    .get()
  if (definition)
    return {
      status: "saved",
      requestId,
      onDemandWorkoutId: definition.id,
      preview: definition.deletedAt
        ? null
        : getOnDemandWorkoutOperation(database, definition.id),
    }
  if (request.status === "reserved" || request.status === "calling")
    return { status: "in_progress", requestId }
  if (request.status === "save_pending")
    return { status: "save_pending", requestId }
  if (request.status === "unknown") return { status: "unknown", requestId }
  return fail(
    requestId,
    request.errorCode ?? "FAILED",
    request.errorCode?.startsWith("POLICY:")
      ? request.errorCode.slice(7)
      : request.errorCode === "DURATION"
        ? "The generated workout exceeds the time budget. The attempt was used; start a new generation to try again."
        : request.errorCode === "LOCAL_PROVIDER"
          ? "Local generation failed. Check that Ollama is running, the configured model is installed, and the local timeout is sufficient before starting a new request."
          : "The workout could not be generated or validated. Start a new request to try again.",
    request.callStartedAt !== null
  )
}

export function finalizeGenerationReceipt(
  database: WorkoutDatabase,
  receipt: GenerationReceipt
): GenerationResult {
  const request = database
    .select()
    .from(requests)
    .where(and(eq(requests.id, receipt.requestId), isNull(requests.userId)))
    .get()
  if (request?.requestHash !== receipt.requestHash)
    throw new Error("Recovery request identity conflict.")
  if (request.status === "saved")
    return getOnDemandWorkoutGenerationOperation(database, receipt.requestId)
  let errorCode = "VALIDATION"
  try {
    const output = OnDemandWorkoutOutputSchema.parse({
      result: receipt.response,
    }).result
    if (output.status === "infeasible") {
      if (request.context.selectionPolicyVersion !== undefined)
        errorCode = `POLICY:No suitable workout could be generated. ${output.reasoning}`
      throw new Error("No feasible workout.")
    }
    const context = request.context
    const { errors, duration, overBudget } = reviewPrescription(
      request.input,
      context,
      output
    )
    if (overBudget) {
      errorCode = "DURATION"
      throw new Error("Duration exceeds budget.")
    }
    if (errors.length) {
      errorCode = `POLICY:${errors.slice(0, 5).join(" ")}`
      throw new Error(
        "Exercise selection or programming does not satisfy the request."
      )
    }
    const expected = context.constraints
    const blocks = expected.effort ? output.blocks : undefined
    const exercises = output.exercises.map((e) => {
      const libraryEntry = context.library.find((x) => x.id === e.exerciseId)
      const baseline = context.baselines[e.exerciseId]
      if (!libraryEntry || !baseline)
        throw new Error("Invalid exercise prescription.")
      // Recheck against the actual proposed targets using bounded captured history.
      const load =
        blocks && e.target?.kind === "duration"
          ? { loadKg: 0 }
          : suggestLoad({
              baselineKg: baseline.loadKg,
              repRange: e.repRange,
              rirTarget: e.rirTarget,
              units: context.profile.units,
              modelLoadKg: Math.min(e.loadKg, baseline.loadKg),
              history: baseline.targetHistory
                ? {
                    workoutLogId: "captured-baseline",
                    completedAt: baseline.targetHistory.completedAt,
                    sets: [
                      {
                        weightKg: baseline.targetHistory.medianLoadKg,
                        reps: baseline.targetHistory.minimumReps,
                        rirActual: baseline.targetHistory.minimumRir,
                      },
                    ],
                  }
                : null,
            })
      const cue = techniqueCues.get(libraryEntry.name) ?? e.coachNote
      const instructions = [
        equipmentCue(libraryEntry.equipment),
        ...(libraryEntry.unilateral
          ? [
              e.target?.kind === "duration"
                ? "Hold for the target time on each side."
                : ["squat", "hinge"].includes(libraryEntry.movement)
                  ? "Reps are per leg."
                  : "Reps are per side.",
            ]
          : []),
      ]
        .filter(Boolean)
        .join(" ")
      return {
        ...e,
        target: blocks ? e.target : undefined,
        ...load,
        loadBasis:
          load.loadKg === 0 ? ("bodyweight" as const) : baseline.loadBasis,
        loadHistoryAt: baseline.loadHistoryAt
          ? new Date(baseline.loadHistoryAt)
          : null,
        movement: libraryEntry.movement,
        coachNote: instructions
          ? `${cue.slice(0, 399 - instructions.length)} ${instructions}`
          : cue,
      }
    })
    const orderedExercises = blocks
      ? orderedWorkoutPrescriptions(exercises, blocks)
      : orderOnDemandWorkoutExercises(
          exercises,
          (exercise) => exercise.movement
        )
    const policy = workoutProgrammingPolicy(request.input, context)
    const sore = expected.effort
      ? selectionRequirements(request.input).sore
      : []
    const explanations = [
      ...(sore.length
        ? [`Exercise selection avoids reported soreness in ${sore.join(", ")}.`]
        : []),
      ...(expected.effort && policy.lowEnergy
        ? [
            "Low energy adjusted the workout to fewer working sets and more reps in reserve.",
          ]
        : []),
      ...(expected.effort &&
      policy.compact &&
      policy.demanding &&
      !policy.lowEnergy &&
      !policy.specific
        ? [
            `The ${expected.timeMinutes}-minute budget keeps the session compact with fewer optional sets and blocks.`,
          ]
        : []),
      ...(duration < expected.timeMinutes * 60 * 0.8
        ? [
            `Estimated ${Math.ceil(duration / 60)} minutes, shorter than the requested ${expected.timeMinutes} minutes.`,
          ]
        : []),
      output.reasoning,
    ]
    database.transaction((tx) => {
      const existing = tx
        .select()
        .from(onDemandWorkout)
        .where(eq(onDemandWorkout.generationRequestId, request.id))
        .get()
      if (existing) return
      const id = randomUUID(),
        revisionId = randomUUID()
      tx.insert(onDemandWorkout)
        .values({ id, generationRequestId: request.id })
        .run()
      tx.insert(onDemandWorkoutRevision)
        .values({
          id: revisionId,
          onDemandWorkoutId: id,
          revisionNumber: 1,
          title: output.title,
          prompt:
            request.input.prompt +
            (request.input.tweak ? `\nTweak: ${request.input.tweak}` : ""),
          constraints: expected,
          focus: output.focus,
          estimatedDurationSeconds: duration,
          reasoning: explanations.join(" "),
          blocks: blocks
            ? [...blocks].sort((a, b) => a.orderIndex - b.orderIndex)
            : undefined,
          editKind: "generated",
        })
        .run()
      tx.insert(onDemandWorkoutExercise)
        .values(
          orderedExercises.map(({ movement: _movement, ...e }, i) => ({
            ...e,
            id: randomUUID(),
            onDemandWorkoutRevisionId: revisionId,
            orderIndex: i,
          }))
        )
        .run()
      tx.update(requests)
        .set({ status: "saved", updatedAt: new Date(), errorCode: null })
        .where(eq(requests.id, request.id))
        .run()
    })
  } catch (error) {
    // Constraint/schema failures are final; storage failures preserve the valid receipt for retry.
    const storage =
      error instanceof Error &&
      (/SQLITE_|database|disk|readonly|locked|Failed query/i.test(
        error.message
      ) ||
        "code" in error)
    if (storage) {
      try {
        database
          .update(requests)
          .set({ status: "save_pending", updatedAt: new Date() })
          .where(eq(requests.id, request.id))
          .run()
      } catch {
        /* Receipt remains authoritative recovery input. */
      }
      return { status: "save_pending", requestId: request.id }
    }
    database
      .update(requests)
      .set({ status: "failed", errorCode, updatedAt: new Date() })
      .where(eq(requests.id, request.id))
      .run()
  }
  return getOnDemandWorkoutGenerationOperation(database, receipt.requestId)
}

export function retryOnDemandWorkoutSaveOperation(
  database: WorkoutDatabase,
  id: string,
  directory = recoveryDirectory()
): GenerationResult {
  const receipt = readGenerationReceipt(id, directory)
  return receipt
    ? finalizeGenerationReceipt(database, receipt)
    : getOnDemandWorkoutGenerationOperation(database, id)
}

export async function generateOnDemandWorkoutOperation(
  database: WorkoutDatabase,
  raw: GenerateOnDemandWorkoutInput,
  directory = recoveryDirectory()
): Promise<GenerationResult> {
  const input = generateOnDemandWorkoutInputSchema.parse(raw),
    requestHash = hashInput(input)
  const prior = database
    .select()
    .from(requests)
    .where(eq(requests.id, input.requestId))
    .get()
  if (prior) {
    if (prior.userId !== null || prior.requestHash !== requestHash)
      return fail(
        input.requestId,
        "CONFLICT",
        "This request ID belongs to different input."
      )
    return retryOnDemandWorkoutSaveOperation(
      database,
      input.requestId,
      directory
    )
  }
  try {
    validateAIConfiguration("on-demand")
  } catch (error) {
    return fail(
      input.requestId,
      error instanceof AICallError && error.code === "MISSING_API_KEY"
        ? "MISSING_KEY"
        : "PRE_DISPATCH",
      error instanceof AICallError
        ? error.message
        : "Check AI provider configuration."
    )
  }
  let context: OnDemandWorkoutGenerationContext
  try {
    context = buildGenerationContext(database, input)
    preflightRecovery(directory)
  } catch (error) {
    return fail(
      input.requestId,
      "PRE_DISPATCH",
      error instanceof Error
        ? error.message
        : "Check experience, equipment, prompt length and server recovery storage before trying again."
    )
  }
  const blocked = hardInfeasibilityReason(input, context)
  if (blocked) return fail(input.requestId, "PRE_DISPATCH", blocked)
  const reservation = database.transaction((tx) => {
    const duplicate = tx
      .select()
      .from(requests)
      .where(eq(requests.id, input.requestId))
      .get()
    if (duplicate) return "duplicate"
    const rows = tx.select().from(requests).where(isNull(requests.userId)).all()
    if (rows.some((r) => r.status === "calling" || r.status === "reserved"))
      return "busy"
    if (
      !onDemandWorkoutDisableDailyCap &&
      rows.filter(
        (r) =>
          r.quotaDay === quotaDay() &&
          (r.callStartedAt !== null || r.status === "reserved")
      ).length >= onDemandWorkoutDailyCap
    )
      return "cap"
    tx.insert(requests)
      .values({
        id: input.requestId,
        requestHash,
        input,
        context,
        status: "reserved",
        quotaDay: quotaDay(),
        updatedAt: new Date(),
      })
      .run()
    return "reserved"
  })
  if (reservation === "duplicate")
    return getOnDemandWorkoutGenerationOperation(database, input.requestId)
  if (reservation === "busy")
    return fail(
      input.requestId,
      "BUSY",
      "Another generation is still running. Check recent requests."
    )
  if (reservation === "cap")
    return {
      ...fail(
        input.requestId,
        "DAILY_CAP",
        "Daily generation allowance reached."
      ),
      remaining: 0,
      resetsAt: resetAt(),
    } as GenerationResult
  database
    .update(requests)
    .set({
      status: "calling",
      callStartedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(requests.id, input.requestId))
    .run()
  let response: Awaited<ReturnType<typeof generateOnDemandWorkout>>
  try {
    response = await generateOnDemandWorkoutWithReconsideration(input, context)
  } catch (error) {
    database
      .update(requests)
      .set({
        status: "failed",
        errorCode:
          error instanceof AICallError && error.code === "VALIDATION_ERROR"
            ? "VALIDATION"
            : resolveAIProvider() === "ollama"
              ? "LOCAL_PROVIDER"
              : "PROVIDER",
        updatedAt: new Date(),
      })
      .where(eq(requests.id, input.requestId))
      .run()
    return getOnDemandWorkoutGenerationOperation(database, input.requestId)
  }
  const receipt: GenerationReceipt = {
    version: 1,
    requestId: input.requestId,
    requestHash,
    input,
    context,
    response,
    receivedAt: new Date().toISOString(),
  }
  let captured = false
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      writeGenerationReceipt(receipt, directory)
      captured = true
      break
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100 * (attempt + 1)))
    }
  }
  if (!captured) {
    database
      .update(requests)
      .set({
        status: "unknown",
        errorCode: "RECEIPT_FAILED",
        updatedAt: new Date(),
      })
      .where(eq(requests.id, input.requestId))
      .run()
    return { status: "unknown", requestId: input.requestId }
  }
  return finalizeGenerationReceipt(database, receipt)
}

export function listOnDemandWorkoutGenerationsOperation(
  database: WorkoutDatabase,
  limit = 20
): GenerationRequestSummary[] {
  const definitions = database
    .select()
    .from(onDemandWorkout)
    .where(isNull(onDemandWorkout.userId))
    .all()
  return database
    .select()
    .from(requests)
    .where(isNull(requests.userId))
    .orderBy(desc(requests.createdAt), desc(requests.id))
    .limit(limit)
    .all()
    .map((r) => ({
      requestId: r.id,
      promptExcerpt: r.input.prompt.slice(0, 120),
      createdAt: r.createdAt.toISOString(),
      status: r.status,
      onDemandWorkoutId:
        definitions.find((d) => d.generationRequestId === r.id)?.id ?? null,
    }))
}

/** Startup only: never expire a call while the serving process is running. */
export function reconcileOnDemandWorkoutGenerations(
  database: WorkoutDatabase,
  directory = recoveryDirectory()
) {
  for (const id of listGenerationReceipts(directory))
    retryOnDemandWorkoutSaveOperation(database, id, directory)
  for (const row of database
    .select()
    .from(requests)
    .where(isNull(requests.userId))
    .all()) {
    if (row.status === "reserved")
      database
        .update(requests)
        .set({
          status: "failed",
          errorCode: "RESTARTED_BEFORE_CALL",
          updatedAt: new Date(),
        })
        .where(eq(requests.id, row.id))
        .run()
    if (row.status === "calling")
      database
        .update(requests)
        .set({ status: "unknown", updatedAt: new Date() })
        .where(eq(requests.id, row.id))
        .run()
  }
}
