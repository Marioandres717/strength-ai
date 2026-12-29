import { afterEach, describe, expect, it } from "vitest"
import { createWorkoutTestDb } from "../src/test/workoutDb"
import type { WorkoutTestDb } from "../src/test/workoutDb"
import { PlanGenerationSchema } from "./ai"
import type { generatePlan } from "./ai"
import { generateAndSavePlan } from "./planGeneration.server"
import {
  plannedExercise,
  program,
  sessionTemplate,
  userProfile,
} from "./schema"
import { saveTrainingProfile } from "./trainingProfile.server"
import type { TrainingSetup } from "./trainingSetup"

const setup: TrainingSetup = {
  goal: "strength",
  equipmentPreset: "home_gym",
  experience: "intermediate",
  daysPerWeek: 4,
  sessionLengthMin: 60,
  customDirectives: "Prefer neutral-grip pressing",
}

const plan = PlanGenerationSchema.parse({
  program: {
    name: "Strength Foundation",
    weeksTotal: 4,
    sessionsPerWeek: 4,
    aiRationale: "Progress a small group of compound lifts.",
  },
  weeks: [1, 2, 3, 4].map((weekNumber) => ({
    weekNumber,
    sessions: [
      {
        dayLabel: "Lower Strength",
        focus: "strength",
        exercises: [
          {
            exerciseName: "Back Squat",
            orderIndex: 0,
            sets: 3,
            repRange: "5-7",
            loadKg: 50,
            rirTarget: 2,
            restSeconds: 120,
            coachNote: "Brace before each rep.",
          },
        ],
      },
    ],
  })),
})

const contexts: WorkoutTestDb[] = []

function makeContext() {
  const context = createWorkoutTestDb()
  context.insertExercise()
  contexts.push(context)
  return context
}

afterEach(() => {
  while (contexts.length) contexts.pop()?.close()
})

describe("optional plan generation", () => {
  it("saves onboarding once without writing a program", () => {
    const { db } = makeContext()
    const saved = saveTrainingProfile(db, setup)

    expect(saveTrainingProfile(db, setup)).toEqual(saved)
    expect(db.select().from(userProfile).all()).toEqual([
      expect.objectContaining({
        id: saved.profileId,
        sessionsPerWeek: 4,
        sessionLengthMin: 60,
        customDirectives: setup.customDirectives,
      }),
    ])
    expect(db.select().from(userProfile).get()?.equipment).toContain("rack")
    expect(db.select().from(program).all()).toHaveLength(0)
    expect(db.select().from(sessionTemplate).all()).toHaveLength(0)
  })

  it("uses the saved profile on retry and persists only one active plan for overlapping requests", async () => {
    const { db } = makeContext()
    const { profileId } = saveTrainingProfile(db, setup)
    await expect(
      generateAndSavePlan(db, undefined, () =>
        Promise.reject(new Error("Unavailable"))
      )
    ).rejects.toThrow("Unavailable")
    expect(db.select().from(program).all()).toHaveLength(0)

    const buildPlan: typeof generatePlan = (input) => {
      expect(input).toMatchObject({
        experience: "intermediate",
        sessionsPerWeek: 4,
        sessionLengthMin: 60,
        customDirectives: setup.customDirectives,
      })
      return Promise.resolve(plan)
    }
    const first = generateAndSavePlan(db, undefined, buildPlan)
    const second = generateAndSavePlan(db, undefined, buildPlan)
    const [firstResult, secondResult] = await Promise.all([first, second])

    expect(firstResult.profileId).toBe(profileId)
    expect(secondResult).toEqual(firstResult)
    expect(db.select().from(userProfile).all()).toHaveLength(1)
    expect(db.select().from(program).all()).toHaveLength(1)
    expect(db.select().from(sessionTemplate).all()).toHaveLength(4)
    expect(db.select().from(plannedExercise).all()).toHaveLength(4)
  })

  it("persists the upfront profile and plan together after successful generation", async () => {
    const { db } = makeContext()
    await expect(
      generateAndSavePlan(db, setup, () =>
        Promise.reject(new Error("Unavailable"))
      )
    ).rejects.toThrow("Unavailable")
    expect(db.select().from(userProfile).all()).toHaveLength(0)
    expect(db.select().from(program).all()).toHaveLength(0)

    const result = await generateAndSavePlan(db, setup, () =>
      Promise.resolve(plan)
    )
    expect(db.select().from(userProfile).get()?.id).toBe(result.profileId)
    expect(db.select().from(program).get()?.id).toBe(result.programId)
  })

  it("excludes on-demand-only exercises from the scheduled plan catalog", async () => {
    const context = makeContext()
    context.insertExercise({
      name: "Plank",
      equipment: ["bodyweight"],
      measurement: "duration",
      onDemandOnly: true,
    })
    await generateAndSavePlan(context.db, setup, (input) => {
      expect(input.exerciseLibrary.map(({ name }) => name)).toEqual([
        "Back Squat",
      ])
      return Promise.resolve(plan)
    })
  })
})
