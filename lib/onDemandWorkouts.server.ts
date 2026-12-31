import { randomUUID } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { and, desc, eq, isNull, or, lt } from "drizzle-orm"
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3"
import type * as schema from "./schema"
import {
  exercise,
  onDemandWorkout,
  onDemandWorkoutGenerationRequest,
  onDemandWorkoutExercise,
  onDemandWorkoutRevision,
  plannedExercise,
  program,
  sessionTemplate,
  setLog,
  userProfile,
  workoutLog,
  workoutExerciseSwap,
} from "./schema"
import type {
  OnDemandWorkoutLibraryPage,
  OnDemandWorkoutPreview,
  StartWorkoutInput,
} from "../src/types/on-demand-workout"
import {
  constraintsSchema,
  editOnDemandWorkoutInputSchema,
  snapshotSchema,
  startWorkoutInputSchema,
} from "../src/types/on-demand-workout"
import type {
  OnDemandWorkoutRunSnapshot,
  SessionRun,
  SessionExercise,
  WorkoutSwapOptions,
  ExerciseInfo,
} from "../src/types/session"
import {
  workoutBlockSchema,
  type WorkoutBlock,
} from "../src/types/workout-blocks"
import { onDemandWorkoutLoadEstimates } from "../data/on-demand-workout-load-estimates"
import { suggestLoad } from "./loadSuggestions"
import type { LoadHistory } from "./loadSuggestions"
import { applyWorkoutSwap } from "./workoutSwaps"
import { prescriptionId } from "../src/types/session"
import { workoutHistory } from "./workoutHistory.server"
import { estimateOnDemandWorkoutDuration } from "./onDemandWorkoutDuration"
import { isDemandingLift } from "./onDemandWorkoutProgramming"
import {
  eligibleSelection,
  namedExerciseRequests,
  resolveRequiredEquipment,
  usesRequiredEquipment,
} from "./onDemandSelectionPolicy"
import { hasExerciseEquipment } from "./rules"
import { validateWorkoutTimestamp } from "./workoutValidation"
import type { z } from "zod"

export type WorkoutDatabase = BetterSQLite3Database<typeof schema>

function revisionSwapCatalog(
  database: WorkoutDatabase,
  revision: typeof onDemandWorkoutRevision.$inferSelect,
  generationRequestId: string,
  request: typeof onDemandWorkoutGenerationRequest.$inferSelect | undefined
) {
  const constraints = constraintsSchema.parse(revision.constraints)
  const selectionInput = {
    ...request?.input,
    requestId: generationRequestId,
    prompt: revision.prompt,
    soreness: constraints.soreness ?? undefined,
  }
  const requiredEquipment = resolveRequiredEquipment(
    selectionInput,
    constraints.equipment
  )
  const eligibleCatalog = eligibleSelection(
    selectionInput,
    database
      .select()
      .from(exercise)
      .all()
      .filter(
        (e) =>
          onDemandWorkoutLoadEstimates[e.name] !== undefined &&
          hasExerciseEquipment(e.equipment, constraints.equipment) &&
          usesRequiredEquipment(requiredEquipment, e)
      )
  )
  const excludedIds = new Set(
    namedExerciseRequests(selectionInput, eligibleCatalog)
      .filter((entry) => entry.excluded)
      .map((entry) => entry.exercise.id)
  )
  return eligibleCatalog.filter((entry) => !excludedIds.has(entry.id))
}

