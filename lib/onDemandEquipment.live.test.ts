// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it, vi, afterEach } from "vitest"
import { exercises } from "../data/exercises"
import { onDemandWorkoutLoadEstimates } from "../data/on-demand-workout-load-estimates"
import { createWorkoutTestDb } from "../src/test/workoutDb"
import { generateOnDemandWorkoutOperation } from "./onDemandWorkoutGeneration.server"
import { seedExercises } from "./seed"

interface Scenario {
  label: string
  names: string[]
  minutes: number
  pair?: boolean
  short?: boolean
}

const kettlebells = [
  "Kettlebell Goblet Squat",
  "Kettlebell Swing",
  "Kettlebell Romanian Deadlift",
  "Single-Arm Kettlebell Row",
  "Single-Arm Kettlebell Overhead Press",
  "Kettlebell Reverse Lunge",
]
const bands = [
  "Band Squat",
  "Band Good Morning",
  "Band Bent-Over Row",
  "Band Overhead Press",
  "Band Biceps Curl",
  "Band Pull-Apart",
]
const trapBarAndLandmine = [
  "Trap Bar Deadlift",
  "Landmine Squat",
  "Single-Arm Landmine Press",
  "Landmine Row",
  "Trap Bar Shrug",
]

const scenarios: Scenario[] = [
  { label: "Kettlebells only", names: kettlebells, minutes: 30 },
  { label: "Resistance bands only", names: bands, minutes: 30 },
  {
    label: "Smith machine",
    names: [
      "Smith Machine Squat",
      "Smith Machine Bench Press",
      "Smith Machine Incline Press",
      "Smith Machine Romanian Deadlift",
    ],
    minutes: 30,
  },
  { label: "Trap bar and landmine", names: trapBarAndLandmine, minutes: 30 },
  {
    label: "Upper machines",
    names: [
      "Machine Chest Press",
      "Machine Shoulder Press",
      "Chest-Supported Machine Row",
    ],
    minutes: 30,
  },
  {
    label: "Lower machines",
    names: ["Machine Hip Abduction", "Machine Hip Adduction"],
    minutes: 30,
  },
  {
    label: "Dumbbells and bench",
    names: [
      "Arnold Press",
      "Dumbbell Pullover",
      "Alternating Dumbbell Curl",
      "Dumbbell Concentration Curl",
      "Dumbbell Shrug",
    ],
    minutes: 30,
  },
  {
    label: "Cables",
    names: [
      "Cable Upright Row",
      "Straight-Arm Cable Pulldown",
      "Overhead Cable Curl",
      "Cable Glute Kickback",
    ],
    minutes: 30,
  },
  {
    label: "Bodyweight only",
    names: ["Diamond Push-Ups", "Pike Push-Ups", "Bodyweight Walking Lunges"],
    minutes: 30,
  },
  {
    label: "Full gym",
    names: [
      "Kettlebell Goblet Squat",
      "Landmine Row",
      "Smith Machine Incline Press",
    ],
    minutes: 30,
  },
  { label: "Full gym, no machines", names: [], minutes: 30 },
  { label: "Kettlebells only, full body", names: [], minutes: 30 },
  { label: "Bands only, full body", names: [], minutes: 30 },
  {
    label: "Calves",
    names: ["Smith Machine Calf Raise", "Single-Leg Calf Raise"],
    minutes: 30,
  },
  { label: "Kettlebells only", names: kettlebells, minutes: 45 },
  { label: "Resistance bands only", names: bands, minutes: 45 },
  { label: "Trap bar and landmine", names: trapBarAndLandmine, minutes: 45 },
  {
    label: "Upper cables",
    names: [
      "Cable Upright Row",
      "Straight-Arm Cable Pulldown",
      "Overhead Cable Curl",
    ],
    minutes: 45,
  },
  { label: "Glute cable", names: ["Cable Glute Kickback"], minutes: 45 },
  {
    label: "Kettlebells only",
    names: ["Kettlebell Romanian Deadlift", "Kettlebell Reverse Lunge"],
    minutes: 30,
    pair: true,
  },
  {
    label: "Resistance bands only",
    names: ["Band Good Morning", "Band Biceps Curl"],
    minutes: 30,
    pair: true,
  },
  {
    label: "Trap bar",
    names: ["Trap Bar Deadlift", "Trap Bar Shrug"],
    minutes: 30,
    pair: true,
  },
  {
    label: "Landmine",
    names: ["Landmine Squat", "Single-Arm Landmine Press"],
    minutes: 30,
    pair: true,
  },
  { label: "Kettlebells only", names: kettlebells, minutes: 30, short: true },
  { label: "Resistance bands only", names: bands, minutes: 30, short: true },
]

