import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { exercises } from "../data/exercises"
import { createWorkoutTestDb } from "../src/test/workoutDb"
import type { GenerateOnDemandWorkoutInput } from "../src/types/on-demand-workout"
import type { ExerciseTarget, WorkoutBlock } from "../src/types/workout-blocks"
import {
  buildGenerationContext,
  finalizeGenerationReceipt,
} from "./onDemandWorkoutGeneration.server"
import { generationWorkoutDuration } from "./onDemandWorkoutProgramming"
import { onDemandWorkoutGenerationRequest } from "./schema"
import { seedExercises } from "./seed"
import { editOnDemandWorkoutOperation } from "./onDemandWorkouts.server"

interface Lift {
  name: string
  sets: number
  target: ExerciseTarget
  rirTarget: number
  restSeconds: number
}
type Block = Pick<WorkoutBlock, "purpose" | "format"> & { lifts: Lift[] }

const reps = (
  name: string,
  sets = 3,
  rirTarget = 2,
  max = 12,
  restSeconds = 90
): Lift => ({
  name,
  sets,
  rirTarget,
  restSeconds,
  target: { kind: "reps", min: max - 2, max },
})
const hold = (name: string, sets = 3, maxSeconds = 45): Lift => ({
  name,
  sets,
  rirTarget: 0,
  restSeconds: 60,
  target: { kind: "duration", minSeconds: maxSeconds - 15, maxSeconds },
})
const main = (...lifts: Lift[]): Block => ({
  purpose: "primary",
  format: "straight",
  lifts,
})
const pair = (...lifts: Lift[]): Block => ({
  purpose: "accessory",
  format: "superset",
  lifts,
})
const finish = (...lifts: Lift[]): Block => ({
  purpose: "finisher",
  format: lifts.length === 2 ? "superset" : "straight",
  lifts,
})

const hardLegs = [
  main(
    reps("Back Squat", 4, 2, 8, 120),
    reps("Romanian Deadlift", 3, 2, 10, 120)
  ),
  pair(reps("Leg Extension"), reps("Cable Pull-Through")),
]
const intenseLegs = [
  ...hardLegs,
  pair(reps("Seated Leg Curl"), reps("Seated Calf Raise")),
  finish(hold("Wall Sit")),
]
const intenseChest: Block[] = [
  main(
    reps("Barbell Bench Press", 4, 1, 8, 120),
    reps("Incline Dumbbell Press", 4, 2, 10)
  ),
  pair(reps("Push-Ups"), reps("Pec Deck Fly")),
  pair(reps("Bicep Curl"), reps("Incline Dumbbell Curl")),
  finish(reps("Hammer Curl"), reps("Cable Curl", 3, 0)),
  {
    purpose: "accessory",
    format: "circuit",
    lifts: [
      reps("Hanging Knee Raise"),
      reps("Cable Crunch"),
      reps("Reverse Crunch"),
      hold("Plank"),
    ],
  },
]

let database: ReturnType<typeof createWorkoutTestDb>
beforeEach(() => {
  database = createWorkoutTestDb()
  seedExercises(database.db)
})
afterEach(() => database.close())