function rankSwapAlternatives(
  exercises: SessionExercise[],
  catalog: ExerciseInfo[],
  blocks: WorkoutBlock[] | undefined,
  forActiveRun = false
): Record<string, ExerciseInfo[]> {
  return Object.fromEntries(
    exercises.map(({ prescription, exercise: original }) => {
      const block = blocks?.find((entry) =>
        entry.exerciseIds.includes(original.id)
      )
      const pairedWithHeavyLift =
        block &&
        block.format !== "straight" &&
        exercises.some(
          ({ exercise }) =>
            exercise.id !== original.id &&
            block.exerciseIds.includes(exercise.id) &&
            isDemandingLift(exercise)
        )
      const measurement =
        prescription.target?.kind === "duration" ? "duration" : "reps"
      return [
        prescriptionId(prescription.ref),
        catalog
          .filter(
            (candidate) =>
              !exercises.some(({ exercise }) => exercise.id === candidate.id) &&
              (candidate.measurement ?? "reps") === measurement &&
              (!forActiveRun ||
                measurement !== "duration" ||
                Boolean(candidate.unilateral) ===
                  Boolean(original.unilateral)) &&
              (!forActiveRun ||
                block !== undefined ||
                original.movement === candidate.movement) &&
              (!block ||
                (block.purpose === "primary"
                  ? candidate.movement === original.movement
                  : (candidate.movement === "isolation") ===
                    (original.movement === "isolation"))) &&
              (!isDemandingLift(candidate) ||
                (!pairedWithHeavyLift &&
                  (!forActiveRun ||
                    !block ||
                    block.format === "straight" ||
                    isDemandingLift(original)))) &&
              ((!block &&
                candidate.movement === original.movement &&
                (!forActiveRun || original.movement !== "isolation")) ||
                candidate.primaryMuscles.some((muscle) =>
                  original.primaryMuscles.includes(muscle)
                ))
          )
          .sort(
            (a, b) =>
              Number(b.movement === original.movement) -
                Number(a.movement === original.movement) ||
              a.name.localeCompare(b.name)
          )
          .slice(0, 5),
      ]
    })
  )
}

function buildSwapOptions(
  exercises: SessionExercise[],
  alternatives: Record<string, ExerciseInfo[]>,
  loadHistory: Map<string, LoadHistory>,
  units: SessionRun["units"]
): WorkoutSwapOptions {
  return Object.fromEntries(
    exercises.map((original) => {
      const id = prescriptionId(original.prescription.ref)
      const options = (alternatives[id] ?? []).map(
        (exercise): SessionExercise => {
          const { prescription } = original
          const timed = prescription.target?.kind === "duration"
          const bodyweight =
            timed || exercise.equipment.every((item) => item === "bodyweight")
          const history = bodyweight ? null : loadHistory.get(exercise.id)
          const load = suggestLoad({
            baselineKg: bodyweight
              ? 0
              : onDemandWorkoutLoadEstimates[exercise.name],
            history,
            repRange: prescription.repRange,
            rirTarget: prescription.rirTarget,
            units,
          })
          const sideCue = exercise.unilateral ? " Complete both sides." : ""
          const weightCue =
            !timed && exercise.equipment.includes("dumbbell")
              ? " Enter the weight of one dumbbell."
              : ""
          return {
            exercise,
            prescription: {
              ...prescription,
              ...load,
              coachNote:
                (timed
                  ? "Hold a steady position and breathe throughout."
                  : "Use controlled repetitions and stop at the prescribed RIR.") +
                sideCue +
                weightCue,
            },
            priorPerformance: history
              ? { ...history.sets[0], date: history.completedAt }
              : null,
          }
        }
      )
      return [id, [original, ...options]]
    })
  )
}

function hydrateWorkoutSwaps(
  database: WorkoutDatabase,
  run: SessionRun,
  catalog: ExerciseInfo[],
  history: Map<string, LoadHistory>
): SessionRun {
  const ranked = rankSwapAlternatives(run.exercises, catalog, run.blocks, true)
  const withOptions = {
    ...run,
    swapOptions: run.completedAt
      ? undefined
      : buildSwapOptions(run.exercises, ranked, history, run.units),
  }
  const swaps = database
    .select({ swap: workoutExerciseSwap, exercise })
    .from(workoutExerciseSwap)
    .innerJoin(exercise, eq(workoutExerciseSwap.exerciseId, exercise.id))
    .where(eq(workoutExerciseSwap.workoutLogId, run.workoutLogId))
    .all()
  return swaps.reduce<SessionRun>((effective, { swap, exercise }) => {
    const entry = run.exercises.find(
      ({ prescription }) =>
        prescriptionId(prescription.ref) === swap.prescriptionId
    )
    if (!entry) return effective
    const prior =
      entry.prescription.target?.kind === "duration"
        ? null
        : history.get(exercise.id)
    return applyWorkoutSwap(effective, entry.prescription.ref, {
      exercise,
      prescription: { ...entry.prescription, ...swap.details },
      priorPerformance: prior
        ? { ...prior.sets[0], date: prior.completedAt }
        : null,
    })
  }, withOptions)
}

