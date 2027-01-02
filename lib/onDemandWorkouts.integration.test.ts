import type * as AnthropicModule from "@anthropic-ai/sdk"
import type * as OpenAIModule from "openai"
import { getFeedbackDataOperation } from "../src/functions/getFeedbackData"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { eq } from "drizzle-orm"
import { createWorkoutTestDb } from "../src/test/workoutDb"
import {
  generateOnDemandWorkoutOperation,
  buildGenerationContext,
  getOnDemandWorkoutGenerationOperation,
  listOnDemandWorkoutGenerationsOperation,
  reconcileOnDemandWorkoutGenerations,
  retryOnDemandWorkoutSaveOperation,
} from "./onDemandWorkoutGeneration.server"
import {
  deleteOnDemandWorkoutOperation,
  editOnDemandWorkoutOperation,
  getWorkoutRunOperation,
  getOnDemandWorkoutOperation,
  listOnDemandWorkoutsOperation,
  startWorkoutOperation,
} from "./onDemandWorkouts.server"
import { completeSessionOperation } from "../src/functions/completeSession.server"
import { logSetOperation } from "../src/functions/logSet.server"
import { saveFeedbackOperation } from "../src/functions/saveFeedback"
import {
  onDemandWorkout,
  onDemandWorkoutGenerationRequest,
  onDemandWorkoutRevision,
  plannedExercise,
  program,
  sessionTemplate,
  setLog,
  workoutLog,
  userProfile,
} from "./schema"
import { workoutHistory } from "./workoutHistory.server"

const { parse } = vi.hoisted(() => ({ parse: vi.fn() }))
const { openaiParse } = vi.hoisted(() => ({ openaiParse: vi.fn() }))
vi.mock("openai", async (importOriginal) => {
  const actual = await importOriginal<typeof OpenAIModule>()
  return {
    ...actual,
    default: class {
      responses = { parse: openaiParse }
    },
  }
})
vi.mock("@anthropic-ai/sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof AnthropicModule>()
  return {
    ...actual,
    default: class {
      messages = { parse }
    },
  }
})
let context: ReturnType<typeof createWorkoutTestDb>, directory: string
beforeEach(() => {
  context = createWorkoutTestDb()
  directory = mkdtempSync(join(tmpdir(), "strength-generation-"))
  vi.stubEnv("AI_PROVIDER", "anthropic")
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key")
  parse.mockReset()
  openaiParse.mockReset()
})
afterEach(() => {
  context.close()
  rmSync(directory, { recursive: true, force: true })
  vi.unstubAllEnvs()
})
function input() {
  return {
    requestId: crypto.randomUUID(),
    prompt: "30 min barbell workout",
    timeMinutes: 30,
    equipment: ["barbell"],
    experience: "beginner" as const,
  }
}
function output(exerciseId: string) {
  return {
    status: "workout",
    title: "Independent strength",
    focus: "mixed",
    reasoning: "A conservative session for today.",
    resolvedConstraints: {
      timeMinutes: 30,
      equipment: ["barbell"],
      focus: "mixed",
      energy: null,
      soreness: null,
      effort: "moderate",
    },
    estimatedDurationSeconds: 1,
    blocks: [
      {
        id: "primary",
        orderIndex: 0,
        title: "Main work",
        purpose: "primary",
        format: "straight",
        exerciseIds: [exerciseId],
        rounds: 1,
        transitionSeconds: 60,
        recoverySeconds: 0,
      },
    ],
    exercises: [
      {
        exerciseId,
        sets: 1,
        repRange: "8-12",
        target: { kind: "reps", min: 8, max: 12 },
        loadKg: 500,
        rirTarget: 2,
        restSeconds: 60,
        coachNote: "Controlled repetitions.",
      },
    ],
  }
}
async function generate() {
  const ex = context.insertExercise({ name: "Back Squat" })
  parse.mockResolvedValue({ parsed_output: { result: output(ex.id) } })
  const request = input()
  const result = await generateOnDemandWorkoutOperation(
    context.db,
    request,
    directory
  )
  if (result.status !== "saved" || !result.preview)
    throw new Error(JSON.stringify(result))
  return { result, request, preview: result.preview, ex }
}