function workoutFixture(
  prompt: string,
  routine: Block[],
  overrides: Partial<GenerateOnDemandWorkoutInput> = {}
) {
  const input: GenerateOnDemandWorkoutInput = {
    requestId: crypto.randomUUID(),
    prompt,
    timeMinutes: 75,
    equipment: [...new Set(exercises.flatMap(({ equipment }) => equipment))],
    focus: "hypertrophy",
    energy: 3,
    experience: "advanced",
    ...overrides,
  }
  const context = buildGenerationContext(database.db, input)
  const prescribed = routine.map(({ lifts }) =>
    lifts.map(({ name, target, ...lift }) => {
      const entry = context.library.find((exercise) => exercise.name === name)
      if (!entry) throw new Error(`Missing eligible catalog entry ${name}`)
      return {
        ...lift,
        exerciseId: entry.id,
        target,
        repRange:
          target.kind === "duration" ? "1-1" : `${target.min}-${target.max}`,
        loadKg: context.baselines[entry.id].loadKg,
        coachNote: "Control the movement and stop at the prescribed target.",
      }
    })
  )
  const blocks = routine.map(
    ({ purpose, format }, orderIndex): WorkoutBlock => ({
      id: `block-${orderIndex}`,
      orderIndex,
      title: `Training block ${orderIndex + 1}`,
      purpose,
      format,
      exerciseIds: prescribed[orderIndex].map(({ exerciseId }) => exerciseId),
      transitionSeconds: format === "straight" ? 60 : 10,
      recoverySeconds: format === "straight" ? 0 : 75,
      rounds: format === "straight" ? 1 : prescribed[orderIndex][0].sets,
    })
  )
  const response = {
    status: "workout",
    reasoning:
      "Prioritize the requested muscle groups and leave time to recover.",
    title: "Strength training session",
    focus: context.constraints.focus,
    resolvedConstraints: context.constraints,
    exercises: prescribed.flat(),
    blocks,
    estimatedDurationSeconds: 1,
  }
  function save() {
    const requestHash = "fixture-hash"
    database.db
      .insert(onDemandWorkoutGenerationRequest)
      .values({
        id: input.requestId,
        requestHash,
        input,
        context,
        status: "calling",
        quotaDay: "2026-12-29",
        updatedAt: new Date(),
        callStartedAt: new Date(),
      })
      .run()
    return finalizeGenerationReceipt(database.db, {
      version: 1,
      requestId: input.requestId,
      requestHash,
      input,
      context,
      response,
      receivedAt: new Date().toISOString(),
    })
  }
  return { input, context, response, save }
}

