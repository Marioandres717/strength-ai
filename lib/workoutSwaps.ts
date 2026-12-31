import { prescriptionId } from "../src/types/session"
import type { PrescriptionRef, SessionRun } from "../src/types/session"

export function getWorkoutSwapOptions(
  run: Pick<SessionRun, "exercises" | "swapOptions">,
  ref: PrescriptionRef
) {
  const id = prescriptionId(ref)
  const used = new Set(run.exercises.map(({ exercise }) => exercise.id))
  return (run.swapOptions?.[id] ?? []).filter(
    ({ exercise }) => !used.has(exercise.id)
  )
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
