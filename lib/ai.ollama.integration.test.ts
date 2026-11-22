// @vitest-environment node
import { createServer } from "node:http"
import type { Server } from "node:http"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createWorkoutTestDb } from "../src/test/workoutDb"
import {
  generateOnDemandWorkoutOperation,
  buildGenerationContext,
  reconsiderationContext,
  retryOnDemandWorkoutSaveOperation,
} from "./onDemandWorkoutGeneration.server"
import { onDemandWorkout, onDemandWorkoutGenerationRequest } from "./schema"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  adaptWeek,
  generatePlan,
  ollamaConfiguration,
  resolveAIProvider,
  validateAIConfiguration,
} from "./ai"

let server: Server
let requests: unknown[]
let status: number
let body: string
let stall: boolean
let responses: { body?: string; status?: number; stall?: boolean }[]
const input = { weekNumber: 1, sessions: [], logs: [], exerciseLibrary: [] }

beforeEach(async () => {
  requests = []
  status = 200
  body = JSON.stringify({
    done: true,
    message: {
      content: JSON.stringify({ changes: [], reasoning: "Maintain targets." }),
    },
  })
  stall = false
  responses = []
  vi.stubEnv("AI_PROVIDER", "ollama")
  vi.stubEnv("ANTHROPIC_API_KEY", "")
  vi.stubEnv("OPENAI_API_KEY", "")
  vi.stubEnv("OLLAMA_MODEL", "qwen3:14b")
  vi.stubEnv("OLLAMA_TIMEOUT_MS", "1000")
  vi.stubEnv("OLLAMA_NUM_CTX", "32768")
  server = createServer((req, res) => {
    void (async () => {
      let received = ""
      for await (const chunk of req) received += String(chunk)
      requests.push(JSON.parse(received))
      const next = responses.shift()
      if (next?.stall ?? stall) return
      res.writeHead(next?.status ?? status, {
        "Content-Type": "application/json",
      })
      res.end(next?.body ?? body)
    })().catch(() => {
      res.writeHead(500)
      res.end()
    })
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const address = server.address()
  if (!address || typeof address === "string")
    throw new Error("Missing fixture port")
  vi.stubEnv("OLLAMA_BASE_URL", `http://127.0.0.1:${address.port}`)
})
afterEach(async () => {
  server.closeAllConnections()
  await new Promise<void>((resolve) => server.close(() => resolve()))
  vi.unstubAllEnvs()
})

describe("Ollama HTTP integration", () => {
  it.each([
    ["Upper", "Press", "Row"],
    ["Lower", "Leg Extension", "Leg Curl"],
    ["Chest and Back", "Press", "Row"],
  ])("repairs missing targets in %s sessions", async (label, first, second) => {
    const library = [
      {
        id: "press",
        name: "Press",
        movement: "push" as const,
        primaryMuscles: ["chest"],
        equipment: [],
      },
      {
        id: "row",
        name: "Row",
        movement: "pull" as const,
        primaryMuscles: ["back"],
        equipment: [],
      },
      {
        id: "extension",
        name: "Leg Extension",
        movement: "isolation" as const,
        primaryMuscles: ["quadriceps"],
        equipment: [],
      },
      {
        id: "curl",
        name: "Leg Curl",
        movement: "hinge" as const,
        primaryMuscles: ["hamstrings"],
        equipment: [],
      },
    ]
    const prescription = (exerciseName: string) => ({
      exerciseName,
      orderIndex: 0,
      sets: 3,
      repRange: "6-8",
      loadKg: 0,
      rirTarget: 2,
      restSeconds: 90,
      coachNote: "Move smoothly.",
    })
    const plan = (names: string[]) => ({
      program: {
        name: "Training",
        weeksTotal: 4,
        sessionsPerWeek: 1,
        aiRationale: "Build strength.",
      },
      weeks: Array.from({ length: 4 }, (_, index) => ({
        weekNumber: index + 1,
        sessions: [
          {
            dayLabel: label,
            focus: "mixed",
            exercises: names.map(prescription),
          },
        ],
      })),
    })
    const response = (value: unknown) => ({
      body: JSON.stringify({
        done: true,
        message: { content: JSON.stringify(value) },
      }),
    })
    responses = [response(plan([first])), response(plan([first, second]))]
    const result = await generatePlan({
      goal: "strength",
      experience: "beginner",
      equipment: [],
      sessionsPerWeek: 1,
      sessionLengthMin: 45,
      exerciseLibrary: library,
    })
    expect(result.weeks[0].sessions[0].exercises).toHaveLength(2)
    expect(requests).toHaveLength(2)
  })
  it.each(["corrected", "still incomplete", "relabeled"])(
    "reconsiders incomplete full-body sessions: %s",
    async (outcome) => {
      const library = [
        {
          id: "squat",
          name: "Back Squat",
          movement: "squat" as const,
          primaryMuscles: ["quadriceps", "glutes"],
          equipment: [],
        },
        {
          id: "push",
          name: "Push-Ups",
          movement: "push" as const,
          primaryMuscles: ["chest"],
          equipment: [],
        },
        {
          id: "pull",
          name: "Row",
          movement: "pull" as const,
          primaryMuscles: ["lats"],
          equipment: [],
        },
      ]
      const prescription = (exerciseName: string) => ({
        exerciseName,
        orderIndex: 0,
        sets: 3,
        repRange: "6-8",
        loadKg: 0,
        rirTarget: 2,
        restSeconds: 90,
        coachNote: "Move smoothly.",
      })
      const plan = (names: string[], dayLabel = "Full Body") => ({
        program: {
          name: "Training",
          weeksTotal: 4,
          sessionsPerWeek: 1,
          aiRationale: "Build strength.",
        },
        weeks: Array.from({ length: 4 }, (_, index) => ({
          weekNumber: index + 1,
          sessions: [
            { dayLabel, focus: "mixed", exercises: names.map(prescription) },
          ],
        })),
      })
      const response = (value: unknown) => ({
        body: JSON.stringify({
          done: true,
          message: { content: JSON.stringify(value) },
        }),
      })
      responses = [
        response(plan(["Push-Ups", "Row"])),
        response(
          outcome === "corrected"
            ? plan(["Back Squat", "Push-Ups", "Row"])
            : plan(
                ["Push-Ups", "Row"],
                outcome === "relabeled" ? "Upper" : "Full Body"
              )
        ),
      ]
      const result = generatePlan({
        goal: "strength",
        experience: "beginner",
        equipment: [],
        sessionsPerWeek: 1,
        sessionLengthMin: 45,
        exerciseLibrary: library,
      })
      if (outcome === "corrected")
        expect(
          (await result).weeks[0].sessions[0].exercises[0].exerciseName
        ).toBe("Back Squat")
      else
        await expect(result).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
      expect(requests).toHaveLength(2)
      expect(JSON.stringify(requests[1])).toContain("quadriceps")
    }
  )
  it.each([
    "valid",
    "missing session",
    "empty session",
    "wrong count",
    "duplicate week",
  ])("checks plan completeness before returning: %s", async (scenario) => {
    const exercise = {
      exerciseName: "Back Squat",
      orderIndex: 0,
      sets: 3,
      repRange: "6-8",
      loadKg: 20,
      rirTarget: 2,
      restSeconds: 120,
      coachNote: "Brace.",
    }
    const plan = {
      program: {
        name: "Training",
        weeksTotal: 4,
        sessionsPerWeek: 3,
        aiRationale: "Build strength.",
      },
      weeks: Array.from({ length: 4 }, (_, index) => ({
        weekNumber: index + 1,
        sessions: Array.from({ length: 3 }, () => ({
          dayLabel: "A",
          focus: "strength",
          exercises: [exercise],
        })),
      })),
    }
    if (scenario === "missing session") plan.weeks[0].sessions.pop()
    if (scenario === "empty session") plan.weeks[0].sessions[0].exercises = []
    if (scenario === "wrong count") plan.program.sessionsPerWeek = 2
    if (scenario === "duplicate week") plan.weeks[0].weekNumber = 2
    body = JSON.stringify({
      done: true,
      message: { content: JSON.stringify(plan) },
    })
    const result = generatePlan({
      goal: "strength",
      experience: "beginner",
      equipment: ["barbell"],
      sessionsPerWeek: 3,
      sessionLengthMin: 45,
      exerciseLibrary: [
        {
          id: "squat",
          name: "Back Squat",
          movement: "squat",
          primaryMuscles: ["quadriceps"],
          equipment: ["barbell"],
        },
      ],
    })
    if (scenario === "valid") await expect(result).resolves.toMatchObject(plan)
    else
      await expect(result).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
  })
  it.each([
    "workout",
    "infeasible",
    "invalid",
    "malformed",
    "http",
    "timeout",
    "save_pending",
  ])("reconsiders infeasibility once: %s", async (outcome) => {
    const db = createWorkoutTestDb()
    const directory = mkdtempSync(join(tmpdir(), "ollama-reconsider-"))
    try {
      const chest = db.insertExercise({
        name: "Barbell Bench Press",
        movement: "push",
        primaryMuscles: ["chest"],
      })
      const biceps = db.insertExercise({
        name: "Bicep Curl",
        movement: "isolation",
        primaryMuscles: ["biceps"],
      })
      db.insertExercise({
        name: "Cable Fly",
        movement: "isolation",
        equipment: ["cable machine"],
      })
      db.insertExercise({
        name: "Back Squat",
        movement: "squat",
        primaryMuscles: ["quadriceps"],
      })
      const wrap = (result: unknown) =>
        JSON.stringify({
          done: true,
          message: { content: JSON.stringify({ result }) },
        })
      const infeasible = {
        status: "infeasible",
        reasoning: "No suitable exercises.",
      }
      const workout = {
        status: "workout",
        title: "Chest and biceps",
        focus: "hypertrophy",
        reasoning: "A short session.",
        resolvedConstraints: {
          timeMinutes: 90,
          equipment: ["barbell"],
          focus: "hypertrophy",
          energy: null,
          soreness: null,
        },
        estimatedDurationSeconds: 500,
        exercises: [
          {
            exerciseId: outcome === "invalid" ? "invented" : chest.id,
            sets: 2,
            repRange: "8-12",
            loadKg: 0,
            rirTarget: 2,
            restSeconds: 60,
            coachNote: "Control the movement.",
          },
          {
            exerciseId: biceps.id,
            sets: 2,
            repRange: "8-12",
            loadKg: 0,
            rirTarget: 2,
            restSeconds: 60,
            coachNote: "Control the movement.",
          },
        ],
      }
      responses = [
        { body: wrap(infeasible) },
        outcome === "http"
          ? { status: 500 }
          : outcome === "timeout"
            ? { stall: true }
            : outcome === "malformed"
              ? { body: "invalid JSON" }
              : {
                  body: JSON.stringify({
                    done: true,
                    message: {
                      content: JSON.stringify({
                        title: workout.title,
                        reasoning: workout.reasoning,
                        exercises:
                          outcome === "infeasible" ? [] : workout.exercises,
                      }),
                    },
                  }),
                },
      ]
      if (outcome === "timeout") vi.stubEnv("OLLAMA_TIMEOUT_MS", "100")
      if (outcome === "save_pending")
        db.sqlite.exec(
          "CREATE TRIGGER simulate_disk_failure BEFORE INSERT ON on_demand_workout BEGIN SELECT RAISE(FAIL, 'database locked'); END"
        )
      const request = {
        requestId: crypto.randomUUID(),
        prompt: "chest and biceps",
        timeMinutes: 90,
        equipment: ["barbell"],
        focus: "hypertrophy" as const,
        experience: "advanced" as const,
      }
      const context = buildGenerationContext(db.db, request)
      expect(
        reconsiderationContext(
          { ...request, prompt: "chest and biceps but no curls" },
          context
        )
      ).toEqual(context)
      expect(
        reconsiderationContext({ ...request, tweak: "Include squats" }, context)
      ).toEqual(context)
      const result = await generateOnDemandWorkoutOperation(
        db.db,
        request,
        directory
      )
      expect(result.status).toBe(
        outcome === "workout"
          ? "saved"
          : outcome === "save_pending"
            ? "save_pending"
            : "failed"
      )
      if (result.status === "saved")
        expect(result.preview?.reasoning).toContain(
          "shorter than the requested 90 minutes"
        )
      expect(requests).toHaveLength(2)
      const second = requests[1] as { messages: { content: string }[] }
      const reconsideration = JSON.parse(second.messages[1].content) as {
        library: { name: string }[]
      }
      expect(reconsideration.library.map((entry) => entry.name)).toEqual(
        expect.arrayContaining(["Barbell Bench Press", "Bicep Curl"])
      )
      expect(reconsideration.library.map((entry) => entry.name)).not.toContain(
        "Cable Fly"
      )
      expect(reconsideration.library.map((entry) => entry.name)).not.toContain(
        "Back Squat"
      )
      expect(
        db.db.select().from(onDemandWorkoutGenerationRequest).all()
      ).toHaveLength(1)
      if (outcome === "save_pending") {
        db.sqlite.exec("DROP TRIGGER simulate_disk_failure")
        expect(
          retryOnDemandWorkoutSaveOperation(db.db, request.requestId, directory)
            .status
        ).toBe("saved")
      } else if (outcome !== "workout") {
        expect(db.db.select().from(onDemandWorkout).all()).toHaveLength(0)
      }
      await generateOnDemandWorkoutOperation(db.db, request, directory)
      expect(requests).toHaveLength(2)
    } finally {
      db.close()
      rmSync(directory, { recursive: true, force: true })
    }
  })
  it("saves local workouts and replays without redispatch or cloud keys", async () => {
    const db = createWorkoutTestDb()
    const directory = mkdtempSync(join(tmpdir(), "ollama-generation-"))
    try {
      const exercise = db.insertExercise({ name: "Back Squat" })
      body = JSON.stringify({
        done: true,
        message: {
          content: JSON.stringify({
            result: {
              status: "workout",
              title: "Local workout",
              focus: "mixed",
              reasoning: "Conservative targets.",
              resolvedConstraints: {
                timeMinutes: 30,
                equipment: ["barbell"],
                focus: "mixed",
                energy: null,
                soreness: null,
              },
              estimatedDurationSeconds: 300,
              exercises: [
                {
                  exerciseId: exercise.id,
                  sets: 1,
                  repRange: "8-12",
                  loadKg: 500,
                  rirTarget: 2,
                  restSeconds: 60,
                  coachNote: "Controlled reps.",
                },
              ],
            },
          }),
        },
      })
      const request = {
        requestId: crypto.randomUUID(),
        prompt: "30 min barbell workout",
        timeMinutes: 30,
        equipment: ["barbell"],
        experience: "beginner" as const,
      }
      const result = await generateOnDemandWorkoutOperation(
        db.db,
        request,
        directory
      )
      expect(result.status).toBe("saved")
      if (result.status !== "saved") throw new Error("Expected saved workout")
      expect(result.preview?.exercises[0].prescription.loadKg).toBeLessThan(500)
      await expect(
        generateOnDemandWorkoutOperation(db.db, request, directory)
      ).resolves.toMatchObject({
        status: "saved",
        onDemandWorkoutId: result.onDemandWorkoutId,
      })
      expect(requests).toHaveLength(1)
      expect(requests[0]).toMatchObject({ options: { num_predict: 4096 } })
      vi.stubEnv("OLLAMA_TIMEOUT_MS", "bad")
      await expect(
        generateOnDemandWorkoutOperation(
          db.db,
          { ...request, requestId: crypto.randomUUID() },
          directory
        )
      ).resolves.toMatchObject({ status: "failed", code: "PRE_DISPATCH" })
      expect(
        db.db.select().from(onDemandWorkoutGenerationRequest).all()
      ).toHaveLength(1)
      vi.stubEnv("OLLAMA_TIMEOUT_MS", "1000")
      status = 500
      for (let attempt = 0; attempt < 4; attempt++) {
        const failedRequest = { ...request, requestId: crypto.randomUUID() }
        await expect(
          generateOnDemandWorkoutOperation(db.db, failedRequest, directory)
        ).resolves.toMatchObject({
          status: "failed",
          code: "LOCAL_PROVIDER",
          attemptConsumed: true,
        })
        await expect(
          generateOnDemandWorkoutOperation(db.db, failedRequest, directory)
        ).resolves.toMatchObject({ status: "failed", code: "LOCAL_PROVIDER" })
      }
      await expect(
        generateOnDemandWorkoutOperation(
          db.db,
          { ...request, requestId: crypto.randomUUID() },
          directory
        )
      ).resolves.toMatchObject({ status: "failed", code: "DAILY_CAP" })
      expect(requests).toHaveLength(5)
    } finally {
      db.close()
      rmSync(directory, { recursive: true, force: true })
    }
  })
  it("uses schema-constrained generation with no cloud credentials", async () => {
    expect(() => validateAIConfiguration()).not.toThrow()
    await expect(adaptWeek(input)).resolves.toEqual({
      changes: [],
      reasoning: "Maintain targets.",
    })
    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({
      model: "qwen3:14b",
      stream: false,
      think: false,
      format: { type: "object" },
      options: { temperature: 0, num_predict: 2048, num_ctx: 32768 },
    })
  })
  it.each([
    "not JSON",
    JSON.stringify({ done: false, message: { content: "{}" } }),
    JSON.stringify({ done: true, message: { content: "not JSON" } }),
    JSON.stringify({ done: true, message: { content: "{}" } }),
    JSON.stringify({
      done: true,
      done_reason: "length",
      message: { content: "{}" },
    }),
  ])(
    "rejects malformed or incomplete output without retrying: %s",
    async (response) => {
      body = response
      await expect(adaptWeek(input)).rejects.toMatchObject({
        code: "VALIDATION_ERROR",
      })
      expect(requests).toHaveLength(1)
    }
  )
  it.each([404, 500])("reports HTTP %i without retrying", async (code) => {
    status = code
    await expect(adaptWeek(input)).rejects.toMatchObject({ code: "API_ERROR" })
    expect(requests).toHaveLength(1)
  })
  it("aborts at the local deadline without retrying", async () => {
    stall = true
    vi.stubEnv("OLLAMA_TIMEOUT_MS", "100")
    await expect(adaptWeek(input)).rejects.toThrow("deadline")
    expect(requests).toHaveLength(1)
  })
  it("reports connection failures", async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()))
    await expect(adaptWeek(input)).rejects.toThrow("Cannot reach Ollama")
    expect(requests).toHaveLength(0)
  })
})

