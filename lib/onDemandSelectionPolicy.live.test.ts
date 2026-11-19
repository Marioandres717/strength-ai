// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { mkdtempSync, rmSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { createWorkoutTestDb } from "../src/test/workoutDb"
import { seedExercises } from "./seed"
import { generateOnDemandWorkoutOperation } from "./onDemandWorkoutGeneration.server"

describe.skipIf(process.env.RUN_OLLAMA_AI_SMOKE !== "1")(
  "live selection policy",
  () => {
    const database = createWorkoutTestDb()
    const directory = mkdtempSync(join(tmpdir(), "selection-live-"))
    beforeAll(() => {
      vi.stubEnv("AI_PROVIDER", "ollama")
      seedExercises(database.db)
    })
    afterAll(() => {
      database.close()
      rmSync(directory, { recursive: true, force: true })
      vi.unstubAllEnvs()
    })
    it.each(["core", "chest"])(
      "generates a %s workout",
      async (prompt) => {
        const result = await generateOnDemandWorkoutOperation(
          database.db,
          {
            requestId: crypto.randomUUID(),
            prompt,
            equipment: [
              "bodyweight",
              "cable machine",
              "barbell",
              "bench",
              "rack",
            ],
            experience: "beginner",
            timeMinutes: 30,
          },
          directory
        )
        expect(result.status, JSON.stringify(result)).toBe("saved")
      },
      240000
    )
    it("explains conflicting focus and soreness", async () => {
      const result = await generateOnDemandWorkoutOperation(
        database.db,
        {
          requestId: crypto.randomUUID(),
          prompt: "core",
          soreness: "abs sore",
          equipment: ["bodyweight"],
          experience: "beginner",
        },
        directory
      )
      expect(result.status).toBe("failed")
      if (result.status === "failed")
        expect(result.reason).toContain("Cannot satisfy core focus")
    })
  }
)
