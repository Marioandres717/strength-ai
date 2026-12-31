import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { eq } from "drizzle-orm"
import { createWorkoutTestDb } from "../src/test/workoutDb"
import { seedSwapTimeBudgetWorkout } from "../src/test/swapTimeBudget.fixture"
import { swapWorkoutExerciseOperation } from "../src/functions/swapWorkoutExercise.server"
import { getWorkoutSwapOptions } from "./workoutSwaps"
import { prescriptionId } from "../src/types/session"
import { completeSessionOperation } from "../src/functions/completeSession.server"
import { getFeedbackDataOperation } from "../src/functions/getFeedbackData"
import { logSetOperation } from "../src/functions/logSet.server"
import type { LogSetInput } from "../src/functions/logSet.server"
import type {
  GenerateOnDemandWorkoutInput,
  ResolvedOnDemandWorkoutConstraints,
  StartWorkoutInput,
} from "../src/types/on-demand-workout"
import type { WorkoutBlock } from "../src/types/workout-blocks"
import {
  deleteOnDemandWorkoutOperation,
  editOnDemandWorkoutOperation,
  getOnDemandWorkoutOperation,
  getWorkoutRunOperation,
  listOnDemandWorkoutsOperation,
  startWorkoutOperation,
} from "./onDemandWorkouts.server"
import { estimateOnDemandWorkoutDuration } from "./onDemandWorkoutDuration"
import {
  onDemandWorkout,
  onDemandWorkoutExercise,
  onDemandWorkoutGenerationRequest,
  onDemandWorkoutRevision,
  setLog,
} from "./schema"
import { workoutHistory } from "./workoutHistory.server"

let context: ReturnType<typeof createWorkoutTestDb>
beforeEach(() => {
  context = createWorkoutTestDb()
})
afterEach(() => context.close())