afterEach(() => vi.unstubAllEnvs())
it.skipIf(process.env.RUN_OLLAMA_EQUIPMENT !== "1").each(scenarios)(
  "$label ($minutes min) $names",
  async ({ label, names, minutes, pair, short }) => {
    vi.stubEnv("AI_PROVIDER", "ollama")
    const db = createWorkoutTestDb()
    const dir = mkdtempSync(join(tmpdir(), "equipment-live-"))
    try {
      seedExercises(db.db)
      const fullGym = label.startsWith("Full gym")
      const restricted = label.includes("only")
      const equipment = [
        ...new Set(
          exercises
            .filter((e) => fullGym || names.includes(e.name))
            .flatMap((e) => e.equipment)
        ),
      ].filter((k) => k !== "bodyweight")
      const prefix = restricted
        ? label + ". "
        : label.includes("no machines")
          ? "Full body, no machines. "
          : ""
      const targets = short
        ? "6-6 reps, 2 RIR, 60 seconds rest"
        : "8-10 reps, 2 RIR, 75 seconds rest"
      const instruction = pair
        ? "Perform these two exercises in one straight block, one round with two sets per exercise. "
        : "Perform these movements in straight sets, 2 sets per exercise, " +
          targets +
          ". "
      const prompt =
        prefix +
        (names.length
          ? instruction + names.join(", ") + "."
          : "Moderate full body workout.")
      const result = await generateOnDemandWorkoutOperation(
        db.db,
        {
          requestId: crypto.randomUUID(),
          prompt,
          experience: "intermediate",
          timeMinutes: minutes,
          ...(restricted ? {} : { equipment }),
        },
        dir
      )
      if (names.length === 6 && minutes === 30 && !short) {
        expect(result).toMatchObject({
          status: "failed",
          code: "PRE_DISPATCH",
          attemptConsumed: false,
        })
        if (result.status === "failed")
          expect(result.reason).toContain(
            label === "Kettlebells only" ? "36 minutes" : "32 minutes"
          )
        return
      }
      if (result.status !== "saved" || !result.preview)
        throw new Error(JSON.stringify(result))
      const {
        constraints,
        exercises: work,
        estimatedDurationSeconds,
        alternatives,
        blocks,
      } = result.preview
      console.warn(
        "[Saved]",
        label,
        JSON.stringify({
          estimatedDurationSeconds,
          work: work.map(({ exercise: e, prescription: p }) => [
            e.name,
            p.loadKg,
            p.coachNote,
          ]),
        })
      )
      expect(estimatedDurationSeconds).toBeLessThanOrEqual(minutes * 60)
      expect(work.length).toBeGreaterThan(0)
      expect(work.map((w) => w.exercise.name)).toEqual(
        expect.arrayContaining(names)
      )
      for (const e of [
        ...work.map((w) => w.exercise),
        ...Object.values(alternatives).flat(),
      ]) {
        expect(
          e.equipment.every(
            (k) => k === "bodyweight" || constraints.equipment.includes(k)
          )
        ).toBe(true)
        if (label.includes("no machines"))
          expect(e.equipment.some((k) => k.endsWith(" machine"))).toBe(false)
        if (label.startsWith("Kettlebells"))
          expect(e.equipment).toEqual(["kettlebell"])
        if (/bands only/i.test(label))
          expect(e.equipment).toEqual(["resistance band"])
        if (label.startsWith("Bodyweight"))
          expect(e.equipment.every((k) => k === "bodyweight")).toBe(true)
      }
      for (const b of blocks ?? [])
        if (b.format === "straight")
          expect(b).toMatchObject({ rounds: 1, recoverySeconds: 0 })
      for (const { exercise: e, prescription: p } of work) {
        if (pair) expect(p.sets).toBe(2)
        if (names.length && !pair)
          expect(p).toMatchObject({
            sets: 2,
            repRange: short ? "6-6" : "8-10",
            rirTarget: 2,
            restSeconds: short ? 60 : 75,
          })
        expect(p.loadKg).toBeLessThanOrEqual(
          onDemandWorkoutLoadEstimates[e.name]
        )
        expect(p.coachNote?.trim()).toBeTruthy()
        if (e.name === "Smith Machine Squat")
          expect(p.coachNote).toContain("across your upper back")
        if (e.name === "Straight-Arm Cable Pulldown")
          expect(p.coachNote).toContain("toward your thighs")
        if (e.equipment.includes("resistance band")) {
          expect(p.loadKg).toBe(0)
          expect(p.coachNote).toMatch(/band tension/i)
        }
        if (e.unilateral) expect(p.coachNote).toMatch(/per (leg|side)/i)
      }
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  },
  950000
)
