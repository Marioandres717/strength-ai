import { prescriptionRefSchema } from "../types/on-demand-workout"
import { MAX_HOLD_DURATION_SECONDS } from "../types/workout-blocks"
import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"
import { db } from "../../lib/db"
import { logSetOperation } from "./logSet.server"

export type { LogSetResult } from "./logSet.server"

const inputSchema = z.object({
  workoutLogId: z.string().min(1),
  plannedExerciseId: z.string().min(1).optional(),
  prescriptionRef: prescriptionRefSchema.optional(),
  expectedExerciseId: z.string().min(1).optional(),
  setNumber: z.number().int().min(1),
  weightKg: z.number().min(0).max(500),
  reps: z.number().int().min(0).max(100),
  rirActual: z.number().int().min(0).max(10),
  durationSeconds: z
    .number()
    .int()
    .min(1)
    .max(MAX_HOLD_DURATION_SECONDS)
    .nullish(),
  loggedAt: z.string().datetime({ offset: true }),
})

export const logSetFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => inputSchema.parse(data))
  .handler(({ data }) =>
    logSetOperation(db, {
      ...data,
      loggedAt: new Date(data.loggedAt),
    })
  )
