// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { exercises } from "../data/exercises"
import { createWorkoutTestDb } from "../src/test/workoutDb"
import { generateOnDemandWorkoutOperation } from "./onDemandWorkoutGeneration.server"
import { seedExercises } from "./seed"

const gym = [...new Set(exercises.flatMap((entry) => entry.equipment))]
const scenarios = [
  ["Hardcore legs", "intense", 75],
  ["Hard lower body workout", "hard", 75],
  ["Intense legs, dumbbells only, 30 minutes", "intense", 30],
  ["Hardcore chest, biceps and abs workout", "intense", 90],
  ["Hard chest, biceps and abs", "hard", 90],
  ["Moderate chest, biceps and abs", "moderate", 90],
  ["Easy chest, biceps and abs", "easy", 90],
  ["Intense back, shoulders and triceps", "intense", 75],
  ["Intense, 25 minutes", "intense", 25],
  ["Intense with low energy", "intense", 75],
  ["Intense without supersets", "intense", 75],
  ["Bodyweight only", "moderate", 45],
] as const

describe.skipIf(process.env.RUN_OLLAMA_EFFORT !== "1")(
  "Ollama effort acceptance",
  () => {
    beforeEach(() => {
      vi.stubEnv("AI_PROVIDER", "ollama")
    })
    afterEach(() => vi.unstubAllEnvs())
    it.each(scenarios)(
      "%s",
      async (prompt, effort, timeMinutes) => {
        const database = createWorkoutTestDb()
        const directory = mkdtempSync(join(tmpdir(), "effort-live-"))
        try {
          seedExercises(database.db)
          const lowEnergy = prompt.includes("low energy")
          const restricted = /only/i.test(prompt)
          const result = await generateOnDemandWorkoutOperation(
            database.db,
            {
              requestId: crypto.randomUUID(),
              prompt,
              timeMinutes,
              equipment: restricted ? undefined : gym,
              focus: "hypertrophy",
              experience: "advanced",
              energy: lowEnergy ? 2 : 3,
            },
            directory
          )
          if (result.status !== "saved" || !result.preview)
            throw new Error(JSON.stringify(result))
          const {
            blocks = [],
            exercises: work,
            estimatedDurationSeconds,
            reasoning,
            constraints,
          } = result.preview
          const sets = work.reduce((n, e) => n + e.prescription.sets, 0)
          const pairs = blocks.filter((b) => b.format === "superset")
          console.warn(
            "[Effort]",
            prompt,
            JSON.stringify({
              sets,
              estimatedDurationSeconds,
              blocks: blocks.map((b) => [
                b.format,
                b.purpose,
                b.rounds,
                b.recoverySeconds,
              ]),
              movements: work.map((e) => e.exercise.name),
              reasoning,
            })
          )
          expect(constraints.effort).toBe(effort)
          expect(estimatedDurationSeconds).toBeLessThanOrEqual(timeMinutes * 60)
          expect(work.length).toBeLessThanOrEqual(12)
          expect(sets).toBeLessThanOrEqual(40)
          expect(blocks.length).toBeGreaterThan(0)
          expect(work.every((e) => e.prescription.coachNote?.trim())).toBe(true)
          if (restricted)
            expect(
              work.every((e) =>
                e.exercise.equipment.every(
                  (k) =>
                    k === "bodyweight" ||
                    (timeMinutes === 30 && k === "dumbbell")
                )
              )
            ).toBe(true)
          if (lowEnergy) expect(reasoning).toMatch(/low energy/i)
          if (effort === "easy" || prompt.includes("without supersets"))
            expect(blocks.every((b) => b.format === "straight")).toBe(true)
          if (effort === "hard") expect(pairs.length).toBeGreaterThanOrEqual(1)
          if (
            effort === "intense" &&
            timeMinutes >= 75 &&
            !lowEnergy &&
            !prompt.includes("without supersets")
          ) {
            expect(pairs.length).toBeGreaterThanOrEqual(2)
            expect(blocks[0].purpose).toBe("primary")
            expect(
              blocks.at(-1)?.purpose === "finisher" ||
                blocks.at(-1)?.format === "circuit"
            ).toBe(true)
          }
        } finally {
          database.close()
          rmSync(directory, { recursive: true, force: true })
        }
      },
      950000
    )
  }
)
