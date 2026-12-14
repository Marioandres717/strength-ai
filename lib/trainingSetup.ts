import { z } from "zod"

export const trainingSetupSchema = z.object({
  goal: z.enum(["strength", "hypertrophy", "both", "recomp", "fat_loss"]),
  equipmentPreset: z.enum([
    "full_gym",
    "dumbbells_only",
    "home_gym",
    "minimal",
  ]),
  experience: z.enum(["beginner", "intermediate", "advanced"]),
  daysPerWeek: z.union([
    z.literal(3),
    z.literal(4),
    z.literal(5),
    z.literal(6),
  ]),
  sessionLengthMin: z.union([z.literal(45), z.literal(60), z.literal(90)]),
  customDirectives: z.string().optional(),
})

export type TrainingSetup = z.infer<typeof trainingSetupSchema>