describe("effort-driven generation receipts", () => {
  it.each([
    {
      effort: "easy",
      prompt: "Easy chest, biceps and abs",
      routine: [
        main(
          reps("Dumbbell Bench Press", 2, 4),
          reps("Bicep Curl", 2, 4),
          reps("Crunch", 2, 3)
        ),
      ],
      expectedSets: 6,
    },
    {
      effort: "moderate",
      prompt: "Moderate chest, biceps and abs",
      routine: [
        main(reps("Dumbbell Bench Press"), reps("Bicep Curl"), reps("Crunch")),
      ],
      expectedSets: 9,
    },
    {
      effort: "hard",
      prompt: "Hard chest, biceps and abs",
      routine: [
        main(reps("Barbell Bench Press", 4, 2, 8)),
        pair(reps("Push-Ups"), reps("Cable Fly")),
        pair(reps("Bicep Curl"), reps("Crunch")),
      ],
      expectedSets: 16,
    },
    {
      effort: "intense",
      prompt: "Hardcore chest, biceps and abs workout",
      routine: intenseChest,
      expectedSets: 38,
    },
  ])(
    "saves $effort chest, biceps and abs design within its budget",
    ({ effort, prompt, routine, expectedSets }) => {
      const fixture = workoutFixture(prompt, routine, { timeMinutes: 90 })
      // Execution order comes from the block station references, independent of array order.
      fixture.response.exercises.reverse()
      fixture.response.blocks.reverse()
      const result = fixture.save()
      if (result.status !== "saved" || !result.preview)
        throw new Error(JSON.stringify(result))
      expect(result.preview.constraints.effort).toBe(effort)
      expect(result.preview.snapshot.version).toBe(2)
      expect(result.preview.estimatedDurationSeconds).toBeGreaterThan(300)
      expect(result.preview.estimatedDurationSeconds).toBeLessThanOrEqual(5400)
      expect(
        result.preview.exercises.map(({ exercise }) => exercise.name)
      ).toEqual(routine.flatMap(({ lifts }) => lifts.map(({ name }) => name)))
      expect(
        result.preview.exercises.reduce(
          (count, { prescription }) => count + prescription.sets,
          0
        )
      ).toBe(expectedSets)
      expect(result.preview.blocks?.map(({ format }) => format)).toEqual(
        routine.map(({ format }) => format)
      )
      if (effort === "intense") {
        expect(result.preview.exercises).toHaveLength(12)
        expect(result.preview.exercises.at(-1)?.prescription).toMatchObject({
          target: { kind: "duration", minSeconds: 30, maxSeconds: 45 },
          loadKg: 0,
        })
      }
    }
  )

  it.each([
    {
      prompt: "Hard lower body workout",
      routine: hardLegs,
      effort: "hard",
      pairings: 1,
    },
    {
      prompt: "Hardcore legs",
      routine: intenseLegs,
      effort: "intense",
      pairings: 2,
    },
  ])(
    "keeps separate main lifts and direct lower-body work for $prompt",
    ({ prompt, routine, effort, pairings }) => {
      const result = workoutFixture(prompt, routine).save()
      if (result.status !== "saved" || !result.preview)
        throw new Error(JSON.stringify(result))
      const preview = result.preview
      expect(preview.constraints.effort).toBe(effort)
      expect(preview.blocks?.[0]).toMatchObject({
        purpose: "primary",
        format: "straight",
      })
      expect(
        preview.blocks?.filter(({ format }) => format === "superset")
      ).toHaveLength(pairings)
      expect(
        preview.exercises.slice(0, 2).map(({ exercise }) => exercise.movement)
      ).toEqual(["squat", "hinge"])
      expect(
        preview.exercises.map(({ exercise }) => exercise.primaryMuscles[0])
      ).toEqual(expect.arrayContaining(["quadriceps", "hamstrings", "glutes"]))
      expect(preview.estimatedDurationSeconds).toBeLessThanOrEqual(4500)
      if (effort === "intense") {
        expect(preview.blocks?.at(-1)?.purpose).toBe("finisher")
        expect(preview.exercises.at(-1)).toMatchObject({
          exercise: { name: "Wall Sit" },
          prescription: { target: { kind: "duration" } },
        })
      }
    }
  )

  it("fits a demanding 30-minute dumbbell-only leg session and counts both legs", () => {
    const fixture = workoutFixture(
      "Intense legs, dumbbells only, 30 minutes",
      [
        main(
          reps("Goblet Squat", 3, 2, 10),
          reps("Dumbbell Romanian Deadlift", 2, 2, 10)
        ),
        {
          purpose: "accessory",
          format: "straight",
          lifts: [reps("Dumbbell Walking Lunges", 2, 2, 8)],
        },
      ],
      { equipment: undefined, timeMinutes: undefined }
    )
    const { exercises, blocks } = fixture.response
    const withoutBothSides = generationWorkoutDuration(exercises, blocks, {
      ...fixture.context,
      library: fixture.context.library.map((entry) => ({
        ...entry,
        unilateral: false,
      })),
    })
    const result = fixture.save()
    if (result.status !== "saved" || !result.preview)
      throw new Error(JSON.stringify(result))
    expect(result.preview.constraints).toMatchObject({
      effort: "intense",
      equipment: ["dumbbell"],
      timeMinutes: 30,
    })
    expect(result.preview.estimatedDurationSeconds).toBe(
      withoutBothSides + 2 * 8 * 4
    )
    expect(result.preview.estimatedDurationSeconds).toBeLessThanOrEqual(1800)
    expect(result.preview.exercises.at(-1)?.prescription.coachNote).toContain(
      "Reps are per leg."
    )
    expect(result.preview.reasoning).toContain("30-minute budget")
  })

  it("covers pulling, shoulders and direct triceps work", () => {
    const result = workoutFixture("Intense back, shoulders and triceps", [
      main(reps("Barbell Row", 4, 2, 8, 120)),
      pair(reps("Wide-Grip Lat Pulldown"), reps("Cable Lateral Raise")),
      pair(reps("Reverse Pec Deck"), reps("Rope Pushdown")),
      finish(reps("Overhead Cable Extension")),
    ]).save()
    expect(result).toMatchObject({
      status: "saved",
      preview: { constraints: { effort: "intense" } },
    })
  })

  it("rejects a compound superset saved after isolation work", () => {
    const result = workoutFixture("Intense back, shoulders and triceps", [
      main(reps("Barbell Row", 4, 2, 8, 120), reps("Dumbbell Shoulder Press")),
      pair(
        reps("Tricep Pushdown"),
        reps("Dumbbell Overhead Triceps Extension")
      ),
      pair(reps("Pull-Ups"), reps("Chin-Ups")),
      finish(reps("Lateral Raise"), reps("Reverse Fly")),
    ]).save()
    if (result.status !== "failed") throw new Error(JSON.stringify(result))
    expect(result.reason).toContain("compounds before isolations across blocks")
  })

  it("checks flat receipts against the persisted rep range even with a conflicting target", () => {
    const fixture = workoutFixture(
      "Mixed workout",
      [main(reps("Push-Ups", 1, 2, 8))],
      { timeMinutes: 10 }
    )
    delete fixture.context.constraints.effort
    Reflect.deleteProperty(fixture.response, "blocks")
    fixture.response.exercises[0].repRange = "80-80"
    expect(
      generationWorkoutDuration(
        fixture.response.exercises,
        undefined,
        fixture.context
      )
    ).toBe(620)
    expect(fixture.save()).toMatchObject({ status: "failed", code: "DURATION" })
  })

  it("keeps the stored effort on regeneration until a new effort is requested", () => {
    const saved = workoutFixture("Hardcore legs", intenseLegs).save()
    if (saved.status !== "saved") throw new Error(JSON.stringify(saved))
    const fixture = workoutFixture(
      "Leg day with shorter rests",
      [main(reps("Goblet Squat"))],
      {
        regenerateFromId: saved.onDemandWorkoutId,
        tweak: "Use shorter rests",
      }
    )
    expect(fixture.context.constraints.effort).toBe("intense")
    const override = buildGenerationContext(database.db, {
      ...fixture.input,
      effort: "easy",
    })
    expect(override.constraints.effort).toBe("easy")
  })

  it("honors named and per-exercise counts and excludes requested equipment", () => {
    const fixture = workoutFixture(
      "Easy workout with four sets of Push-Ups. No cables.",
      [main(reps("Push-Ups", 4, 3))]
    )
    expect(fixture.context.constraints.equipment).not.toContain("cable machine")
    expect(
      fixture.context.library.flatMap(({ equipment }) => equipment)
    ).not.toContain("cable machine")
    expect(fixture.save()).toMatchObject({
      status: "saved",
      preview: { exercises: [{ prescription: { sets: 4 } }] },
    })
    const incorrect = workoutFixture("Easy workout, four sets per exercise", [
      main(reps("Push-Ups", 3, 3)),
    ])
    const result = incorrect.save()
    if (result.status !== "failed") throw new Error(JSON.stringify(result))
    expect(result.reason).toContain("exactly 4 sets of Push-Ups")
  })

  it.each([
    {
      prompt: "Intense, 25 minutes",
      routine: [
        main(
          reps("Dumbbell Bench Press", 3, 2, 8),
          reps("Barbell Row", 3, 2, 8)
        ),
      ],
      overrides: { timeMinutes: undefined },
      explanation: "25-minute budget",
    },
    {
      prompt: "Intense with low energy",
      routine: [
        main(reps("Dumbbell Bench Press", 2, 3), reps("Barbell Row", 2, 3)),
      ],
      overrides: { energy: undefined },
      explanation: "Low energy adjusted",
    },
    {
      prompt: "Intense without supersets",
      routine: [
        main(reps("Dumbbell Bench Press", 3, 1), reps("Barbell Row", 3, 2)),
      ],
      overrides: {},
      explanation: "Prioritize",
    },
    {
      prompt: "Bodyweight only",
      routine: [
        main(reps("Push-Ups"), reps("Bodyweight Squat"), hold("Plank")),
      ],
      overrides: { equipment: undefined },
      explanation: "Prioritize",
    },
  ])("handles $prompt", ({ prompt, routine, overrides, explanation }) => {
    const result = workoutFixture(prompt, routine, overrides).save()
    if (result.status !== "saved" || !result.preview)
      throw new Error(JSON.stringify(result))
    expect(result.preview.reasoning).toContain(explanation)
    expect(result.preview.estimatedDurationSeconds).toBeLessThanOrEqual(
      result.preview.constraints.timeMinutes * 60
    )
    if (prompt === "Bodyweight only")
      expect(result.preview.constraints.equipment).toEqual([])
  })

  it("rejects counting one squat as complete leg coverage", () => {
    const result = workoutFixture("Hard lower body workout", [
      main(reps("Back Squat")),
    ]).save()
    if (result.status !== "failed") throw new Error(JSON.stringify(result))
    expect(result.reason).toContain("separate hip-dominant movement")
  })

  it("keeps a no-supersets request straight unless circuits are explicitly requested", () => {
    const routine = [intenseChest[0], intenseChest[4]]
    const result = workoutFixture("Intense without supersets", routine).save()
    if (result.status !== "failed") throw new Error(JSON.stringify(result))
    expect(result.reason).toContain("straight sets")
    const requested = workoutFixture(
      "Intense without supersets, include a circuit",
      routine
    ).save()
    expect(requested.status).toBe("saved")
  })

  it("rejects pairing heavy squats and hinges", () => {
    const result = workoutFixture("Hard legs", [
      pair(reps("Back Squat"), reps("Romanian Deadlift")),
      finish(reps("Hip Thrust")),
    ]).save()
    if (result.status !== "failed") throw new Error(JSON.stringify(result))
    expect(result.reason).toContain("Separate the demanding compound lifts")
  })

  it("rejects duplicate block membership, mismatched rounds and a reps target for a hold", () => {
    const fixture = workoutFixture("Hardcore legs", intenseLegs)
    fixture.response.blocks[1].exerciseIds[0] =
      fixture.response.blocks[0].exerciseIds[0]
    fixture.response.blocks[2].rounds = 2
    fixture.response.exercises.at(-1)!.target = {
      kind: "reps",
      min: 8,
      max: 12,
    }
    const result = fixture.save()
    if (result.status !== "failed") throw new Error(JSON.stringify(result))
    expect(result.reason).toMatch(
      /exactly once.*duration target for Wall Sit.*rounds/
    )
  })

  it("preserves legacy timing when removing a movement from a flat workout", () => {
    const fixture = workoutFixture(
      "Mixed workout",
      [
        main(
          reps("One-Arm Dumbbell Row", 4, 2, 18, 30),
          reps("Push-Ups", 1, 2, 10, 30)
        ),
      ],
      { timeMinutes: 15 }
    )
    delete fixture.context.constraints.effort
    Reflect.deleteProperty(fixture.response, "blocks")
    for (const entry of fixture.response.exercises)
      Reflect.deleteProperty(entry, "target")
    const result = fixture.save()
    if (result.status !== "saved" || !result.preview)
      throw new Error(JSON.stringify(result))
    const { preview } = result
    expect(preview.estimatedDurationSeconds).toBe(808)
    const edited = editOnDemandWorkoutOperation(database.db, {
      onDemandWorkoutId: preview.id,
      expectedRevisionId: preview.revisionId,
      action: {
        kind: "remove",
        onDemandWorkoutExerciseId:
          preview.snapshot.exercises[1].onDemandWorkoutExerciseId,
      },
    })
    expect(edited.preview).toMatchObject({
      estimatedDurationSeconds: 678,
      snapshot: { version: 1 },
    })
  })

  it("replays a flat receipt captured before effort and blocks were introduced", () => {
    const fixture = workoutFixture("Mixed workout", [
      main(reps("Goblet Squat")),
    ])
    delete fixture.context.constraints.effort
    Reflect.deleteProperty(fixture.response, "blocks")
    Reflect.deleteProperty(fixture.response.exercises[0], "target")
    expect(fixture.save()).toMatchObject({
      status: "saved",
      preview: { snapshot: { version: 1 } },
    })
  })
})
