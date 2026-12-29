import { buildWorkoutSequence } from "../../lib/workoutSequence"
import type { OnDemandWorkoutRunSnapshot } from "../types/session"
import type { WorkoutEffort } from "../types/workout-blocks"

export interface WorkoutTelemetry {
  volumeKg: number
  setsLogged: number
  elapsedSeconds: number
  averageRir: number | null
}

export function summarizeWorkout(
  sets: readonly {
    weightKg: number
    reps: number
    rirActual: number | null
    durationSeconds?: number | null
  }[],
  startedAt: Date,
  completedAt: Date
): WorkoutTelemetry {
  let volumeKg = 0
  let totalRir = 0
  let ratedSets = 0

  for (const set of sets) {
    if (set.durationSeconds != null) continue
    volumeKg += set.weightKg * set.reps
    if (set.rirActual !== null) {
      totalRir += set.rirActual
      ratedSets += 1
    }
  }

  return {
    volumeKg,
    setsLogged: sets.length,
    elapsedSeconds: Math.max(
      0,
      Math.floor((completedAt.getTime() - startedAt.getTime()) / 1000)
    ),
    averageRir: ratedSets > 0 ? totalRir / ratedSets : null,
  }
}

export interface OnDemandWorkoutSummary {
  effort?: WorkoutEffort
  blocks: { id: string; title: string; completed: boolean }[]
  exerciseCount: number
  totalHoldSeconds: number
}

export function summarizeOnDemandWorkout(
  snapshot: OnDemandWorkoutRunSnapshot | null | undefined,
  sets: readonly {
    prescriptionId: string | null
    setNumber: number
    durationSeconds?: number | null
  }[]
): OnDemandWorkoutSummary | undefined {
  if (snapshot?.version !== 2) return undefined
  const recordedSets = new Map(
    sets
      .filter((set) => set.prescriptionId != null)
      .map((set) => [`${set.prescriptionId}:${set.setNumber}`, set])
  )
  const exerciseIds = new Set<string>()
  const completedBlocks = new Map<
    string,
    OnDemandWorkoutSummary["blocks"][number]
  >()
  let totalHoldSeconds = 0

  for (const step of buildWorkoutSequence(
    snapshot.exercises,
    snapshot.blocks
  )) {
    const exercise = snapshot.exercises[step.exerciseIndex]
    const set = recordedSets.get(
      `${exercise.onDemandWorkoutExerciseId}:${step.setNumber}`
    )
    const id = step.block?.id ?? "straight"
    const block = completedBlocks.get(id) ?? {
      id,
      title: step.block?.title ?? "Straight sets",
      completed: true,
    }
    block.completed &&= set !== undefined
    completedBlocks.set(id, block)
    if (set) {
      exerciseIds.add(exercise.exerciseId)
      totalHoldSeconds +=
        (set.durationSeconds ?? 0) * (exercise.unilateral ? 2 : 1)
    }
  }
  return {
    effort: snapshot.effort,
    blocks: [...completedBlocks.values()],
    exerciseCount: exerciseIds.size,
    totalHoldSeconds,
  }
}
