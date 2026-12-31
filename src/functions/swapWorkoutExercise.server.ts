import { and, eq } from "drizzle-orm"
import { getWorkoutRunOperation } from "../../lib/onDemandWorkouts.server"
import type { WorkoutDatabase } from "../../lib/onDemandWorkouts.server"
import { workoutExerciseSwap } from "../../lib/schema"
import { getWorkoutSwapOptions } from "../../lib/workoutSwaps"
import { prescriptionId } from "../types/session"
import type { WorkoutSwapInput } from "../types/session"

export function swapWorkoutExerciseOperation(
  database: WorkoutDatabase,
  input: WorkoutSwapInput
) {
  database.transaction(
    (tx) => {
      const run = getWorkoutRunOperation(tx, input.workoutLogId)
      const ref = input.prescriptionRef
      const id = prescriptionId(ref)
      const current = run.exercises.find(
        ({ prescription }) =>
          prescription.ref.kind === ref.kind &&
          prescriptionId(prescription.ref) === id
      )
      if (!current) throw new Error("Exercise does not belong to this workout.")
      if (current.exercise.id === input.replacementExerciseId) return
      if (current.exercise.id !== input.expectedExerciseId)
        throw new Error("Exercise swap conflicts with the saved workout.")
      if (
        run.completedAt ||
        run.persistedSets.some(
          ({ prescriptionRef }) =>
            prescriptionRef.kind === ref.kind &&
            prescriptionId(prescriptionRef) === id
        )
      )
        throw new Error(
          "Exercise swap conflicts with a committed set or completed workout."
        )
      const replacement = getWorkoutSwapOptions(run, ref).find(
        ({ exercise }) => exercise.id === input.replacementExerciseId
      )
      if (!replacement)
        throw new Error("Replacement exercise is unavailable for this workout.")
      const { loadKg, loadBasis, loadHistoryAt, coachNote } =
        replacement.prescription
      const original = run.swapOptions?.[id]?.[0]
      if (original?.exercise.id === replacement.exercise.id) {
        tx.delete(workoutExerciseSwap)
          .where(
            and(
              eq(workoutExerciseSwap.workoutLogId, run.workoutLogId),
              eq(workoutExerciseSwap.prescriptionId, id)
            )
          )
          .run()
        return
      }
      const values = {
        workoutLogId: run.workoutLogId,
        prescriptionId: id,
        exerciseId: replacement.exercise.id,
        details: { loadKg, loadBasis, loadHistoryAt, coachNote },
      }
      tx.insert(workoutExerciseSwap)
        .values(values)
        .onConflictDoUpdate({
          target: [
            workoutExerciseSwap.workoutLogId,
            workoutExerciseSwap.prescriptionId,
          ],
          set: { exerciseId: values.exerciseId, details: values.details },
        })
        .run()
    },
    { behavior: "immediate" }
  )
}