export function getOnDemandWorkoutOperation(
  database: WorkoutDatabase,
  id: string
): OnDemandWorkoutPreview {
  const definition = database
    .select()
    .from(onDemandWorkout)
    .where(
      and(
        eq(onDemandWorkout.id, id),
        isNull(onDemandWorkout.userId),
        isNull(onDemandWorkout.deletedAt)
      )
    )
    .get()
  if (!definition) throw new Error("On-demand workout is unavailable.")
  const revision = database
    .select()
    .from(onDemandWorkoutRevision)
    .where(eq(onDemandWorkoutRevision.onDemandWorkoutId, id))
    .orderBy(desc(onDemandWorkoutRevision.revisionNumber))
    .get()
  if (!revision) throw new Error("Workout revision is unavailable.")
  const constraints = {
    ...revision.constraints,
    ...constraintsSchema.parse(revision.constraints),
  }
  const profile = database
    .select()
    .from(userProfile)
    .where(isNull(userProfile.userId))
    .orderBy(desc(userProfile.createdAt))
    .get()
  const request = database
    .select()
    .from(onDemandWorkoutGenerationRequest)
    .where(
      eq(onDemandWorkoutGenerationRequest.id, definition.generationRequestId)
    )
    .get()
  const units = request?.context.profile.units ?? profile?.units ?? "kg"
  const history = workoutHistory(database)
  const rows = database
    .select({ prescription: onDemandWorkoutExercise, exercise })
    .from(onDemandWorkoutExercise)
    .innerJoin(exercise, eq(onDemandWorkoutExercise.exerciseId, exercise.id))
    .where(eq(onDemandWorkoutExercise.onDemandWorkoutRevisionId, revision.id))
    .orderBy(onDemandWorkoutExercise.orderIndex)
    .all()
  const catalog = revisionSwapCatalog(
    database,
    revision,
    definition.generationRequestId,
    request
  )
  const exercises = rows.map(({ prescription: p, exercise: ex }) => {
    const prior =
      p.target?.kind === "duration" ? null : history.latest.get(ex.id)
    const bodyweight =
      p.target?.kind === "duration" ||
      ex.equipment.every((item) => item === "bodyweight")
    const loadHistory = bodyweight ? null : prior
    const suggestion = suggestLoad({
      baselineKg: bodyweight
        ? 0
        : (onDemandWorkoutLoadEstimates[ex.name] ?? p.loadKg),
      repRange: p.repRange,
      rirTarget: p.rirTarget,
      units,
      history: loadHistory,
      modelLoadKg: loadHistory ? undefined : p.loadKg,
    })
    return {
      exercise: ex,
      prescription: {
        ...p,
        target: p.target ?? undefined,
        ...suggestion,
        ref: {
          kind: "on_demand_workout" as const,
          onDemandWorkoutExerciseId: p.id,
        },
      },
      priorPerformance: prior
        ? { ...prior.sets[0], date: prior.completedAt }
        : null,
    }
  })
  const alternatives = rankSwapAlternatives(
    exercises,
    catalog,
    revision.blocks ?? undefined
  )
  const swapOptions = buildSwapOptions(
    exercises,
    rankSwapAlternatives(
      exercises,
      catalog,
      revision.blocks ?? undefined,
      true
    ),
    history.latest,
    units
  )
  const snapshot = snapshotSchema.parse({
    ...(revision.blocks
      ? { version: 2, blocks: revision.blocks, effort: constraints.effort }
      : { version: 1 }),
    revisionId: revision.id,
    title: revision.title,
    units,
    loadPolicyVersion: 1,
    exercises: exercises.map(({ prescription: p, exercise: ex }) => ({
      onDemandWorkoutExerciseId: p.id,
      exerciseId: ex.id,
      sets: p.sets,
      repRange: p.repRange,
      ...(p.target && { target: p.target }),
      ...(revision.blocks && { unilateral: ex.unilateral }),
      loadKg: p.loadKg,
      loadBasis: p.loadBasis,
      loadHistoryAt: p.loadHistoryAt,
      rirTarget: p.rirTarget,
      restSeconds: p.restSeconds,
      coachNote: p.coachNote,
    })),
  })
  return {
    id,
    revisionId: revision.id,
    revisionNumber: revision.revisionNumber,
    title: revision.title,
    prompt: revision.prompt,
    focus: revision.focus,
    constraints,
    reasoning: revision.reasoning,
    editKind: revision.editKind,
    estimatedDurationSeconds: revision.estimatedDurationSeconds,
    createdAt: definition.createdAt.toISOString(),
    units,
    exercises,
    alternatives,
    swapOptions,
    snapshot,
    ...(snapshot.version === 2 && { blocks: snapshot.blocks }),
  }
}

