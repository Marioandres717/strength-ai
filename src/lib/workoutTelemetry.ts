export interface WorkoutTelemetry {
  volumeKg: number
  setsLogged: number
  elapsedSeconds: number
  averageRir: number | null
}

export function summarizeWorkout(
  sets: readonly { weightKg: number; reps: number; rirActual: number | null }[],
  startedAt: Date,
  completedAt: Date
): WorkoutTelemetry {
  let volumeKg = 0
  let totalRir = 0
  let ratedSets = 0

  for (const set of sets) {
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
