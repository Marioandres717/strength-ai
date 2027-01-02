import { isBand } from "../../lib/onDemandEquipment"
import { prescriptionId } from "../types/session"
import type { PrescriptionRef } from "../types/session"
import { MAX_HOLD_DURATION_SECONDS } from "../types/workout-blocks"
import { validateWorkoutTimestamp } from "../../lib/workoutValidation"
import { randomUUID } from "node:crypto"
import { and, eq } from "drizzle-orm"
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3"
import {
  exercise,
  onDemandWorkoutExercise,
  plannedExercise,
  setLog,
  workoutLog,
  workoutExerciseSwap,
} from "../../lib/schema"
import type * as workoutSchema from "../../lib/schema"

type WorkoutDatabase = BetterSQLite3Database<typeof workoutSchema>

export interface LogSetInput {
  workoutLogId: string
  plannedExerciseId?: string
  prescriptionRef?: PrescriptionRef
  expectedExerciseId?: string
  setNumber: number
  weightKg: number
  reps: number
  rirActual: number
  durationSeconds?: number | null
  loggedAt: Date
}

export interface LogSetResult {
  setLogId: string
  alreadyExisted: boolean
}

function validateSetMeasurement(input: LogSetInput, timed: boolean): void {
  if (!timed) {
    if (input.durationSeconds != null)
      throw new Error("Invalid set: rep sets require repetitions.")
    if (!Number.isInteger(input.reps) || input.reps < 1 || input.reps > 100)
      throw new Error("Invalid rep count. Enter between 1 and 100 repetitions.")
    return
  }
  const duration = input.durationSeconds
  if (
    duration == null ||
    !Number.isInteger(duration) ||
    duration < 1 ||
    duration > MAX_HOLD_DURATION_SECONDS ||
    input.weightKg !== 0 ||
    input.reps !== 0 ||
    input.rirActual !== 0
  )
    throw new Error(
      "Invalid hold: enter actual seconds with zero weight, reps and RIR."
    )
}

export function logSetOperation(
  database: WorkoutDatabase,
  input: LogSetInput
): LogSetResult {
  return database.transaction((tx) => {
    const workout = tx
      .select()
      .from(workoutLog)
      .where(eq(workoutLog.id, input.workoutLogId))
      .limit(1)
      .all()[0]

    if (!workout) {
      throw new Error(`Workout log ${input.workoutLogId} not found.`)
    }

    const ref =
      input.prescriptionRef ??
      (input.plannedExerciseId
        ? {
            kind: "planned" as const,
            plannedExerciseId: input.plannedExerciseId,
          }
        : null)
    if (!ref) throw new Error("Prescription reference required.")
    const swap = tx
      .select({ exerciseId: workoutExerciseSwap.exerciseId })
      .from(workoutExerciseSwap)
      .where(
        and(
          eq(workoutExerciseSwap.workoutLogId, workout.id),
          eq(workoutExerciseSwap.prescriptionId, prescriptionId(ref))
        )
      )
      .get()
    const checkExercise = (originalExerciseId: string) => {
      if (
        swap
          ? input.expectedExerciseId !== swap.exerciseId
          : input.expectedExerciseId !== undefined &&
            input.expectedExerciseId !== originalExerciseId
      )
        throw new Error(
          "Set conflicts with the current exercise in this workout."
        )
    }
    if (ref.kind === "on_demand_workout") {
      const prescription = tx
        .select()
        .from(onDemandWorkoutExercise)
        .where(eq(onDemandWorkoutExercise.id, ref.onDemandWorkoutExerciseId))
        .get()
      if (
        prescription?.onDemandWorkoutRevisionId !==
          workout.onDemandWorkoutRevisionId ||
        prescription.userId !== workout.userId
      )
        throw new Error("Exercise does not belong to this workout revision.")
      checkExercise(prescription.exerciseId)
      if (input.weightKg !== 0) {
        const equipment = tx
          .select({ items: exercise.equipment })
          .from(exercise)
          .where(eq(exercise.id, swap?.exerciseId ?? prescription.exerciseId))
          .get()
        if (equipment && isBand(equipment.items))
          throw new Error("Log band exercises with reps and effort only.")
      }
      if (
        !Number.isInteger(input.setNumber) ||
        input.setNumber < 1 ||
        input.setNumber > prescription.sets
      )
        throw new Error("Set exceeds prescribed count.")
      validateSetMeasurement(input, prescription.target?.kind === "duration")
      validateWorkoutTimestamp(input.loggedAt, workout.startedAt)
      const existing = tx
        .select()
        .from(setLog)
        .where(
          and(
            eq(setLog.workoutLogId, workout.id),
            eq(setLog.onDemandWorkoutExerciseId, prescription.id),
            eq(setLog.setNumber, input.setNumber)
          )
        )
        .get()
      if (existing) {
        if (
          existing.weightKg !== input.weightKg ||
          existing.reps !== input.reps ||
          existing.rirActual !== input.rirActual ||
          existing.durationSeconds !== (input.durationSeconds ?? null) ||
          existing.loggedAt.getTime() !==
            Math.floor(input.loggedAt.getTime() / 1000) * 1000
        )
          throw new Error("Committed set conflicts with the saved values.")
        return { setLogId: existing.id, alreadyExisted: true }
      }
      if (workout.completedAt) throw new Error("Workout is already completed.")
      const id = randomUUID()
      tx.insert(setLog)
        .values({
          id,
          workoutLogId: workout.id,
          onDemandWorkoutExerciseId: prescription.id,
          setNumber: input.setNumber,
          weightKg: input.weightKg,
          reps: input.reps,
          rirActual: input.rirActual,
          durationSeconds: input.durationSeconds,
          loggedAt: input.loggedAt,
          userId: workout.userId,
        })
        .run()
      return { setLogId: id, alreadyExisted: false }
    }
    if (!workout.sessionTemplateId) throw new Error("Wrong workout source.")
    validateSetMeasurement(input, false)
    const plannedExerciseId = ref.plannedExerciseId
    if (workout.completedAt !== null) {
      throw new Error(`Workout log ${input.workoutLogId} is already completed.`)
    }

    const planned = tx
      .select()
      .from(plannedExercise)
      .where(
        and(
          eq(plannedExercise.id, plannedExerciseId),
          eq(plannedExercise.sessionTemplateId, workout.sessionTemplateId)
        )
      )
      .limit(1)
      .all()[0]

    if (!planned) {
      throw new Error(
        `Planned exercise ${plannedExerciseId} does not belong to workout ${input.workoutLogId}.`
      )
    }

    checkExercise(planned.exerciseId)
    if (input.setNumber > planned.sets) {
      throw new Error(
        `Set ${input.setNumber} exceeds the ${planned.sets} prescribed sets for planned exercise ${planned.id}.`
      )
    }

    const existing = tx
      .select({ id: setLog.id })
      .from(setLog)
      .where(
        and(
          eq(setLog.workoutLogId, input.workoutLogId),
          eq(setLog.plannedExerciseId, plannedExerciseId),
          eq(setLog.setNumber, input.setNumber)
        )
      )
      .limit(1)
      .all()[0]

    if (existing) {
      return { setLogId: existing.id, alreadyExisted: true }
    }

    const setLogId = randomUUID()
    tx.insert(setLog)
      .values({
        id: setLogId,
        workoutLogId: input.workoutLogId,
        plannedExerciseId,
        setNumber: input.setNumber,
        weightKg: input.weightKg,
        reps: input.reps,
        rirActual: input.rirActual,
        loggedAt: input.loggedAt,
        userId: workout.userId,
      })
      .run()

    return { setLogId, alreadyExisted: false }
  })
}
