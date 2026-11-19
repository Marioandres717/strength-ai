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
})
