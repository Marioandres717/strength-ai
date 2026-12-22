import { parseRepRangeUpper } from "./rules"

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
  exercises: { sets: number; repRange: string; restSeconds: number }[]
): number {
  if (!exercises.length) throw new Error("A workout must contain an exercise.")
  return (
    WARMUP_SECONDS +
    exercises.reduce(
      (sum, ex, index) =>
        sum +
        ex.sets * parseRepRangeUpper(ex.repRange) * SECONDS_PER_REP +
        (ex.sets - (index === exercises.length - 1 ? 1 : 0)) * ex.restSeconds,
      0
    ) +
    60 * (exercises.length - 1)
  )
}
