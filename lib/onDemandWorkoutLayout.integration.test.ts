// @vitest-environment node
import { afterEach, beforeEach, expect, it } from "vitest"
import { exercises } from "../data/exercises"
import { createWorkoutTestDb } from "../src/test/workoutDb"
import { seedExercises } from "./seed"
import {
  buildGenerationContext,
  generateOnDemandWorkoutWithReconsideration,
} from "./onDemandWorkoutGeneration.server"
import { planLocalLayout } from "./onDemandWorkoutLayout"
import {
  generationWorkoutDuration,
  isCompound,
  validateWorkoutProgramming,
} from "./onDemandWorkoutProgramming"
import { buildWorkoutSequence } from "./workoutSequence"
import { validateSelection } from "./onDemandSelectionPolicy"

let db: ReturnType<typeof createWorkoutTestDb>
beforeEach(() => {
  db = createWorkoutTestDb()
  seedExercises(db.db)
})
afterEach(() => db.close())

function setup(prompt: string, timeMinutes = 75) {
  const input = {
    requestId: crypto.randomUUID(),
    prompt,
    timeMinutes,
    experience: "advanced" as const,
    focus: "hypertrophy" as const,
    equipment: prompt.includes("only")
      ? undefined
      : [...new Set(exercises.flatMap((e) => e.equipment))],
  }
  const context = buildGenerationContext(db.db, input)
  return { input, context, plan: planLocalLayout(input, context) }
}

it.each([
  ["Hardcore legs", 75],
  ["Hard lower body workout", 75],
  ["Intense legs, dumbbells only, 30 minutes", 30],
  ["Intense back, shoulders and triceps", 75],
  ["Hardcore chest, biceps and abs", 90],
  ["Intense, 25 minutes", 25],
  ["Bodyweight only", 45],
  ["Kettlebells only", 30],
  ["Resistance bands only", 30],
] as const)(
  "preserves coverage and timing across local choices for %s",
  (prompt, minutes) => {
    const { input, context, plan } = setup(prompt, minutes)
    if (!plan) throw new Error("Expected a feasible layout")
    const ids = plan.slots.flatMap((slot) => slot.choices.map((e) => e.id))
    expect(new Set(ids).size).toBe(ids.length)
    for (const slot of plan.slots) {
      for (const choice of slot.choices) {
        const prescriptions = plan.slots.map((s) =>
          s === slot
            ? { ...s.prescription, exerciseId: choice.id }
            : s.prescription
        )
        const blocks = plan.blocks.map((b) => ({
          ...b,
          exerciseIds: b.exerciseIds.map((id) =>
            id === slot.prescription.exerciseId ? choice.id : id
          ),
        }))
        expect(
          validateSelection(input, context.library, prescriptions, context)
        ).toEqual([])
        expect(
          validateWorkoutProgramming(input, context, prescriptions, blocks)
        ).toEqual([])
        expect(generationWorkoutDuration(prescriptions, blocks, context)).toBe(
          plan.duration
        )
      }
    }
    expect(plan.duration).toBeLessThanOrEqual(minutes * 60)
    if (prompt.includes("back"))
      expect(plan.slots[0].choices.every((e) => e.movement === "pull")).toBe(
        true
      )
    if (prompt.includes("abs"))
      expect(plan.blocks.at(-1)?.format).toBe("circuit")
  }
)

it("executes every pulling compound before triceps isolation rounds", () => {
  const { plan } = setup("Intense back, shoulders and triceps")
  if (!plan) throw new Error("Expected a feasible layout")
  const steps = buildWorkoutSequence(
    plan.slots.map((slot) => slot.prescription),
    plan.blocks
  )
  const choices = steps.map((step) => plan.slots[step.exerciseIndex].choices)
  const firstIsolation = choices.findIndex((entries) =>
    entries.some((e) => e.movement === "isolation")
  )
  expect(firstIsolation).toBeGreaterThan(0)
  expect(choices.slice(firstIsolation).flat().some(isCompound)).toBe(false)
  expect(
    plan.blocks.filter((b) => b.format === "superset").length
  ).toBeGreaterThanOrEqual(2)
  expect(plan.blocks.at(-1)?.purpose).toBe("finisher")
})

it("gives a heavy pull its own recovery in a compact barbell gym", () => {
  const { input, context } = setup("A balanced 30 minute workout", 30)
  const available = [
    "Back Squat",
    "Romanian Deadlift",
    "Push-Ups",
    "Barbell Row",
    "Bicep Curl",
    "Barbell Bench Press",
  ]
  const plan = planLocalLayout(input, {
    ...context,
    library: context.library.filter((e) => available.includes(e.name)),
  })
  expect(plan?.slots[1].choices[0].name).toBe("Barbell Row")
  expect(plan?.blocks[0].format).toBe("straight")
  expect(plan?.duration).toBeLessThanOrEqual(1800)
})

it.each([
  ["Kettlebells only", "kettlebell", 2145],
  ["Bands only", "resistance band", 1905],
] as const)(
  "checks the entire %s list against the budget before dispatch",
  async (restriction, key, seconds) => {
    const names = exercises
      .filter((e) => e.equipment.includes(key))
      .map((e) => e.name)
    const prompt =
      restriction +
      ". Straight sets, 2 sets per exercise, 8-10 reps, 2 RIR, 75 seconds rest. " +
      names.join(", ") +
      "."
    const { input, context, plan } = setup(prompt, 30)
    expect(plan).toBeUndefined()
    const result = await generateOnDemandWorkoutWithReconsideration(
      input,
      context
    )
    expect(result.status).toBe("infeasible")
    expect(result.reasoning).toContain(Math.ceil(seconds / 60) + " minutes")
    const longer = setup(prompt, 45).plan
    expect(longer?.duration).toBe(seconds)
    expect(longer?.slots.map((s) => s.choices[0].name)).toEqual(names)
    expect(longer?.blocks).toMatchObject([
      { format: "straight", rounds: 1, recoverySeconds: 0 },
    ])
    for (const slot of longer?.slots ?? [])
      expect(slot.prescription).toMatchObject({
        sets: 2,
        restSeconds: 75,
        repRange: "8-10",
        rirTarget: 2,
      })
  }
)

it("keeps named exercises in a straight block when only the set count is specified", () => {
  const { plan } = setup(
    "Perform these two exercises in one straight block, one round with two sets per exercise. Trap Bar Deadlift, Trap Bar Shrug.",
    30
  )
  expect(plan?.slots.map((s) => s.choices.map((e) => e.name))).toEqual([
    ["Trap Bar Deadlift"],
    ["Trap Bar Shrug"],
  ])
  expect(plan?.slots.map((s) => s.prescription.sets)).toEqual([2, 2])
})

it("leaves custom set counts and explicit techniques to the full schema", () => {
  expect(setup("Three sets of Barbell Bench Press").plan).toBeUndefined()
  expect(setup("Easy legs with a circuit").plan).toBeUndefined()
})