function structuredWorkout() {
  const squat = context.insertExercise({
    name: "Goblet Squat",
    equipment: ["dumbbell"],
  })
  const pushUps = context.insertExercise({
    name: "Push-Ups",
    movement: "push",
    primaryMuscles: ["chest"],
    equipment: ["bodyweight"],
  })
  const reverseCrunch = context.insertExercise({
    name: "Reverse Crunch",
    movement: "isolation",
    primaryMuscles: ["abdominals"],
    equipment: ["bodyweight"],
  })
  const plank = context.insertExercise({
    name: "Plank",
    movement: "isolation",
    primaryMuscles: ["abdominals"],
    equipment: ["bodyweight"],
    measurement: "duration",
    onDemandOnly: true,
  })
  const sidePlank = context.insertExercise({
    ...plank,
    id: "side-plank",
    name: "Side Plank",
    unilateral: true,
  })
  context.insertExercise({
    ...plank,
    id: "wall-sit",
    name: "Wall Sit",
    primaryMuscles: ["quadriceps"],
  })
  const cableCrunch = context.insertExercise({
    name: "Cable Crunch",
    movement: "isolation",
    primaryMuscles: ["abdominals"],
    equipment: ["cable"],
  })
  const requestId = crypto.randomUUID()
  const id = crypto.randomUUID()
  const revisionId = crypto.randomUUID()
  const input: GenerateOnDemandWorkoutInput = {
    requestId,
    prompt: "Intense mixed workout",
  }
  const constraints: ResolvedOnDemandWorkoutConstraints = {
    effort: "intense",
    timeMinutes: 30,
    equipment: ["dumbbell", "cable"],
    focus: "mixed",
    energy: 4,
    soreness: null,
  }
  const blocks: WorkoutBlock[] = [
    {
      id: "primary",
      title: "Squat",
      orderIndex: 0,
      purpose: "primary",
      format: "straight",
      exerciseIds: [squat.id],
      rounds: 1,
      transitionSeconds: 0,
      recoverySeconds: 0,
    },
    {
      id: "core",
      title: "Core challenge",
      orderIndex: 1,
      purpose: "accessory",
      format: "circuit",
      exerciseIds: [pushUps.id, reverseCrunch.id, plank.id],
      rounds: 2,
      transitionSeconds: 15,
      recoverySeconds: 60,
    },
  ]
  const prescriptions = [squat, pushUps, reverseCrunch, plank].map(
    (entry, orderIndex) => ({
      id: crypto.randomUUID(),
      onDemandWorkoutRevisionId: revisionId,
      exerciseId: entry.id,
      orderIndex,
      sets: orderIndex === 0 ? 1 : 2,
      repRange: entry.measurement === "duration" ? "0-0" : "8-12",
      target:
        entry.measurement === "duration"
          ? { kind: "duration" as const, minSeconds: 40, maxSeconds: 60 }
          : { kind: "reps" as const, min: 8, max: 12 },
      loadBasis:
        orderIndex === 0
          ? ("conservative_estimate" as const)
          : ("bodyweight" as const),
      loadKg: orderIndex === 0 ? 5 : 0,
      rirTarget: orderIndex === 3 ? 0 : 2,
      restSeconds: 60,
      coachNote: "Keep it controlled.",
    })
  )
  const db = context.db
  db.insert(onDemandWorkoutGenerationRequest)
    .values({
      id: requestId,
      requestHash: requestId,
      input,
      context: {
        constraints,
        profile: { experience: "advanced", units: "kg", directives: "" },
        library: [],
        baselines: {},
        recentHistory: [],
        nextPlannedSession: null,
      },
      status: "saved",
      quotaDay: "2026-12-29",
      updatedAt: new Date(),
    })
    .run()
  db.insert(onDemandWorkout)
    .values({ id, generationRequestId: requestId })
    .run()
  db.insert(onDemandWorkoutRevision)
    .values({
      id: revisionId,
      onDemandWorkoutId: id,
      revisionNumber: 1,
      title: "Squat and core",
      prompt: input.prompt,
      constraints,
      blocks,
      focus: "mixed",
      estimatedDurationSeconds: estimateOnDemandWorkoutDuration(
        prescriptions,
        blocks
      ),
      reasoning: "Squat first and finish with two circuit rounds.",
      editKind: "generated",
    })
    .run()
  db.insert(onDemandWorkoutExercise).values(prescriptions).run()
  const preview = getOnDemandWorkoutOperation(db, id)
  return { preview, blocks, squat, plank, sidePlank, cableCrunch }
}

function startInput(
  preview: ReturnType<typeof structuredWorkout>["preview"]
): StartWorkoutInput {
  return {
    intent: "offline_replay",
    startedAt: new Date(Date.now() - 600_500).toISOString(),
    workoutLogId: crypto.randomUUID(),
    source: {
      kind: "on_demand_workout",
      onDemandWorkoutId: preview.id,
      onDemandWorkoutRevisionId: preview.revisionId,
    },
    onDemandWorkoutRunSnapshot: preview.snapshot,
  }
}

