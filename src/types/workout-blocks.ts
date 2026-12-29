import { z } from "zod"

export const MAX_HOLD_DURATION_SECONDS = 7200

export const workoutEffortSchema = z.enum([
  "easy",
  "moderate",
  "hard",
  "intense",
])
export type WorkoutEffort = z.infer<typeof workoutEffortSchema>

export const exerciseTargetSchema = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("reps"),
      min: z.number().int().min(1).max(100),
      max: z.number().int().min(1).max(100),
    }),
    z.object({
      kind: z.literal("duration"),
      minSeconds: z.number().int().min(1).max(MAX_HOLD_DURATION_SECONDS),
      maxSeconds: z.number().int().min(1).max(MAX_HOLD_DURATION_SECONDS),
    }),
  ])
  .refine((target) =>
    target.kind === "reps"
      ? target.min <= target.max
      : target.minSeconds <= target.maxSeconds
  )
export type ExerciseTarget = z.infer<typeof exerciseTargetSchema>

export const workoutBlockSchema = z.object({
  id: z.string().min(1),
  orderIndex: z.number().int().nonnegative(),
  title: z.string().min(1),
  purpose: z.enum(["primary", "accessory", "finisher"]),
  format: z.enum(["straight", "superset", "circuit"]),
  exerciseIds: z.array(z.string().min(1)).min(1).max(12),
  rounds: z.number().int().min(1).max(10),
  transitionSeconds: z.number().int().min(0).max(600),
  recoverySeconds: z.number().int().min(0).max(600),
})
export type WorkoutBlock = z.infer<typeof workoutBlockSchema>
export type BlockPurpose = WorkoutBlock["purpose"]
export type BlockFormat = WorkoutBlock["format"]