describe("generation with real SQLite and the Anthropic boundary", () => {
  it("uses the Smith squat cue and individual rest even if the model repeats straight sets", async () => {
    const equipment = ["smith machine"]
    const squat = context.insertExercise({
      name: "Smith Machine Squat",
      equipment,
      movement: "squat",
      primaryMuscles: ["quadriceps"],
    })
    const draft = output(squat.id)
    draft.resolvedConstraints.equipment = equipment
    draft.blocks[0].rounds = 2
    draft.blocks[0].recoverySeconds = 75
    draft.exercises[0].sets = 2
    draft.exercises[0].coachNote = "Lower the bar to the front of your thighs."
    parse.mockResolvedValue({ parsed_output: { result: draft } })
    const result = await generateOnDemandWorkoutOperation(
      context.db,
      { ...input(), prompt: "Smith Machine Squat", equipment },
      directory
    )
    if (result.status !== "saved" || !result.preview)
      throw new Error(JSON.stringify(result))
    expect(parse).toHaveBeenCalledTimes(1)
    expect(result.preview.blocks).toMatchObject([
      { rounds: 1, recoverySeconds: 0 },
    ])
    expect(result.preview.exercises[0].prescription).toMatchObject({
      sets: 2,
      restSeconds: 60,
    })
    expect(result.preview.exercises[0].prescription.coachNote).toContain(
      "across your upper back"
    )
    expect(result.preview.exercises[0].prescription.coachNote).not.toContain(
      "thighs"
    )
    expect(result.preview.estimatedDurationSeconds).toBe(456)
  })

  it("keeps band workouts and swaps load-free through logging and completion", async () => {
    const equipment = ["resistance band"]
    const band = context.insertExercise({
      name: "Band Squat",
      equipment,
      movement: "squat",
      primaryMuscles: ["quadriceps"],
    })
    context.insertExercise({
      name: "Band Good Morning",
      equipment,
      movement: "hinge",
      primaryMuscles: ["glutes"],
    })
    context.insertExercise({
      name: "Bodyweight Squat",
      equipment: ["bodyweight"],
      movement: "squat",
      primaryMuscles: ["quadriceps"],
    })
    const draft = output(band.id)
    draft.resolvedConstraints.equipment = equipment
    parse.mockResolvedValue({ parsed_output: { result: draft } })
    const result = await generateOnDemandWorkoutOperation(
      context.db,
      { ...input(), prompt: "Bands only", equipment },
      directory
    )
    if (result.status !== "saved" || !result.preview)
      throw new Error(JSON.stringify(result))
    const { preview } = result
    const { prescription } = preview.exercises[0]
    expect(prescription.loadKg).toBe(0)
    expect(prescription.coachNote).toContain("band tension")
    expect(Object.values(preview.alternatives).flat()).toEqual([])
    const workoutLogId = crypto.randomUUID()
    startWorkoutOperation(context.db, {
      workoutLogId,
      startedAt: new Date(Date.now() - 60000).toISOString(),
      intent: "start",
      source: {
        kind: "on_demand_workout",
        onDemandWorkoutId: preview.id,
        onDemandWorkoutRevisionId: preview.revisionId,
      },
      onDemandWorkoutRunSnapshot: preview.snapshot,
    })
    const set = {
      workoutLogId,
      prescriptionRef: prescription.ref,
      setNumber: 1,
      weightKg: 0,
      reps: 12,
      rirActual: 3,
      loggedAt: new Date(Date.now() - 30000),
    }
    expect(() => logSetOperation(context.db, { ...set, weightKg: 5 })).toThrow(
      /band exercises/
    )
    logSetOperation(context.db, set)
    expect(
      completeSessionOperation(context.db, { workoutLogId }).progressionChanges
    ).toEqual([])
    expect(
      workoutHistory(context.db).latest.get(band.id)?.sets[0]
    ).toMatchObject({ weightKg: 0, reps: 12, rirActual: 3 })
  })

  it.each([true, false])(
    "corrects a core mismatch once (success: %s) and replays without redispatch",
    async (success) => {
      const leg = context.insertExercise({
        name: "Back Squat",
        primaryMuscles: ["quadriceps"],
      })
      const core = context.insertExercise({
        name: "Reverse Crunch",
        movement: "isolation",
        primaryMuscles: ["abdominals"],
        equipment: ["barbell"],
      })
      const request = { ...input(), prompt: "abs workout" }
      const first = output(leg.id)
      const corrected = output(success ? core.id : leg.id)
      parse
        .mockResolvedValueOnce({ parsed_output: { result: first } })
        .mockResolvedValueOnce({
          parsed_output: {
            title: corrected.title,
            reasoning: corrected.reasoning,
            exercises: corrected.exercises,
            blocks: corrected.blocks,
          },
        })
      const result = await generateOnDemandWorkoutOperation(
        context.db,
        request,
        directory
      )
      expect(result.status).toBe(success ? "saved" : "failed")
      expect(parse).toHaveBeenCalledTimes(2)
      const second = JSON.stringify(parse.mock.calls[1])
      expect(second).toContain("Missing exercise directly targeting core")
      await generateOnDemandWorkoutOperation(context.db, request, directory)
      expect(parse).toHaveBeenCalledTimes(2)
    }
  )
  it("explains an incompatible sore focus before dispatch", async () => {
    context.insertExercise({
      name: "Back Squat",
      primaryMuscles: ["quadriceps"],
    })
    const result = await generateOnDemandWorkoutOperation(
      context.db,
      { ...input(), prompt: "legs", soreness: "legs sore" },
      directory
    )
    expect(result.status).toBe("failed")
    if (result.status === "failed")
      expect(result.reason).toContain("Cannot satisfy legs focus")
    expect(parse).not.toHaveBeenCalled()
  })
  it("does not reconsider an infeasible cloud response", async () => {
    context.insertExercise()
    parse.mockResolvedValue({
      parsed_output: {
        result: { status: "infeasible", reasoning: "No suitable exercise." },
      },
    })
    const request = input()
    expect(
      (await generateOnDemandWorkoutOperation(context.db, request, directory))
        .status
    ).toBe("failed")
    await generateOnDemandWorkoutOperation(context.db, request, directory)
    expect(parse).toHaveBeenCalledTimes(1)
  })
  it("routes to OpenAI with its configured model and one 90-second attempt", async () => {
    vi.stubEnv("AI_PROVIDER", "openai")
    vi.stubEnv("OPENAI_API_KEY", "test-key")
    vi.stubEnv("OPENAI_MODEL", "configured-openai-model")
    vi.stubEnv("ANTHROPIC_API_KEY", "")
    const ex = context.insertExercise({ name: "Back Squat" })
    openaiParse.mockResolvedValue({ output_parsed: { result: output(ex.id) } })
    const request = input()
    await expect(
      generateOnDemandWorkoutOperation(context.db, request, directory)
    ).resolves.toMatchObject({ status: "saved" })
    await expect(
      generateOnDemandWorkoutOperation(context.db, request, directory)
    ).resolves.toMatchObject({ status: "saved" })
    expect(openaiParse).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        model: "configured-openai-model",
        max_output_tokens: 4096,
      }),
      { maxRetries: 0, timeout: 90000 }
    )
    expect(parse).not.toHaveBeenCalled()
  })
  it("rejects missing selected-provider credentials before reserving an attempt", async () => {
    vi.stubEnv("AI_PROVIDER", "openai")
    vi.stubEnv("OPENAI_API_KEY", "")
    await expect(
      generateOnDemandWorkoutOperation(context.db, input(), directory)
    ).resolves.toMatchObject({ status: "failed", code: "MISSING_KEY" })
    expect(
      context.db.select().from(onDemandWorkoutGenerationRequest).all()
    ).toHaveLength(0)
    expect(parse).not.toHaveBeenCalled()
    expect(openaiParse).not.toHaveBeenCalled()
  })
  it("uses explicit experience and units and keeps preview units after profile changes", async () => {
    context.db
      .insert(userProfile)
      .values({
        id: "profile",
        goal: "both",
        experience: "advanced",
        equipment: ["barbell"],
        sessionsPerWeek: 3,
        sessionLengthMin: 60,
        units: "kg",
      })
      .run()
    const ex = context.insertExercise({ name: "Back Squat" })
    const request = {
      ...input(),
      experience: "beginner" as const,
      units: "lbs" as const,
    }
    expect(buildGenerationContext(context.db, request).profile).toMatchObject({
      experience: "beginner",
      units: "lbs",
    })
    parse.mockResolvedValue({ parsed_output: { result: output(ex.id) } })
    const result = await generateOnDemandWorkoutOperation(
      context.db,
      request,
      directory
    )
    expect(result.status).toBe("saved")
    if (result.status !== "saved") throw new Error("Generation failed")
    expect(result.preview?.units).toBe("lbs")
    context.db.update(userProfile).set({ units: "kg" }).run()
    expect(
      getOnDemandWorkoutOperation(context.db, result.onDemandWorkoutId).snapshot
        .units
    ).toBe("lbs")
  })
  it("makes one configured Anthropic attempt, saves immediately, clamps loads and replays by request ID", async () => {
    vi.stubEnv("AI_PROVIDER", "anthropic")
    vi.stubEnv("ANTHROPIC_MODEL", "other-model")
    const { request, result, preview } = await generate()
    expect(parse).toHaveBeenCalledTimes(1)
    const [parameters, options] = parse.mock.calls[0] as [
      Record<string, unknown>,
      unknown,
    ]
    expect(parameters.model).toBe("other-model")
    expect(parameters.max_tokens).toBe(4096)
    expect(JSON.stringify(parameters.output_config)).toContain(
      '"type":"json_schema"'
    )
    expect(JSON.stringify(parameters.output_config)).not.toContain(
      "estimatedDurationSeconds"
    )
    expect(options).toEqual({ maxRetries: 0, timeout: 90000 })
    expect(preview.exercises[0].prescription.loadKg).toBe(20)
    expect(preview.estimatedDurationSeconds).toBe(348)
    expect(context.db.select().from(program).all()).toEqual([])
    expect(context.db.select().from(sessionTemplate).all()).toEqual([])
    expect(
      await generateOnDemandWorkoutOperation(context.db, request, directory)
    ).toMatchObject({
      status: "saved",
      onDemandWorkoutId: result.onDemandWorkoutId,
    })
    expect(
      await generateOnDemandWorkoutOperation(
        context.db,
        { ...request, prompt: "different" },
        directory
      )
    ).toMatchObject({ status: "failed", code: "CONFLICT" })
    expect(
      retryOnDemandWorkoutSaveOperation(
        context.db,
        request.requestId,
        directory
      ).status
    ).toBe("saved")
    expect(listOnDemandWorkoutGenerationsOperation(context.db)).toHaveLength(1)
    expect(
      listOnDemandWorkoutsOperation(context.db).items[0].timesCompleted
    ).toBe(0)
    expect(parse).toHaveBeenCalledTimes(1)
  })
  it("saves a single bodyweight set with no equipment and derives its duration", async () => {
    const pushUps = context.insertExercise({
      name: "Push-Ups",
      movement: "push",
      equipment: ["bodyweight"],
      primaryMuscles: ["chest"],
    })
    const planned = context.insertPlannedExercise({ exerciseId: pushUps.id })
    const prior = context.insertWorkoutLog({
      sessionTemplateId: planned.sessionTemplateId,
      completedAt: new Date(),
      userId: null,
    })
    context.insertSetLog({
      workoutLogId: prior.id,
      plannedExerciseId: planned.id,
      weightKg: 10,
      reps: 8,
    })
    const request = {
      requestId: crypto.randomUUID(),
      prompt: "One easy set of push-ups in 10 minutes, no equipment.",
      experience: "beginner" as const,
    }
    const { estimatedDurationSeconds: _duration, ...draft } = output(pushUps.id)
    parse.mockResolvedValue({
      parsed_output: {
        result: {
          ...draft,
          resolvedConstraints: {
            ...draft.resolvedConstraints,
            timeMinutes: 10,
            equipment: [],
            effort: "easy",
          },
          exercises: [
            {
              ...draft.exercises[0],
              repRange: "8-8",
              target: { kind: "reps", min: 8, max: 8 },
              loadKg: 0,
              rirTarget: 3,
            },
          ],
        },
      },
    })

    const generationContext = buildGenerationContext(context.db, request)
    expect(generationContext.library[0]?.equipment).toEqual([])
    expect(generationContext.baselines[pushUps.id]?.loadKg).toBe(0)
    const result = await generateOnDemandWorkoutOperation(
      context.db,
      request,
      directory
    )
    expect(result).toMatchObject({
      status: "saved",
      preview: {
        estimatedDurationSeconds: 332,
        exercises: [{ prescription: { sets: 1, loadKg: 0 } }],
      },
    })
    expect(parse).toHaveBeenCalledTimes(1)
  })
  it("rejects unknown IDs and a workout that remains over budget after one correction", async () => {
    const ex = context.insertExercise()
    const invalid = output(ex.id)
    invalid.exercises[0].exerciseId = "invented"
    parse
      .mockResolvedValueOnce({ parsed_output: { result: invalid } })
      .mockResolvedValueOnce({ parsed_output: invalid })
    expect(
      (await generateOnDemandWorkoutOperation(context.db, input(), directory))
        .status
    ).toBe("failed")
    const long = output(ex.id)
    long.exercises[0] = {
      ...long.exercises[0],
      sets: 10,
      repRange: "90-100",
      target: { kind: "reps", min: 90, max: 100 },
      restSeconds: 600,
    }
    parse.mockResolvedValueOnce({ parsed_output: { result: long } })
    parse.mockResolvedValueOnce({
      parsed_output: {
        title: long.title,
        reasoning: long.reasoning,
        exercises: long.exercises,
        blocks: long.blocks,
      },
    })
    expect(
      await generateOnDemandWorkoutOperation(context.db, input(), directory)
    ).toMatchObject({
      status: "failed",
      code: "DURATION",
      attemptConsumed: true,
    })
    expect(context.db.select().from(onDemandWorkout).all()).toEqual([])
    expect(parse).toHaveBeenCalledTimes(4)
  })
  it("honors explicit Bodyweight controls when the prompt says dumbbells only", async () => {
    const pushUps = context.insertExercise({
      name: "Push-Ups",
      movement: "push",
      equipment: ["bodyweight"],
    })
    const request = {
      ...input(),
      prompt: "Dumbbells only.",
      equipment: ["bodyweight"],
    }
    const generationContext = buildGenerationContext(context.db, request)
    expect(generationContext.constraints.equipment).toEqual(["bodyweight"])
    expect(generationContext.requiredEquipment).toBeUndefined()
    expect(generationContext.library.map((entry) => entry.id)).toEqual([
      pushUps.id,
    ])
    const draft = output(pushUps.id)
    draft.resolvedConstraints.equipment = ["bodyweight"]
    draft.exercises[0].loadKg = 0
    parse.mockResolvedValue({ parsed_output: { result: draft } })
    expect(
      await generateOnDemandWorkoutOperation(context.db, request, directory)
    ).toMatchObject({
      status: "saved",
      preview: { exercises: [{ exercise: { id: pushUps.id } }] },
    })
    expect(parse).toHaveBeenCalledTimes(1)
  })
  it("recovers a database save failure from the durable receipt without another provider call", async () => {
    const ex = context.insertExercise()
    parse.mockResolvedValue({ parsed_output: { result: output(ex.id) } })
    context.sqlite.exec(
      "CREATE TRIGGER simulate_disk_failure BEFORE INSERT ON on_demand_workout BEGIN SELECT RAISE(FAIL, 'database locked'); END"
    )
    const request = input()
    expect(
      await generateOnDemandWorkoutOperation(context.db, request, directory)
    ).toMatchObject({ status: "save_pending" })
    context.sqlite.exec("DROP TRIGGER simulate_disk_failure")
    expect(
      retryOnDemandWorkoutSaveOperation(
        context.db,
        request.requestId,
        directory
      ).status
    ).toBe("saved")
    expect(context.db.select().from(onDemandWorkout).all()).toHaveLength(1)
    reconcileOnDemandWorkoutGenerations(context.db, directory)
    expect(
      getOnDemandWorkoutGenerationOperation(context.db, request.requestId)
        .status
    ).toBe("saved")
    expect(parse).toHaveBeenCalledTimes(1)
  })
  it.each([true, false])(
    "revalidates recovered receipts according to policy version (versioned: %s)",
    async (versioned) => {
      const ex = context.insertExercise()
      parse.mockResolvedValue({ parsed_output: { result: output(ex.id) } })
      context.sqlite.exec(
        "CREATE TRIGGER simulate_disk_failure BEFORE INSERT ON on_demand_workout BEGIN SELECT RAISE(FAIL, 'database locked'); END"
      )
      const request = input()
      expect(
        (await generateOnDemandWorkoutOperation(context.db, request, directory))
          .status
      ).toBe("save_pending")
      context.sqlite.exec("DROP TRIGGER simulate_disk_failure")
      const row = context.db
        .select()
        .from(onDemandWorkoutGenerationRequest)
        .get()!
      const captured = { ...row.context }
      if (!versioned) delete captured.selectionPolicyVersion
      context.db
        .update(onDemandWorkoutGenerationRequest)
        .set({ input: { ...row.input, prompt: "core" }, context: captured })
        .where(eq(onDemandWorkoutGenerationRequest.id, row.id))
        .run()
      expect(
        retryOnDemandWorkoutSaveOperation(
          context.db,
          request.requestId,
          directory
        ).status
      ).toBe(versioned ? "failed" : "saved")
      expect(parse).toHaveBeenCalledTimes(1)
    }
  )
  it.each([1, 2] as const)(
    "replays a hip thrust receipt using its captured v%s policy",
    async (version) => {
      const hipThrust = context.insertExercise({
        name: "Hip Thrust",
        movement: "hinge",
        primaryMuscles: ["glutes"],
        equipment: ["barbell", "bench"],
      })
      const request = { ...input(), equipment: ["barbell", "bench"] }
      const draft = output(hipThrust.id)
      draft.resolvedConstraints.equipment = request.equipment
      parse.mockResolvedValue({ parsed_output: { result: draft } })
      context.sqlite.exec(
        "CREATE TRIGGER simulate_disk_failure BEFORE INSERT ON on_demand_workout BEGIN SELECT RAISE(FAIL, 'database locked'); END"
      )
      expect(
        await generateOnDemandWorkoutOperation(context.db, request, directory)
      ).toMatchObject({ status: "save_pending" })
      context.sqlite.exec("DROP TRIGGER simulate_disk_failure")
      const row = context.db
        .select()
        .from(onDemandWorkoutGenerationRequest)
        .get()!
      expect(row.context.selectionPolicyVersion).toBe(2)
      context.db
        .update(onDemandWorkoutGenerationRequest)
        .set({
          input: { ...row.input, prompt: "Include a hip hinge" },
          context: { ...row.context, selectionPolicyVersion: version },
        })
        .where(eq(onDemandWorkoutGenerationRequest.id, row.id))
        .run()
      const result = retryOnDemandWorkoutSaveOperation(
        context.db,
        request.requestId,
        directory
      )
      if (version === 1) expect(result).toMatchObject({ status: "saved" })
      else
        expect(result).toMatchObject({
          status: "failed",
          reason: "Missing requested movement: hip hinge.",
          attemptConsumed: true,
        })
      expect(parse).toHaveBeenCalledTimes(1)
    }
  )
  it("enforces dispatched quota across failed requests and preserves unknown outcomes on restart", async () => {
    context.insertExercise()
    parse.mockRejectedValue(new Error("timeout"))
    for (let i = 0; i < 5; i++)
      expect(
        (await generateOnDemandWorkoutOperation(context.db, input(), directory))
          .status
      ).toBe("failed")
    expect(
      await generateOnDemandWorkoutOperation(context.db, input(), directory)
    ).toMatchObject({ status: "failed", code: "DAILY_CAP" })
    expect(parse).toHaveBeenCalledTimes(5)
    const row = context.db
      .select()
      .from(onDemandWorkoutGenerationRequest)
      .get()!
    context.db
      .update(onDemandWorkoutGenerationRequest)
      .set({ status: "calling" })
      .where(eq(onDemandWorkoutGenerationRequest.id, row.id))
      .run()
    reconcileOnDemandWorkoutGenerations(context.db, directory)
    expect(
      getOnDemandWorkoutGenerationOperation(context.db, row.id).status
    ).toBe("unknown")
  })
  it("bypasses the daily cap when explicitly disabled while recording attempts", async () => {
    vi.stubEnv("ON_DEMAND_WORKOUT_DISABLE_DAILY_CAP", "true")
    vi.resetModules()
    const { generateOnDemandWorkoutOperation: generateUncapped } =
      await import("./onDemandWorkoutGeneration.server")
    context.insertExercise()
    parse.mockRejectedValue(new Error("timeout"))
    const request = input()
    for (let i = 0; i < 6; i++) {
      expect(
        await generateUncapped(
          context.db,
          i === 0 ? request : input(),
          directory
        )
      ).toMatchObject({ status: "failed", code: "PROVIDER" })
    }
    await generateUncapped(context.db, request, directory)
    expect(parse).toHaveBeenCalledTimes(6)
    expect(
      context.db.select().from(onDemandWorkoutGenerationRequest).all()
    ).toHaveLength(6)
  })
})

