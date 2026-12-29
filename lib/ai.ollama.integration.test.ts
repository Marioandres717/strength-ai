// @vitest-environment node
import { createServer } from "node:http"
import type { Server } from "node:http"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createWorkoutTestDb } from "../src/test/workoutDb"
import { seedExercises } from "./seed"
import { exercises as catalog } from "../data/exercises"
import {
  generateOnDemandWorkoutOperation,
  generateOnDemandWorkoutWithReconsideration,
  buildGenerationContext,
  reconsiderationContext,
  retryOnDemandWorkoutSaveOperation,
} from "./onDemandWorkoutGeneration.server"
import { onDemandWorkout, onDemandWorkoutGenerationRequest } from "./schema"
import { sessionCoverageTargets } from "./rules"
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

function repairReply<T>(
  weeks: { weekNumber: number; sessions: T[] }[],
  onlySlot?: string
) {
  return {
    replacements: weeks
      .flatMap(({ weekNumber, sessions }) =>
        sessions.map((session, index) => ({
          slotId: `w${weekNumber}-s${index + 1}`,
          session,
        }))
      )
      .filter(({ slotId }) => !onlySlot || onlySlot === slotId),
  }
}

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
  vi.stubEnv("OLLAMA_ON_DEMAND_MODEL", undefined)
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
            trainingTargets: sessionCoverageTargets(label),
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
    responses = [
      response(plan([first])),
      response(repairReply(plan([first, second]).weeks)),
    ]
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
  it.each([
    "corrected",
    "still incomplete",
    "relabeled",
    "generic label",
    "duplicate slot",
  ])("reconsiders incomplete full-body sessions: %s", async (outcome) => {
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
          {
            dayLabel,
            focus: "mixed",
            trainingTargets: sessionCoverageTargets(
              dayLabel === "Session 1" ? "Full Body" : dayLabel
            ),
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
    const corrected = outcome === "corrected" || outcome === "generic label"
    const reply = repairReply(
      (corrected
        ? plan(["Back Squat", "Push-Ups", "Row"])
        : plan(
            ["Push-Ups", "Row"],
            outcome === "relabeled" ? "Upper" : "Full Body"
          )
      ).weeks
    )
    if (outcome === "duplicate slot")
      reply.replacements[1].slotId = reply.replacements[0].slotId
    responses = [
      response(
        plan(
          ["Push-Ups", "Row"],
          outcome === "generic label" ? "Session 1" : "Full Body"
        )
      ),
      response(reply),
    ]
    const result = generatePlan({
      goal: "strength",
      experience: "beginner",
      equipment: [],
      sessionsPerWeek: 1,
      sessionLengthMin: 45,
      exerciseLibrary: library,
    })
    if (corrected)
      expect(
        (await result).weeks[0].sessions[0].exercises[0].exerciseName
      ).toBe("Back Squat")
    else
      await expect(result).rejects.toMatchObject({ code: "VALIDATION_ERROR" })
    expect(requests).toHaveLength(2)
    expect(JSON.stringify(requests[1])).toContain("quadriceps")
  })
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
          trainingTargets: ["quadriceps"],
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
  it.each(["corrected", "still over budget", "restricted equipment"])(
    "validates and repairs the week four prescription: %s",
    async (outcome) => {
      vi.stubEnv("OLLAMA_MODEL", "plan-model")
      vi.stubEnv("OLLAMA_ON_DEMAND_MODEL", "workout-model")
      const squat = {
        id: "squat",
        name: "Goblet Squat",
        movement: "squat" as const,
        primaryMuscles: ["quadriceps"],
        equipment: ["dumbbell"],
      }
      const row = {
        id: "row",
        name: "Barbell Row",
        movement: "pull" as const,
        primaryMuscles: ["lats"],
        equipment: ["barbell"],
      }
      const pushUps = {
        id: "push",
        name: "Push-Ups",
        movement: "push" as const,
        primaryMuscles: ["chest"],
        equipment: ["bodyweight"],
      }
      const plan = (repair: boolean) => ({
        program: {
          name: "Dumbbell Foundation",
          weeksTotal: 4,
          sessionsPerWeek: 1,
          aiRationale: "Build squat technique.",
        },
        weeks: Array.from({ length: 4 }, (_, index) => {
          const firstDraft = index === 3 && !repair
          const restricted = firstDraft && outcome === "restricted equipment"
          const narrowed =
            index === 3 && repair && outcome === "restricted equipment"
          const exercise = restricted ? row : narrowed ? pushUps : squat
          return {
            weekNumber: index + 1,
            sessions: [
              {
                dayLabel: restricted
                  ? "Full Body"
                  : narrowed
                    ? "Upper Push"
                    : "Lower Push",
                focus: "mixed",
                trainingTargets: narrowed
                  ? ["push", "quadriceps", "chestPush"]
                  : sessionCoverageTargets(
                      restricted ? "Full Body" : "Lower Push"
                    ),
                exercises: [
                  {
                    exerciseName: exercise.name,
                    orderIndex: 0,
                    sets:
                      index === 3 &&
                      (!repair || outcome === "still over budget")
                        ? 10
                        : 3,
                    repRange: "6-8",
                    loadKg: narrowed ? 0 : 5,
                    rirTarget: 2,
                    restSeconds: 120,
                    coachNote: "Keep your footing steady.",
                  },
                  ...(narrowed
                    ? [
                        {
                          exerciseName: squat.name,
                          orderIndex: 1,
                          sets: 2,
                          repRange: "6-8",
                          loadKg: 5,
                          rirTarget: 2,
                          restSeconds: 120,
                          coachNote: "Keep your footing steady.",
                        },
                      ]
                    : []),
                ],
              },
            ],
          }
        }),
      })
      responses = [plan(false), repairReply(plan(true).weeks, "w4-s1")].map(
        (draft) => ({
          body: JSON.stringify({
            done: true,
            message: { content: JSON.stringify(draft) },
          }),
        })
      )
      const result = generatePlan({
        goal: "strength",
        experience: "beginner",
        equipment: ["dumbbell"],
        sessionsPerWeek: 1,
        sessionLengthMin: 20,
        exerciseLibrary: [squat, row, pushUps],
      })
      if (outcome === "still over budget") {
        await expect(result).rejects.toThrow(
          "exceeds the 1200-second limit by 500 seconds"
        )
      } else {
        await expect(result).resolves.toMatchObject(plan(true))
      }
      expect(requests).toHaveLength(2)
      expect(requests[0]).toMatchObject({ model: "plan-model" })
      expect(JSON.stringify(requests[0])).not.toContain(row.name)
      expect(JSON.stringify(requests[0])).toContain(pushUps.name)
      expect(JSON.stringify(requests[0])).toContain("Goblet Squat: quadriceps")
      expect(JSON.stringify(requests[0])).toContain(
        "Unavailable in this catalog: hamstrings or glutes, upper-body pull."
      )
      expect(JSON.stringify(requests[0])).toContain("take 1028 seconds")
      expect(JSON.stringify(requests[1])).toContain("w4-s1")
      expect(JSON.stringify(requests[1])).not.toContain("w1-s1")
      if (outcome === "restricted equipment") {
        expect(JSON.stringify(requests[1])).toContain(
          "unavailable exercise: Barbell Row"
        )
        expect(JSON.stringify(requests[1])).toContain(
          "cannot support every original target"
        )
      } else {
        expect(JSON.stringify(requests[1])).toContain("1700 seconds")
      }
    }
  )
  it("sends measured time and prior prescriptions even when twelve RIR errors fill the retry", async () => {
    const db = createWorkoutTestDb()
    const directory = mkdtempSync(join(tmpdir(), "duration-feedback-"))
    try {
      seedExercises(db.db)
      const request = {
        requestId: crypto.randomUUID(),
        prompt: "Moderate workout",
        tweak: "Use straight sets only",
        equipment: [...new Set(catalog.flatMap((e) => e.equipment))],
        timeMinutes: 10,
        experience: "advanced" as const,
      }
      const context = buildGenerationContext(db.db, request)
      const exercises = context.library
        .filter(
          (e) =>
            e.movement === "isolation" &&
            !e.unilateral &&
            e.measurement !== "duration"
        )
        .slice(0, 12)
        .map((e) => ({
          exerciseId: e.id,
          sets: 1,
          repRange: "20-25",
          target: { kind: "reps", min: 20, max: 25 },
          loadKg: 0,
          rirTarget: 5,
          restSeconds: 90,
          coachNote: "Move slowly.",
        }))
      expect(exercises).toHaveLength(12)
      const blocks = [
        {
          id: "A",
          orderIndex: 0,
          title: "Accessories",
          format: "straight",
          purpose: "accessory",
          rounds: 1,
          transitionSeconds: 60,
          recoverySeconds: 0,
          exerciseIds: exercises.map((e) => e.exerciseId),
        },
      ]
      const draft = {
        title: "Over budget",
        reasoning: "Test multiple errors.",
        exercises,
        blocks,
      }
      const reply = (content: unknown) => ({
        body: JSON.stringify({
          done: true,
          message: { content: JSON.stringify(content) },
        }),
      })
      responses = [
        reply({
          result: {
            ...draft,
            status: "workout",
            focus: context.constraints.focus,
            resolvedConstraints: context.constraints,
          },
        }),
        reply(draft),
      ]
      const result = await generateOnDemandWorkoutOperation(
        db.db,
        request,
        directory
      )
      expect(requests).toHaveLength(2)
      const retry = requests[1] as { messages: { content: string }[] }
      const payload = JSON.parse(retry.messages[1].content) as {
        validationErrors: string[]
        previousPrescription: unknown
      }
      expect(payload.validationErrors).toHaveLength(12)
      expect(payload.validationErrors[0]).toContain(
        "3150 seconds for the previous prescription, exceeding the 600-second limit by 2550 seconds"
      )
      expect(
        payload.validationErrors
          .slice(1)
          .every((error) => error.includes("RIR"))
      ).toBe(true)
      expect(payload.previousPrescription).toEqual({
        blocks,
        exercises: exercises.map(
          ({ loadKg: _load, coachNote: _note, ...entry }) => entry
        ),
      })
      expect(result).toMatchObject({ status: "failed", code: "DURATION" })
      expect(db.db.select().from(onDemandWorkout).all()).toHaveLength(0)
    } finally {
      db.close()
      rmSync(directory, { recursive: true, force: true })
    }
  })
  it.each([
    "workout",
    "infeasible",
    "invalid",
    "malformed",
    "http",
    "timeout",
    "save_pending",
    "duration_after_infeasible",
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
          effort: "moderate",
        },
        estimatedDurationSeconds: 500,
        exercises: [
          {
            exerciseId: outcome === "invalid" ? "invented" : chest.id,
            sets: 2,
            repRange: "8-12",
            target: { kind: "reps", min: 8, max: 12 },
            loadKg: 0,
            rirTarget: 2,
            restSeconds: 60,
            coachNote: "Control the movement.",
          },
          {
            exerciseId: biceps.id,
            sets: 2,
            repRange: "8-12",
            target: { kind: "reps", min: 8, max: 12 },
            loadKg: 0,
            rirTarget: 2,
            restSeconds: 60,
            coachNote: "Control the movement.",
          },
        ],
      }
      const wrapDraft = (exercises: typeof workout.exercises) =>
        JSON.stringify({
          done: true,
          message: {
            content: JSON.stringify({
              title: workout.title,
              reasoning: workout.reasoning,
              exercises,
              blocks: exercises.length
                ? [
                    {
                      id: "main",
                      orderIndex: 0,
                      title: "Chest and biceps",
                      purpose: "accessory",
                      format: "straight",
                      exerciseIds: exercises.map(
                        ({ exerciseId }) => exerciseId
                      ),
                      rounds: 1,
                      transitionSeconds: 60,
                      recoverySeconds: 0,
                    },
                  ]
                : [],
            }),
          },
        })
      responses = [
        { body: wrap(infeasible) },
        outcome === "http"
          ? { status: 500 }
          : outcome === "timeout"
            ? { stall: true }
            : outcome === "malformed"
              ? { body: "invalid JSON" }
              : {
                  body: wrapDraft(
                    outcome === "infeasible" ? [] : workout.exercises
                  ),
                },
      ]
      if (outcome === "duration_after_infeasible") {
        responses[1] = {
          body: wrapDraft([
            { ...workout.exercises[0], sets: 10, restSeconds: 600 },
            workout.exercises[1],
          ]),
        }
        responses.push({ body: wrapDraft(workout.exercises) })
      }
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
        outcome === "workout" || outcome === "duration_after_infeasible"
          ? "saved"
          : outcome === "save_pending"
            ? "save_pending"
            : "failed"
      )
      if (result.status === "saved")
        expect(result.preview?.reasoning).toContain(
          "shorter than the requested 90 minutes"
        )
      const attemptedRequests = outcome === "duration_after_infeasible" ? 3 : 2
      expect(requests).toHaveLength(attemptedRequests)
      if (outcome === "duration_after_infeasible") {
        const correction = requests[2] as { messages: { content: string }[] }
        expect(correction.messages[1].content).toContain(
          "6996 seconds for the previous prescription, exceeding the 5400-second limit by 1596 seconds"
        )
        expect(result).toMatchObject({
          status: "saved",
          preview: { estimatedDurationSeconds: 732 },
        })
      }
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
      } else if (
        outcome !== "workout" &&
        outcome !== "duration_after_infeasible"
      ) {
        expect(db.db.select().from(onDemandWorkout).all()).toHaveLength(0)
      }
      await generateOnDemandWorkoutOperation(db.db, request, directory)
      expect(requests).toHaveLength(attemptedRequests)
    } finally {
      db.close()
      rmSync(directory, { recursive: true, force: true })
    }
  })
  it.each(["equipment", "time"])(
    "returns a known %s blocker without dispatching to Ollama",
    async (blocker) => {
      const db = createWorkoutTestDb()
      try {
        db.insertExercise({
          name: "Push-Ups",
          equipment: ["bodyweight"],
          movement: "push",
        })
        const request = {
          requestId: crypto.randomUUID(),
          prompt: "One easy set of push-ups",
          timeMinutes: 10,
          equipment: [],
          experience: "beginner" as const,
        }
        const context = buildGenerationContext(db.db, request)
        const result = await generateOnDemandWorkoutWithReconsideration(
          request,
          blocker === "equipment"
            ? { ...context, library: [] }
            : {
                ...context,
                constraints: { ...context.constraints, timeMinutes: 1 },
              }
        )
        if (result.status !== "infeasible")
          throw new Error("Expected infeasible")
        expect(result.reasoning).toContain(
          blocker === "equipment"
            ? "No exercises"
            : "cannot fit the required warmup"
        )
        expect(requests).toHaveLength(0)
      } finally {
        db.close()
      }
    }
  )
  it("saves local workouts and replays without redispatch or cloud keys", async () => {
    vi.stubEnv("OLLAMA_MODEL", "plan-model")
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
                effort: "moderate",
              },
              estimatedDurationSeconds: 300,
              blocks: [
                {
                  id: "main",
                  orderIndex: 0,
                  title: "Straight sets",
                  purpose: "primary",
                  format: "straight",
                  exerciseIds: [exercise.id],
                  rounds: 1,
                  transitionSeconds: 60,
                  recoverySeconds: 0,
                },
              ],
              exercises: [
                {
                  exerciseId: exercise.id,
                  sets: 1,
                  repRange: "8-12",
                  target: { kind: "reps", min: 8, max: 12 },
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
      expect(requests[0]).toMatchObject({ model: "qwen3:14b" })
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