export function listOnDemandWorkoutsOperation(
  database: WorkoutDatabase,
  input: { limit?: number; cursor?: { createdAt: string; id: string } } = {}
): OnDemandWorkoutLibraryPage {
  const limit = input.limit ?? 20
  const cursor = input.cursor
  const definitions = database
    .select()
    .from(onDemandWorkout)
    .where(
      and(
        isNull(onDemandWorkout.userId),
        isNull(onDemandWorkout.deletedAt),
        cursor
          ? or(
              lt(onDemandWorkout.createdAt, new Date(cursor.createdAt)),
              and(
                eq(onDemandWorkout.createdAt, new Date(cursor.createdAt)),
                lt(onDemandWorkout.id, cursor.id)
              )
            )
          : undefined
      )
    )
    .orderBy(desc(onDemandWorkout.createdAt), desc(onDemandWorkout.id))
    .limit(limit + 1)
    .all()
  const revisions = database
    .select()
    .from(onDemandWorkoutRevision)
    .where(isNull(onDemandWorkoutRevision.userId))
    .orderBy(desc(onDemandWorkoutRevision.revisionNumber))
    .all()
  const logs = database
    .select({
      id: workoutLog.id,
      revisionId: workoutLog.onDemandWorkoutRevisionId,
      completedAt: workoutLog.completedAt,
    })
    .from(workoutLog)
    .where(isNull(workoutLog.userId))
    .all()
  const items = definitions.slice(0, limit).map((d) => {
    const revision = revisions.find((r) => r.onDemandWorkoutId === d.id)
    if (!revision) throw new Error("Workout revision is unavailable.")
    const ids = new Set(
      revisions.filter((r) => r.onDemandWorkoutId === d.id).map((r) => r.id)
    )
    return {
      id: d.id,
      revisionId: revision.id,
      title: revision.title,
      promptExcerpt: revision.prompt.slice(0, 120),
      focus: revision.focus,
      ...(revision.blocks && { blocks: revision.blocks }),
      ...(revision.constraints.effort && {
        effort: revision.constraints.effort,
      }),
      estimatedDurationSeconds: revision.estimatedDurationSeconds,
      createdAt: d.createdAt.toISOString(),
      completedRunIds: logs
        .filter((l) => l.completedAt && l.revisionId && ids.has(l.revisionId))
        .map((l) => l.id),
      timesCompleted: new Set(
        logs
          .filter((l) => l.completedAt && l.revisionId && ids.has(l.revisionId))
          .map((l) => l.id)
      ).size,
    }
  })
  const tombstoneIds = database
    .select()
    .from(onDemandWorkout)
    .where(isNull(onDemandWorkout.userId))
    .all()
    .filter((d) => d.deletedAt)
    .map((d) => d.id)
  const last = items.at(-1)
  return {
    items,
    tombstoneIds,
    nextCursor:
      definitions.length > limit && last
        ? { createdAt: last.createdAt, id: last.id }
        : null,
  }
}

export function deleteOnDemandWorkoutOperation(
  database: WorkoutDatabase,
  id: string
) {
  return database.transaction((tx) => {
    const row = tx
      .select()
      .from(onDemandWorkout)
      .where(and(eq(onDemandWorkout.id, id), isNull(onDemandWorkout.userId)))
      .get()
    if (!row) throw new Error("On-demand workout is unavailable.")
    const deletedAt = row.deletedAt ?? new Date()
    tx.update(onDemandWorkout)
      .set({ deletedAt })
      .where(eq(onDemandWorkout.id, id))
      .run()
    return { deletedAt: deletedAt.toISOString() }
  })
}