describe("provider configuration", () => {
  it("supports Ollama and documented defaults", () => {
    for (const name of [
      "OLLAMA_BASE_URL",
      "OLLAMA_MODEL",
      "OLLAMA_TIMEOUT_MS",
      "OLLAMA_NUM_CTX",
    ])
      vi.stubEnv(name, undefined)
    expect(resolveAIProvider("ollama")).toBe("ollama")
    expect(ollamaConfiguration()).toEqual({
      baseUrl: "http://127.0.0.1:11434",
      model: "qwen3:14b",
      timeout: 300000,
      numCtx: 32768,
    })
  })
  it.each([
    ["OLLAMA_BASE_URL", "ftp://localhost"],
    ["OLLAMA_BASE_URL", "http://user:pass@localhost"],
    ["OLLAMA_MODEL", " "],
    ["OLLAMA_TIMEOUT_MS", "0"],
    ["OLLAMA_TIMEOUT_MS", "NaN"],
    ["OLLAMA_TIMEOUT_MS", "2147483648"],
    ["OLLAMA_NUM_CTX", "-1"],
    ["OLLAMA_NUM_CTX", "1.5"],
  ])("rejects invalid %s=%s", (name, value) => {
    vi.stubEnv(name, value)
    expect(() => validateAIConfiguration()).toThrow()
  })
  it("validates only the selected cloud key", () => {
    vi.stubEnv("AI_PROVIDER", "openai")
    expect(() => validateAIConfiguration()).toThrow("OPENAI_API_KEY")
    vi.stubEnv("OPENAI_API_KEY", "test")
    expect(() => validateAIConfiguration()).not.toThrow()
  })
})