describe("structured on-demand persistence", () => {
  it("filters and rejects a swap that exceeds the saved time budget", () => {
    const { preview, squat, walkingLunges, frontSquat } =
      seedSwapTimeBudgetWorkout(context.db)
    const run = startWorkoutOperation(context.db, startInput(preview))
    const ref = run.exercises[0].prescription.ref
    const options = getWorkoutSwapOptions(run, ref).map(
      ({ exercise }) => exercise.id
    )
    expect(preview.estimatedDurationSeconds).toBe(582)
    expect(
      run.swapOptions?.[prescriptionId(ref)].map(({ exercise }) => exercise.id)
    ).toContain(walkingLunges.id)
    expect(options).not.toContain(walkingLunges.id)
    expect(options).toContain(frontSquat.id)
    const input = {
      workoutLogId: run.workoutLogId,
      prescriptionRef: ref,
      expectedExerciseId: squat.id,
    }
    expect(() =>
      swapWorkoutExerciseOperation(context.db, {
        ...input,
        replacementExerciseId: walkingLunges.id,
      })
    ).toThrow(/unavailable/)
    expect(
      getWorkoutRunOperation(context.db, run.workoutLogId).exercises[0].exercise
        .id
    ).toBe(squat.id)
    swapWorkoutExerciseOperation(context.db, {
      ...input,
      replacementExerciseId: frontSquat.id,
    })
    expect(
      getWorkoutRunOperation(context.db, run.workoutLogId).exercises[0].exercise
        .id
    ).toBe(frontSquat.id)
  })

  it("keeps the historical time calculation for legacy flat runs", () => {
    const { preview, squat, walkingLunges } = seedSwapTimeBudgetWorkout(
      context.db,
      "flat"
    )
    const run = startWorkoutOperation(context.db, startInput(preview))
    const ref = run.exercises[0].prescription.ref
    expect(
      getWorkoutSwapOptions(run, ref).map(({ exercise }) => exercise.id)
    ).toContain(walkingLunges.id)
    swapWorkoutExerciseOperation(context.db, {
      workoutLogId: run.workoutLogId,
      prescriptionRef: ref,
      expectedExerciseId: squat.id,
      replacementExerciseId: walkingLunges.id,
    })
    expect(
      getWorkoutRunOperation(context.db, run.workoutLogId).exercises[0].exercise
        .id
    ).toBe(walkingLunges.id)
  })

  it("checks the effective workout after an earlier swap", () => {
    const { preview, squat, frontSquat, walkingLunges, reverseLunge } =
      seedSwapTimeBudgetWorkout(context.db, "two-exercises")
    const run = startWorkoutOperation(context.db, startInput(preview))
    const [first, second] = run.exercises.map(
      ({ prescription }) => prescription.ref
    )
    const optionIds = (current: typeof run) =>
      getWorkoutSwapOptions(current, second).map(({ exercise }) => exercise.id)
    expect(optionIds(run)).toContain(reverseLunge.id)
    swapWorkoutExerciseOperation(context.db, {
      workoutLogId: run.workoutLogId,
      prescriptionRef: first,
      expectedExerciseId: squat.id,
      replacementExerciseId: walkingLunges.id,
    })
    expect(
      optionIds(getWorkoutRunOperation(context.db, run.workoutLogId))
    ).not.toContain(reverseLunge.id)
    expect(() =>
      swapWorkoutExerciseOperation(context.db, {
        workoutLogId: run.workoutLogId,
        prescriptionRef: second,
        expectedExerciseId: frontSquat.id,
        replacementExerciseId: reverseLunge.id,
      })
    ).toThrow(/unavailable/)
  })

  it("accepts cached v2 snapshots without sidedness and rejects conflicting flags", () => {
    const { preview } = structuredWorkout()
    const { snapshot } = preview
    if (snapshot.version !== 2) throw new Error("Expected a v2 fixture.")
    const start = startInput(preview)
    const legacy = {
      ...snapshot,
      exercises: snapshot.exercises.map(
        ({ unilateral: _unilateral, ...entry }) => entry
      ),
    }
    expect(() =>
      startWorkoutOperation(context.db, {
        ...start,
        onDemandWorkoutRunSnapshot: {
          ...snapshot,
          exercises: snapshot.exercises.map((entry) => ({
            ...entry,
            unilateral: true,
          })),
        },
      })
    ).toThrow(/prescription conflict/)
    expect(
      startWorkoutOperation(context.db, {
        ...start,
        onDemandWorkoutRunSnapshot: legacy,
      }).snapshot
    ).toEqual(legacy)
  })

  it("replays a cached start, rep sets, 47-second holds and completion exactly once", async () => {
    const { preview, blocks, plank, squat } = structuredWorkout()
    const { db } = context
    const start = startInput(preview)
    deleteOnDemandWorkoutOperation(db, preview.id)
    expect(() =>
      startWorkoutOperation(db, { ...start, intent: "start" })
    ).toThrow(/unavailable/)
    const run = startWorkoutOperation(db, start)
    expect(run).toMatchObject({
      blocks,
      effort: "intense",
      snapshot: preview.snapshot,
    })
    const loggedAt = new Date(Date.now() - 50_500)
    const offlineSets = run.exercises.flatMap(({ exercise, prescription }) => {
      const timed = exercise.id === plank.id
      return Array.from(
        { length: prescription.sets },
        (_, index): LogSetInput => ({
          workoutLogId: start.workoutLogId,
          prescriptionRef: prescription.ref,
          setNumber: index + 1,
          weightKg: exercise.id === squat.id ? 15 : 0,
          reps: timed ? 0 : 10,
          rirActual: timed ? 0 : 2,
          durationSeconds: timed ? 47 : undefined,
          loggedAt,
        })
      )
    })
    const completion = {
      workoutLogId: start.workoutLogId,
      completedAt: new Date(Date.now() - 1000),
    }
    const hold = offlineSets.find((entry) => entry.durationSeconds === 47)!
    const reps = offlineSets[0]
    expect(() =>
      logSetOperation(db, { ...hold, durationSeconds: undefined })
    ).toThrow(/actual seconds/)
    expect(() =>
      logSetOperation(db, { ...hold, durationSeconds: 47.5 })
    ).toThrow(/actual seconds/)
    expect(() => logSetOperation(db, { ...hold, weightKg: 5 })).toThrow(
      /actual seconds/
    )
    expect(() => logSetOperation(db, { ...reps, durationSeconds: 47 })).toThrow(
      /require repetitions/
    )
    expect(() => completeSessionOperation(db, completion)).toThrow(/incomplete/)

    const savedRepSets = offlineSets
      .filter((entry) => entry.durationSeconds === undefined)
      .map((entry) => logSetOperation(db, entry))
    expect(() => completeSessionOperation(db, completion)).toThrow(/incomplete/)
    const savedHoldSets = offlineSets
      .filter((entry) => entry.durationSeconds !== undefined)
      .map((entry) => logSetOperation(db, entry))
    const saved = [...savedRepSets, ...savedHoldSets]
    expect(completeSessionOperation(db, completion)).toMatchObject({
      alreadyCompleted: false,
      progressionChanges: [],
    })
    startWorkoutOperation(db, start)
    expect(offlineSets.map((entry) => logSetOperation(db, entry))).toEqual(
      saved.map((entry) => ({ ...entry, alreadyExisted: true }))
    )
    expect(completeSessionOperation(db, completion).alreadyCompleted).toBe(true)
    expect(() => logSetOperation(db, { ...hold, durationSeconds: 48 })).toThrow(
      /conflict/
    )
    expect(db.select().from(setLog).all()).toHaveLength(7)

    const resumed = getWorkoutRunOperation(db, start.workoutLogId)
    expect(
      resumed.persistedSets.flatMap((entry) => entry.durationSeconds ?? [])
    ).toEqual([47, 47])
    expect(workoutHistory(db).latest.get(plank.id)).toBeUndefined()
    expect(workoutHistory(db).latest.get(squat.id)?.sets[0].reps).toBe(10)
    expect(workoutHistory(db).recent[0].workingSets).toBe(7)
    const feedback = await getFeedbackDataOperation(db, completion)
    expect(feedback.telemetry).toMatchObject({
      setsLogged: 7,
      volumeKg: 150,
      averageRir: 2,
    })
    expect(feedback.onDemandSummary).toEqual({
      effort: "intense",
      blocks: blocks.map(({ id, title }) => ({ id, title, completed: true })),
      exerciseCount: 4,
      totalHoldSeconds: 94,
    })
  })

  it("rejects a forged snapshot and stale edits while retaining old block membership", () => {
    const { preview, blocks, plank, sidePlank, cableCrunch } =
      structuredWorkout()
    const { db } = context
    const snapshot = preview.snapshot
    if (snapshot.version !== 2) throw new Error("Expected a v2 fixture.")
    expect(listOnDemandWorkoutsOperation(db).items[0]).toMatchObject({
      blocks,
      effort: "intense",
    })
    const start = startInput(preview)
    expect(() =>
      startWorkoutOperation(db, {
        ...start,
        onDemandWorkoutRunSnapshot: { ...snapshot, effort: "easy" },
      })
    ).toThrow(/snapshot conflicts/)
    const first = snapshot.exercises.find(
      (entry) => entry.exerciseId === plank.id
    )!
    expect(() =>
      startWorkoutOperation(db, {
        ...start,
        onDemandWorkoutRunSnapshot: {
          ...snapshot,
          exercises: snapshot.exercises.map((entry) =>
            entry === first
              ? {
                  ...entry,
                  target: {
                    kind: "duration" as const,
                    minSeconds: 30,
                    maxSeconds: 50,
                  },
                }
              : entry
          ),
        },
      })
    ).toThrow(/prescription conflict/)
    expect(
      preview.alternatives[first.onDemandWorkoutExerciseId].map(
        (entry) => entry.name
      )
    ).toEqual(["Side Plank"])
    const action = {
      kind: "swap" as const,
      onDemandWorkoutExerciseId: first.onDemandWorkoutExerciseId,
      replacementExerciseId: sidePlank.id,
    }
    const request = {
      onDemandWorkoutId: preview.id,
      expectedRevisionId: preview.revisionId,
      action,
    }
    expect(() =>
      editOnDemandWorkoutOperation(db, {
        ...request,
        action: { ...action, replacementExerciseId: cableCrunch.id },
      })
    ).toThrow(/constraints/)
    const swapped = editOnDemandWorkoutOperation(db, request).preview
    expect(
      swapped.snapshot.exercises.find((e) => e.exerciseId === sidePlank.id)
        ?.unilateral
    ).toBe(true)
    expect(swapped.blocks?.[1]).toEqual({
      ...blocks[1],
      exerciseIds: [...blocks[1].exerciseIds.slice(0, 2), sidePlank.id],
    })
    expect(swapped.estimatedDurationSeconds).toBe(
      preview.estimatedDurationSeconds + 120
    )
    expect(editOnDemandWorkoutOperation(db, request).status).toBe("conflict")
    const originalRevision = db
      .select()
      .from(onDemandWorkoutRevision)
      .where(eq(onDemandWorkoutRevision.id, preview.revisionId))
      .get()
    expect(originalRevision?.blocks).toEqual(blocks)
    expect(startWorkoutOperation(db, start).snapshot).toEqual(preview.snapshot)
  })

  it("downgrades a circuit to a superset, switches to straight sets and removes empty blocks", () => {
    const { preview, blocks } = structuredWorkout()
    const remove = (workout: typeof preview, exerciseId: string) =>
      editOnDemandWorkoutOperation(context.db, {
        onDemandWorkoutId: workout.id,
        expectedRevisionId: workout.revisionId,
        action: {
          kind: "remove",
          onDemandWorkoutExerciseId: workout.snapshot.exercises.find(
            (entry) => entry.exerciseId === exerciseId
          )!.onDemandWorkoutExerciseId,
        },
      }).preview
    const superset = remove(preview, blocks[1].exerciseIds[2])
    expect(superset.blocks?.[1]).toMatchObject({
      id: "core",
      format: "superset",
      rounds: 2,
      transitionSeconds: 0,
      recoverySeconds: 60,
      exerciseIds: blocks[1].exerciseIds.slice(0, 2),
    })
    const straight = remove(superset, blocks[1].exerciseIds[1])
    expect(straight.blocks?.[1]).toMatchObject({
      id: "core",
      format: "straight",
      rounds: 1,
      exerciseIds: blocks[1].exerciseIds.slice(0, 1),
    })
    const final = remove(straight, blocks[0].exerciseIds[0])
    expect(final.blocks).toEqual([{ ...straight.blocks?.[1], orderIndex: 0 }])
    expect(final.estimatedDurationSeconds).toBeLessThan(
      preview.estimatedDurationSeconds
    )
    expect(() => remove(final, blocks[1].exerciseIds[0])).toThrow(
      /at least one/
    )
  })
})