function editWorkoutBlocks(
  blocks: WorkoutBlock[],
  exerciseId: string,
  replacementId?: string
): WorkoutBlock[] {
  return blocks
    .map((block) => {
      if (!block.exerciseIds.includes(exerciseId)) return block
      if (replacementId)
        return {
          ...block,
          exerciseIds: block.exerciseIds.map((id) =>
            id === exerciseId ? replacementId : id
          ),
        }
      const exerciseIds = block.exerciseIds.filter((id) => id !== exerciseId)
      const format =
        block.format === "straight" || exerciseIds.length < 2
          ? "straight"
          : exerciseIds.length === 2
            ? "superset"
            : "circuit"
      if (format === block.format) return { ...block, exerciseIds }
      return {
        ...block,
        exerciseIds,
        format,
        rounds: format === "straight" ? 1 : block.rounds,
        transitionSeconds: format === "circuit" ? block.transitionSeconds : 0,
        recoverySeconds: format === "straight" ? 0 : block.recoverySeconds,
      } satisfies WorkoutBlock
    })
    .filter((block) => block.exerciseIds.length > 0)
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .map((block, orderIndex) => ({ ...block, orderIndex }))
}

function validateEditedBlocks(
  blocks: WorkoutBlock[],
  prescriptions: { exerciseId: string; sets: number }[]
): void {
  const setsByExercise = new Map(
    prescriptions.map(({ exerciseId, sets }) => [exerciseId, sets])
  )
  const exerciseIds = blocks.flatMap((block) => block.exerciseIds)
  if (
    new Set(blocks.map((block) => block.id)).size !== blocks.length ||
    exerciseIds.length !== prescriptions.length ||
    new Set(exerciseIds).size !== prescriptions.length ||
    exerciseIds.some((id) => !setsByExercise.has(id))
  )
    throw new Error("Edited blocks must include each exercise exactly once.")
  for (const block of blocks) {
    workoutBlockSchema.parse(block)
    if (block.format === "straight") continue
    if (
      (block.format === "superset" && block.exerciseIds.length !== 2) ||
      (block.format === "circuit" &&
        ![3, 4].includes(block.exerciseIds.length)) ||
      block.exerciseIds.some((id) => setsByExercise.get(id) !== block.rounds)
    )
      throw new Error("Edited block has an invalid station or round count.")
  }
}

export function editOnDemandWorkoutOperation(
  database: WorkoutDatabase,
  raw: z.infer<typeof editOnDemandWorkoutInputSchema>
): { status: "saved" | "conflict"; preview: OnDemandWorkoutPreview } {
  const input = editOnDemandWorkoutInputSchema.parse(raw)
  const status = database.transaction((tx) => {
    const preview = getOnDemandWorkoutOperation(
      database,
      input.onDemandWorkoutId
    )
    if (preview.revisionId !== input.expectedRevisionId)
      return "conflict" as const
    const rows = tx
      .select()
      .from(onDemandWorkoutExercise)
      .where(
        eq(
          onDemandWorkoutExercise.onDemandWorkoutRevisionId,
          preview.revisionId
        )
      )
      .orderBy(onDemandWorkoutExercise.orderIndex)
      .all()
    const target = rows.find(
      (r) => r.id === input.action.onDemandWorkoutExerciseId
    )
    if (!target) throw new Error("Exercise does not belong to this revision.")
    if (input.action.kind === "remove" && rows.length === 1)
      throw new Error("Keep at least one exercise.")
    let next = rows.filter(
      (r) => input.action.kind !== "remove" || r.id !== target.id
    )
    let replacementId: string | undefined
    if (input.action.kind === "swap") {
      const { replacementExerciseId } = input.action
      const replacement = preview.alternatives[target.id]?.find(
        (e) => e.id === replacementExerciseId
      )
      if (!replacement)
        throw new Error("Replacement does not meet this workout's constraints.")
      replacementId = replacement.id
      const timed = target.target?.kind === "duration"
      const bodyweight =
        timed || replacement.equipment.every((item) => item === "bodyweight")
      const history = workoutHistory(database)
      const load = suggestLoad({
        baselineKg: bodyweight
          ? 0
          : onDemandWorkoutLoadEstimates[replacement.name],
        repRange: target.repRange,
        rirTarget: target.rirTarget,
        units: preview.units,
        history: bodyweight ? null : history.latest.get(replacement.id),
      })
      next = next.map((r) =>
        r.id === target.id
          ? {
              ...r,
              exerciseId: replacement.id,
              ...load,
              loadHistoryAt: load.loadHistoryAt
                ? new Date(load.loadHistoryAt)
                : null,
              coachNote: timed
                ? `Hold a steady position and keep breathing throughout the hold.${replacement.unilateral ? " Complete both sides." : ""}`
                : `Use controlled repetitions and stop at the prescribed RIR.${replacement.unilateral ? " Complete both sides." : ""}${replacement.equipment.includes("dumbbell") ? " Enter the weight of one dumbbell." : ""}`,
            }
          : r
      )
    }
    const catalog = new Map(
      tx
        .select()
        .from(exercise)
        .all()
        .map((entry) => [entry.id, entry])
    )
    const blocks = preview.blocks
      ? editWorkoutBlocks(preview.blocks, target.exerciseId, replacementId)
      : null
    if (blocks) validateEditedBlocks(blocks, next)
    else
      next.sort(
        (a, b) =>
          Number(catalog.get(a.exerciseId)?.movement === "isolation") -
            Number(catalog.get(b.exerciseId)?.movement === "isolation") ||
          a.orderIndex - b.orderIndex
      )
    if (
      next.length > 12 ||
      next.reduce((total, row) => total + row.sets, 0) > 40
    )
      throw new Error(
        "Edited workout exceeds the exercise or working set limit."
      )
    const duration = estimateOnDemandWorkoutDuration(
      next.map((row) => ({
        ...row,
        unilateral: blocks
          ? catalog.get(row.exerciseId)?.unilateral
          : undefined,
      })),
      blocks
    )
    if (duration > preview.constraints.timeMinutes * 60)
      throw new Error("Edited workout exceeds the time budget.")
    const revision = tx
      .select()
      .from(onDemandWorkoutRevision)
      .where(eq(onDemandWorkoutRevision.id, preview.revisionId))
      .get()
    if (!revision) throw new Error("Workout revision is unavailable.")
    const id = randomUUID()
    tx.insert(onDemandWorkoutRevision)
      .values({
        ...revision,
        id,
        blocks,
        revisionNumber: revision.revisionNumber + 1,
        estimatedDurationSeconds: duration,
        editKind: "preview_edit",
        createdAt: new Date(),
      })
      .run()
    tx.insert(onDemandWorkoutExercise)
      .values(
        next.map((r, i) => ({
          ...r,
          id: randomUUID(),
          onDemandWorkoutRevisionId: id,
          orderIndex: i,
          createdAt: new Date(),
        }))
      )
      .run()
    return "saved" as const
  })
  return {
    status,
    preview: getOnDemandWorkoutOperation(database, input.onDemandWorkoutId),
  }
}

