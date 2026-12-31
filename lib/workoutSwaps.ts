import { prescriptionId } from "../src/types/session"
import type { PrescriptionRef, SessionRun } from "../src/types/session"
import { estimateOnDemandWorkoutDuration } from "./onDemandWorkoutDuration"

export function getWorkoutSwapOptions(
  run: Pick<
    SessionRun,
    "source" | "exercises" | "blocks" | "swapOptions" | "swapTimeLimitSeconds"
  >,
  ref: PrescriptionRef
) {
  const id = prescriptionId(ref)
  const used = new Set(run.exercises.map(({ exercise }) => exercise.id))
  const candidates = (run.swapOptions?.[id] ?? []).filter(
    ({ exercise }) => !used.has(exercise.id)
  )
  if (run.source.kind === "planned") return candidates
  const limit = run.swapTimeLimitSeconds
  if (limit === undefined) return []

  return candidates.filter((candidate) => {
    const result = applyWorkoutSwap(run, ref, candidate)
    return (
      estimateOnDemandWorkoutDuration(
        result.exercises.map(({ exercise, prescription }) => ({
          ...prescription,
          exerciseId: exercise.id,
          // Flat revisions use the historical, single-side duration calculation.
          unilateral: result.blocks ? exercise.unilateral : undefined,
        })),
        result.blocks
      ) <= limit
    )
  })
}

export function applyWorkoutSwap<
  T extends Pick<SessionRun, "exercises" | "blocks">,
>(
  run: T,
  ref: PrescriptionRef,
  replacement: SessionRun["exercises"][number]
): T {
  const id = prescriptionId(ref)
  const current = run.exercises.find(
    (entry) => prescriptionId(entry.prescription.ref) === id
  )
  if (!current) return run

  return {
    ...run,
    exercises: run.exercises.map((entry) =>
      entry === current ? replacement : entry
    ),
    blocks: run.blocks?.map((block) => ({
      ...block,
      exerciseIds: block.exerciseIds.map((exerciseId) =>
        exerciseId === current.exercise.id
          ? replacement.exercise.id
          : exerciseId
      ),
    })),
  }
}
