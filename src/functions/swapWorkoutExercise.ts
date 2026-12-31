import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"
import { db } from "../../lib/db"
import { prescriptionRefSchema } from "../types/on-demand-workout"
import { swapWorkoutExerciseOperation } from "./swapWorkoutExercise.server"

export const swapWorkoutExerciseFn = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({
        workoutLogId: z.string().min(1),
        prescriptionRef: prescriptionRefSchema,
        expectedExerciseId: z.string().min(1),
        replacementExerciseId: z.string().min(1),
      })
      .parse(data)
  )
  .handler(({ data }) => swapWorkoutExerciseOperation(db, data))