export function getWorkoutRunOperation(
  database: WorkoutDatabase,
  id: string
): SessionRun {
  const log = database
    .select()
    .from(workoutLog)
    .where(and(eq(workoutLog.id, id), isNull(workoutLog.userId)))
    .get()
  if (!log) throw new Error("Workout run is unavailable.")
  const profile = database
    .select()
    .from(userProfile)
    .where(isNull(userProfile.userId))
    .orderBy(desc(userProfile.createdAt))
    .get()
  const sets = database
    .select()
    .from(setLog)
    .where(eq(setLog.workoutLogId, id))
    .all()
  const persistedSets = sets.map((s) => ({
    setLogId: s.id,
    prescriptionRef: s.plannedExerciseId
      ? { kind: "planned" as const, plannedExerciseId: s.plannedExerciseId }
      : {
          kind: "on_demand_workout" as const,
          onDemandWorkoutExerciseId: s.onDemandWorkoutExerciseId!,
        },
    setNumber: s.setNumber,
    weightKg: s.weightKg,
    reps: s.reps,
    rirActual: s.rirActual ?? 0,
    ...(s.durationSeconds !== null && { durationSeconds: s.durationSeconds }),
    loggedAt: s.loggedAt,
  }))
  const history = workoutHistory(database)
  if (log.onDemandWorkoutRevisionId) {
    const revision = database
      .select()
      .from(onDemandWorkoutRevision)
      .where(eq(onDemandWorkoutRevision.id, log.onDemandWorkoutRevisionId))
      .get()!
    const snapshot: OnDemandWorkoutRunSnapshot = snapshotSchema.parse(
      log.runSnapshot
    )
    const rows = database
      .select({ p: onDemandWorkoutExercise, exercise })
      .from(onDemandWorkoutExercise)
      .innerJoin(exercise, eq(onDemandWorkoutExercise.exerciseId, exercise.id))
      .where(eq(onDemandWorkoutExercise.onDemandWorkoutRevisionId, revision.id))
      .orderBy(onDemandWorkoutExercise.orderIndex)
      .all()
    const run: SessionRun = {
      workoutLogId: id,
      source: {
        kind: "on_demand_workout",
        onDemandWorkoutId: revision.onDemandWorkoutId,
        onDemandWorkoutRevisionId: revision.id,
      },
      title: snapshot.title,
      programName: null,
      units: snapshot.units,
      startedAt: log.startedAt,
      completedAt: log.completedAt,
      persistedSets,
      snapshot,
      swapTimeLimitSeconds: revision.constraints.timeMinutes * 60,
      ...(snapshot.version === 2 && {
        blocks: snapshot.blocks,
        effort: snapshot.effort,
      }),
      exercises: rows.map(({ p, exercise: ex }) => {
        const target = snapshot.exercises.find(
          (e) => e.onDemandWorkoutExerciseId === p.id
        )
        if (!target) throw new Error("Missing run snapshot prescription.")
        const prior =
          target.target?.kind === "duration" ? null : history.latest.get(ex.id)
        return {
          exercise: {
            ...ex,
            unilateral: target.unilateral ?? ex.unilateral,
          },
          prescription: {
            ...p,
            ...target,
            target: target.target,
            ref: { kind: "on_demand_workout", onDemandWorkoutExerciseId: p.id },
          },
          priorPerformance: prior
            ? { ...prior.sets[0], date: prior.completedAt }
            : null,
        }
      }),
    }
    const definition = database
      .select()
      .from(onDemandWorkout)
      .where(eq(onDemandWorkout.id, revision.onDemandWorkoutId))
      .get()
    const request =
      definition &&
      database
        .select()
        .from(onDemandWorkoutGenerationRequest)
        .where(
          eq(
            onDemandWorkoutGenerationRequest.id,
            definition.generationRequestId
          )
        )
        .get()
    const catalog =
      definition && !run.completedAt
        ? revisionSwapCatalog(
            database,
            revision,
            definition.generationRequestId,
            request
          )
        : []
    return hydrateWorkoutSwaps(database, run, catalog, history.latest)
  }
  if (!log.sessionTemplateId) throw new Error("Invalid workout source.")
  const template = database
    .select()
    .from(sessionTemplate)
    .where(eq(sessionTemplate.id, log.sessionTemplateId))
    .get()!
  const prog = database
    .select()
    .from(program)
    .where(eq(program.id, template.programId))
    .get()!
  const rows = database
    .select({ p: plannedExercise, exercise })
    .from(plannedExercise)
    .innerJoin(exercise, eq(plannedExercise.exerciseId, exercise.id))
    .where(eq(plannedExercise.sessionTemplateId, template.id))
    .orderBy(plannedExercise.orderIndex)
    .all()
  const run: SessionRun = {
    workoutLogId: id,
    source: {
      kind: "planned",
      sessionTemplateId: template.id,
      programId: prog.id,
    },
    title: template.dayLabel,
    programName: prog.name,
    units: profile?.units ?? "kg",
    startedAt: log.startedAt,
    completedAt: log.completedAt,
    persistedSets,
    exercises: rows.map(({ p, exercise: ex }) => {
      const prior = history.latest.get(ex.id)
      return {
        exercise: ex,
        prescription: {
          ...p,
          ref: { kind: "planned", plannedExerciseId: p.id },
        },
        priorPerformance: prior
          ? { ...prior.sets[0], date: prior.completedAt }
          : null,
      }
    }),
  }
  const catalog = run.completedAt
    ? []
    : database
        .select()
        .from(exercise)
        .all()
        .filter(
          (candidate) =>
            !candidate.onDemandOnly &&
            onDemandWorkoutLoadEstimates[candidate.name] !== undefined &&
            hasExerciseEquipment(candidate.equipment, profile?.equipment ?? [])
        )
  return hydrateWorkoutSwaps(database, run, catalog, history.latest)
}

