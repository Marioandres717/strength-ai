import { describe, expect, it } from "vitest"
import { createWorkoutTestDb } from "../src/test/workoutDb"
import { exercises } from "../data/exercises"
import { exercise } from "./schema"
import { seedExercises } from "./seed"
import { buildGenerationContext } from "./onDemandWorkoutGeneration.server"

describe("exercise seeding", () => {
  it("adds missing entries idempotently while preserving existing IDs and custom exercises", () => {
    const test = createWorkoutTestDb()
    try {
      const existing = test.insertExercise({ name: "Back Squat" })
      const custom = test.insertExercise({ name: "Custom movement" })
      seedExercises(test.db)
      seedExercises(test.db)
      const rows = test.db.select().from(exercise).all()
      expect(rows).toHaveLength(exercises.length + 1)
      expect(rows.find((row) => row.name === existing.name)?.id).toBe(
        existing.id
      )
      expect(rows.find((row) => row.name === custom.name)?.id).toBe(custom.id)
      const context = buildGenerationContext(test.db, {
        requestId: crypto.randomUUID(),
        prompt: "workout",
        experience: "beginner",
        equipment: [...new Set(exercises.flatMap((entry) => entry.equipment))],
      })
      expect(Object.keys(context.baselines)).toHaveLength(
        context.library.length
      )
      expect(context.library.length).toBeGreaterThan(35)
    } finally {
      test.close()
    }
  })

  it("offers bench-free dumbbell compounds and bodyweight leg exercises on demand", () => {
    const test = createWorkoutTestDb()
    try {
      seedExercises(test.db)
      const request = {
        requestId: crypto.randomUUID(),
        prompt: "Full body workout",
        experience: "beginner",
      } as const
      const dumbbell = buildGenerationContext(test.db, {
        ...request,
        equipment: ["dumbbell"],
      })
      const bodyweight = buildGenerationContext(test.db, {
        ...request,
        equipment: ["bodyweight"],
      })

      expect(dumbbell.library.map((entry) => entry.name)).toEqual(
        expect.arrayContaining([
          "Dumbbell Floor Press",
          "One-Arm Dumbbell Row",
          "Dumbbell Romanian Deadlift",
          "Dumbbell Overhead Triceps Extension",
        ])
      )
      expect(
        dumbbell.library.flatMap((entry) => entry.equipment)
      ).not.toContain("bench")
      expect(bodyweight.library.map((entry) => entry.name)).toEqual(
        expect.arrayContaining(["Reverse Lunge", "Glute Bridge"])
      )
      expect(Object.values(bodyweight.baselines)).toEqual(
        Array.from({ length: bodyweight.library.length }, () => ({
          loadKg: 0,
          loadBasis: "bodyweight",
          loadHistoryAt: null,
        }))
      )
    } finally {
      test.close()
    }
  })
})
