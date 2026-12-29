import { parseRepRangeUpper } from "./rules"
import { buildWorkoutSequence } from "./workoutSequence"
import type { ExerciseTarget, WorkoutBlock } from "../src/types/workout-blocks"

const WARMUP_SECONDS = 300
const SECONDS_PER_REP = 4
export const MIN_ON_DEMAND_WORKOUT_SECONDS = WARMUP_SECONDS + SECONDS_PER_REP

export function orderOnDemandWorkoutExercises<T>(
  exercises: T[],
  movement: (exercise: T) => string | undefined
): T[] {
  return [...exercises].sort(
    (a, b) =>
      Number(movement(a) === "isolation") - Number(movement(b) === "isolation")
  )
}

export function estimateOnDemandWorkoutDuration(
  exercises: readonly {
    sets: number
    repRange: string
    restSeconds: number
    exerciseId?: string
    target?: ExerciseTarget | null
    unilateral?: boolean
  }[],
  blocks?: readonly WorkoutBlock[] | null
): number {
  if (!exercises.length) throw new Error("A workout must contain an exercise.")
  return buildWorkoutSequence(exercises, blocks).reduce((total, step) => {
    const { target, repRange, unilateral } = exercises[step.exerciseIndex]
    const workingSeconds =
      target?.kind === "duration"
        ? target.maxSeconds
        : (target?.max ?? parseRepRangeUpper(repRange)) * SECONDS_PER_REP
    return (
      total +
      workingSeconds * (unilateral ? 2 : 1) +
      (step.recovery?.seconds ?? 0) +
      step.setupSeconds
    )
  }, WARMUP_SECONDS)
}