export function startWorkoutOperation(
  database: WorkoutDatabase,
  raw: StartWorkoutInput
): SessionRun {
  const input = startWorkoutInputSchema.parse(raw)
  database.transaction((tx) => {
    const existing = tx
      .select()
      .from(workoutLog)
      .where(eq(workoutLog.id, input.workoutLogId))
      .get()
    if (existing) {
      const matches =
        input.source.kind === "planned"
          ? existing.sessionTemplateId === input.source.sessionTemplateId &&
            existing.runSnapshot === null
          : existing.onDemandWorkoutRevisionId ===
              input.source.onDemandWorkoutRevisionId &&
            JSON.stringify(existing.runSnapshot) ===
              JSON.stringify(input.onDemandWorkoutRunSnapshot)
      if (
        !matches ||
        existing.userId !== null ||
        existing.startedAt.getTime() !==
          Math.floor(Date.parse(input.startedAt) / 1000) * 1000
      )
        throw new Error("Run identity conflicts with an existing workout.")
      return
    }
    const startedAt = new Date(input.startedAt)
    validateWorkoutTimestamp(startedAt)
    if (input.source.kind === "planned") {
      const template = tx
        .select()
        .from(sessionTemplate)
        .where(
          and(
            eq(sessionTemplate.id, input.source.sessionTemplateId),
            isNull(sessionTemplate.userId)
          )
        )
        .get()
      if (
        template?.programId !== input.source.programId ||
        input.onDemandWorkoutRunSnapshot
      )
        throw new Error("Invalid planned source.")
      tx.insert(workoutLog)
        .values({
          id: input.workoutLogId,
          sessionTemplateId: template.id,
          startedAt,
        })
        .run()
      return
    }
    const revision = tx
      .select()
      .from(onDemandWorkoutRevision)
      .where(
        and(
          eq(
            onDemandWorkoutRevision.id,
            input.source.onDemandWorkoutRevisionId
          ),
          isNull(onDemandWorkoutRevision.userId)
        )
      )
      .get()
    const definition = tx
      .select()
      .from(onDemandWorkout)
      .where(
        and(
          eq(onDemandWorkout.id, input.source.onDemandWorkoutId),
          isNull(onDemandWorkout.userId)
        )
      )
      .get()
    if (
      !revision ||
      revision.onDemandWorkoutId !== definition?.id ||
      (definition.deletedAt && input.intent !== "offline_replay")
    )
      throw new Error("Workout definition is unavailable.")
    const snapshot = snapshotSchema.parse(input.onDemandWorkoutRunSnapshot)
    const rows = tx
      .select({
        prescription: onDemandWorkoutExercise,
        unilateral: exercise.unilateral,
      })
      .from(onDemandWorkoutExercise)
      .innerJoin(exercise, eq(exercise.id, onDemandWorkoutExercise.exerciseId))
      .where(eq(onDemandWorkoutExercise.onDemandWorkoutRevisionId, revision.id))
      .orderBy(onDemandWorkoutExercise.orderIndex)
      .all()
    if (
      snapshot.revisionId !== revision.id ||
      snapshot.title !== revision.title ||
      rows.length !== snapshot.exercises.length ||
      (snapshot.version === 2
        ? !isDeepStrictEqual(snapshot.blocks, revision.blocks) ||
          snapshot.effort !== revision.constraints.effort
        : revision.blocks !== null)
    )
      throw new Error("Run snapshot conflicts with the saved revision.")
    rows.forEach(({ prescription: r, unilateral }, i) => {
      const e = snapshot.exercises[i]
      const structured =
        snapshot.version === 2 ? snapshot.exercises[i] : undefined
      const target = structured?.target
      if (
        r.userId !== null ||
        e.onDemandWorkoutExerciseId !== r.id ||
        e.exerciseId !== r.exerciseId ||
        (structured?.unilateral !== undefined &&
          structured.unilateral !== unilateral) ||
        e.sets !== r.sets ||
        e.repRange !== r.repRange ||
        !isDeepStrictEqual(target ?? null, r.target) ||
        e.rirTarget !== r.rirTarget ||
        e.restSeconds !== r.restSeconds ||
        e.coachNote !== r.coachNote
      )
        throw new Error("Run snapshot prescription conflict.")
      if (e.loadHistoryAt) validateWorkoutTimestamp(new Date(e.loadHistoryAt))
      if (
        (e.loadBasis === "history" && !e.loadHistoryAt) ||
        (e.loadBasis === "bodyweight" && e.loadKg !== 0) ||
        (target?.kind === "duration" &&
          (e.loadBasis !== "bodyweight" || e.loadHistoryAt !== null))
      )
        throw new Error("Invalid load provenance.")
    })
    tx.insert(workoutLog)
      .values({
        id: input.workoutLogId,
        onDemandWorkoutRevisionId: revision.id,
        runSnapshot: snapshot,
        startedAt,
      })
      .run()
  })
  return getWorkoutRunOperation(database, input.workoutLogId)
}