describe("immutable runs and program isolation", () => {
  it("pins snapshots, retries committed sets after completion, preserves deleted history and never changes a program", async () => {
    const { preview, ex } = await generate()
    const prog = context.insertProgram({ userId: null })
    const template = context.insertSessionTemplate({
      programId: prog.id,
      weekNumber: 4,
      userId: null,
    })
    context.insertPlannedExercise({
      sessionTemplateId: template.id,
      exerciseId: ex.id,
      userId: null,
    })
    const before = {
      programs: context.db.select().from(program).all(),
      templates: context.db.select().from(sessionTemplate).all(),
      exercises: context.db.select().from(plannedExercise).all(),
    }
    const startedAt = new Date(Date.now() - 60_000).toISOString(),
      id = crypto.randomUUID()
    const data = {
      workoutLogId: id,
      startedAt,
      intent: "start" as const,
      source: {
        kind: "on_demand_workout" as const,
        onDemandWorkoutId: preview.id,
        onDemandWorkoutRevisionId: preview.revisionId,
      },
      onDemandWorkoutRunSnapshot: preview.snapshot,
    }
    expect(startWorkoutOperation(context.db, data).workoutLogId).toBe(id)
    expect(startWorkoutOperation(context.db, data).workoutLogId).toBe(id)
    expect(() =>
      completeSessionOperation(context.db, { workoutLogId: id })
    ).toThrow(/incomplete/)
    const set = {
      workoutLogId: id,
      prescriptionRef: preview.exercises[0].prescription.ref,
      setNumber: 1,
      weightKg: 100,
      reps: 12,
      rirActual: 5,
      loggedAt: new Date(Date.now() - 30_000),
    }
    const saved = logSetOperation(context.db, set)
    const completedAt = new Date(Date.now() - 20_000)
    expect(
      completeSessionOperation(context.db, { workoutLogId: id, completedAt })
        .progressionChanges
    ).toEqual([])
    expect(logSetOperation(context.db, set)).toEqual({
      setLogId: saved.setLogId,
      alreadyExisted: true,
    })
    expect(() => logSetOperation(context.db, { ...set, reps: 13 })).toThrow(
      /conflict/
    )
    await saveFeedbackOperation(context.db, {
      workoutLogId: id,
      fatigueRating: 5,
      notes: "Very tired",
    })
    expect({
      programs: context.db.select().from(program).all(),
      templates: context.db.select().from(sessionTemplate).all(),
      exercises: context.db.select().from(plannedExercise).all(),
    }).toEqual(before)
    expect(workoutHistory(context.db).latest.get(ex.id)?.sets[0].weightKg).toBe(
      100
    )
    expect(workoutHistory(context.db).recent[0].fatigue).toBe(5)
    const feedback = await getFeedbackDataOperation(context.db, {
      workoutLogId: id,
    })
    expect(feedback.progressionChanges).toEqual([])
    expect(feedback.telemetry).toEqual({
      volumeKg: 1200,
      setsLogged: 1,
      elapsedSeconds:
        Math.floor(completedAt.getTime() / 1000) -
        Math.floor(Date.parse(startedAt) / 1000),
      averageRir: 5,
    })
    deleteOnDemandWorkoutOperation(context.db, preview.id)
    expect(listOnDemandWorkoutsOperation(context.db).items).toHaveLength(0)
    expect(getWorkoutRunOperation(context.db, id).snapshot).toEqual(
      preview.snapshot
    )
    expect(() =>
      startWorkoutOperation(context.db, {
        ...data,
        workoutLogId: crypto.randomUUID(),
      })
    ).toThrow(/unavailable/)
    const offline = startWorkoutOperation(context.db, {
      ...data,
      workoutLogId: crypto.randomUUID(),
      intent: "offline_replay",
    })
    expect(offline.source.kind).toBe("on_demand_workout")
    expect(context.db.select().from(setLog).all()).toHaveLength(1)
    expect(
      context.db.select().from(workoutLog).all()[0].completedAt?.getTime()
    ).toBe(Math.floor(completedAt.getTime() / 1000) * 1000)
  })
  it("creates fresh revisions for swaps, rejects stale edits and retains the original run prescription", async () => {
    const { preview } = await generate()
    const replacement = context.insertExercise({
      name: "Front Squat",
      movement: "squat",
      primaryMuscles: ["quads"],
    })
    const fresh = (
      await import("./onDemandWorkouts.server")
    ).getOnDemandWorkoutOperation(context.db, preview.id)
    const action = {
      kind: "swap" as const,
      onDemandWorkoutExerciseId:
        preview.snapshot.exercises[0].onDemandWorkoutExerciseId,
      replacementExerciseId: replacement.id,
    }
    const result = editOnDemandWorkoutOperation(context.db, {
      onDemandWorkoutId: preview.id,
      expectedRevisionId: preview.revisionId,
      action,
    })
    // Alternatives stay constrained to relevant movement/muscles.
    expect(
      fresh.alternatives[
        preview.snapshot.exercises[0].onDemandWorkoutExerciseId
      ]
    ).toBeDefined()
    expect(result.preview.revisionNumber).toBe(2)
    expect(
      context.db.select().from(onDemandWorkoutRevision).all()
    ).toHaveLength(2)
    expect(
      editOnDemandWorkoutOperation(context.db, {
        onDemandWorkoutId: preview.id,
        expectedRevisionId: preview.revisionId,
        action,
      }).status
    ).toBe("conflict")
  })
})
