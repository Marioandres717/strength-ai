import { expect, test } from "@playwright/test"
import type { Page } from "@playwright/test"
import { eq } from "drizzle-orm"
import {
  exercise,
  onDemandWorkout,
  onDemandWorkoutExercise,
  onDemandWorkoutGenerationRequest,
  onDemandWorkoutRevision,
  setLog,
} from "../lib/schema"
import { openE2EDatabase, seedScenario } from "./fixtures/database"
import type { E2EDatabase } from "./fixtures/database"
import type { ResolvedOnDemandWorkoutConstraints } from "../src/types/on-demand-workout"

function seedCircuit(db: E2EDatabase["db"], hold: string) {
  const ids = ["Crunch", hold, "Reverse Crunch"].map((name) => {
    const row = db
      .select({ id: exercise.id })
      .from(exercise)
      .where(eq(exercise.name, name))
      .get()
    if (!row) throw new Error(`Missing seed exercise: ${name}`)
    return row.id
  })
  const workoutId = crypto.randomUUID()
  const revisionId = crypto.randomUUID()
  const requestId = crypto.randomUUID()
  const input = { requestId, prompt: "Intense bodyweight core circuit" }
  const constraints: ResolvedOnDemandWorkoutConstraints = {
    focus: "hypertrophy",
    effort: "intense",
    timeMinutes: 25,
    equipment: ["bodyweight"],
    energy: null,
    soreness: null,
  }
  db.transaction((tx) => {
    tx.insert(onDemandWorkoutGenerationRequest)
      .values({
        id: requestId,
        requestHash: "structured-session-test",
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
        quotaDay: new Date().toISOString().slice(0, 10),
        updatedAt: new Date(),
      })
      .run()
    tx.insert(onDemandWorkout)
      .values({ id: workoutId, generationRequestId: requestId })
      .run()
    tx.insert(onDemandWorkoutRevision)
      .values({
        id: revisionId,
        onDemandWorkoutId: workoutId,
        revisionNumber: 1,
        title: "Core circuit",
        prompt: input.prompt,
        focus: constraints.focus,
        constraints,
        estimatedDurationSeconds: 750,
        reasoning: "Rotate through three core stations.",
        editKind: "generated",
        blocks: [
          {
            id: "circuit",
            orderIndex: 0,
            title: "Core circuit",
            purpose: "finisher",
            format: "circuit",
            exerciseIds: ids,
            rounds: 2,
            transitionSeconds: 20,
            recoverySeconds: 60,
          },
        ],
      })
      .run()
    tx.insert(onDemandWorkoutExercise)
      .values(
        ids.map(
          (exerciseId, index): typeof onDemandWorkoutExercise.$inferInsert => {
            const timed = index === 1
            return {
              id: crypto.randomUUID(),
              onDemandWorkoutRevisionId: revisionId,
              exerciseId,
              orderIndex: index,
              sets: 2,
              repRange: timed ? "" : "10-12",
              target: timed
                ? { kind: "duration", minSeconds: 45, maxSeconds: 60 }
                : { kind: "reps", min: 10, max: 12 },
              loadKg: 0,
              loadBasis: "bodyweight",
              rirTarget: timed ? 0 : 2,
              restSeconds: 60,
              coachNote: "Brace and keep breathing.",
            }
          }
        )
      )
      .run()
  })
  return workoutId
}

async function deferRunWritesUntilNavigation(page: Page, runId: string) {
  await page.evaluate(
    (id) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("strength-ai-workouts")
        open.onerror = () =>
          reject(
            new Error("Could not open the workout database", {
              cause: open.error,
            })
          )
        open.onsuccess = () => {
          const db = open.result
          const transaction = db.transaction("runs", "readwrite")
          const runs = transaction.objectStore("runs")
          // Keep this transaction ahead of the timer write until the page unloads.
          function keepTransactionActive() {
            runs.get(id).onsuccess = keepTransactionActive
          }
          const firstRead = runs.get(id)
          firstRead.onerror = () =>
            reject(
              new Error("Could not read the workout run", {
                cause: firstRead.error,
              })
            )
          firstRead.onsuccess = () => {
            keepTransactionActive()
            resolve()
          }
        }
      }),
    runId
  )
}

async function startOfflineCircuit(page: Page, workoutId: string) {
  await page.goto(`/on-demand-workouts/${workoutId}`)
  const start = page.getByRole("button", { name: "Start workout", exact: true })
  await expect(start).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller))
    )
    .toBe(true)
  await page.context().setOffline(true)
  await start.click()
  await expect(page).toHaveURL(/\/workout\//)
  const runId = page.url().split("/").at(-1)
  if (!runId) throw new Error("Session route has no run ID.")
  return runId
}

for (const [hold, total] of [
  ["Plank", "1m 17s"],
  ["Side Plank", "2m 34s"],
] as const) {
  test(`${hold} resumes circuit recovery and hold timing offline, then synchronizes each set once`, async ({
    page,
    context,
  }) => {
    const database = openE2EDatabase()
    try {
      seedScenario(database.db, "active-program")
      const workoutId = seedCircuit(database.db, hold)
      const runId = await startOfflineCircuit(page, workoutId)
      const loggedSets = () =>
        database.db
          .select()
          .from(setLog)
          .where(eq(setLog.workoutLogId, runId))
          .all()

      await expect(
        page.getByRole("heading", { name: "Crunch", exact: true })
      ).toBeVisible()
      await page.getByRole("button", { name: "Log set" }).click()
      await expect(
        page.getByRole("heading", { name: "Station transition" })
      ).toBeVisible()
      await page.reload()
      await expect(
        page.getByRole("heading", { name: "Station transition" })
      ).toBeVisible()
      await page.getByRole("button", { name: "Skip transition" }).click()
      await expect(
        page.getByRole("heading", { name: hold, exact: true })
      ).toBeVisible()
      const startTimer = page.getByRole("button", { name: "Start timer" })
      if (hold === "Side Plank") {
        await startTimer.click()
        await page.getByRole("button", { name: "Stop timer" }).click()
        await deferRunWritesUntilNavigation(page, runId)
        await page.getByRole("button", { name: "Restart timer" }).click()
      } else {
        await deferRunWritesUntilNavigation(page, runId)
        await startTimer.click()
      }
      await expect(
        page.getByRole("timer", { name: "Hold time remaining" })
      ).toBeVisible()
      await page.reload()
      await expect(
        page.getByRole("timer", { name: "Hold time remaining" })
      ).toBeVisible()
      await page.getByRole("button", { name: "Stop timer" }).click()
      await deferRunWritesUntilNavigation(page, runId)
      await page
        .getByRole("spinbutton", { name: "Hold duration in seconds" })
        .fill("47")
      await page.reload()
      await expect(
        page.getByRole("spinbutton", { name: "Hold duration in seconds" })
      ).toHaveValue("47")
      await page.getByRole("button", { name: "Log hold" }).click()
      await expect(page.getByText("47s logged")).toBeVisible()

      await page.getByRole("button", { name: "Skip transition" }).click()
      await expect(
        page.getByRole("heading", { name: "Reverse Crunch", exact: true })
      ).toBeVisible()
      await page.getByRole("button", { name: "Log set" }).click()
      await expect(
        page.getByRole("heading", { name: "Round recovery" })
      ).toBeVisible()
      await page.getByRole("button", { name: "Skip rest" }).click()
      await expect(page.getByText("Round 2/2", { exact: false })).toBeVisible()
      await page.getByRole("button", { name: "Log set" }).click()
      await page.getByRole("button", { name: "Skip transition" }).click()
      await page.getByRole("button", { name: "Enter time manually" }).click()
      await page
        .getByRole("spinbutton", { name: "Hold duration in seconds" })
        .fill("30")
      await page.getByRole("button", { name: "Log hold" }).click()
      await page.getByRole("button", { name: "Skip transition" }).click()
      await page.getByRole("button", { name: "Log set" }).click()
      await expect(
        page.getByRole("heading", { name: "Workout complete", exact: true })
      ).toBeVisible()
      await expect(page.getByText(total, { exact: true })).toBeVisible()
      await expect(
        page.getByText("Saved on this device. Sync pending.", { exact: true })
      ).toBeVisible()
      expect(loggedSets()).toHaveLength(0)

      await context.setOffline(false)
      await expect.poll(() => loggedSets().length).toBe(6)
      await page.reload()
      await expect(page.getByText(total, { exact: true })).toBeVisible()
      await expect(
        page.getByText("Workout logged", { exact: true })
      ).toBeVisible()
      const synced = loggedSets()
      expect(synced).toHaveLength(6)
      expect(synced.filter((entry) => entry.durationSeconds != null)).toEqual([
        expect.objectContaining({
          setNumber: 1,
          durationSeconds: 47,
          reps: 0,
          rirActual: 0,
        }),
        expect.objectContaining({
          setNumber: 2,
          durationSeconds: 30,
          reps: 0,
          rirActual: 0,
        }),
      ])
    } finally {
      database.sqlite.close()
    }
  })
}

test("an interrupted hold draft cannot overwrite a newer edit from another tab", async ({
  page,
  context,
}) => {
  const database = openE2EDatabase()
  try {
    seedScenario(database.db, "active-program")
    const workoutId = seedCircuit(database.db, "Plank")
    const runId = await startOfflineCircuit(page, workoutId)
    const runUrl = page.url()
    const holdDuration = { name: "Hold duration in seconds" }
    const duration = page.getByRole("spinbutton", holdDuration)

    await page.getByRole("button", { name: "Log set" }).click()
    await page.getByRole("button", { name: "Skip transition" }).click()
    await page.getByRole("button", { name: "Enter time manually" }).click()
    await duration.fill("31")
    await page.reload()
    await expect(duration).toHaveValue("31")

    await deferRunWritesUntilNavigation(page, runId)
    await duration.fill("47")
    await expect(duration).toHaveValue("47")
    await page.goto("about:blank")

    const otherTab = await context.newPage()
    await otherTab.goto(runUrl)
    const otherDuration = otherTab.getByRole("spinbutton", holdDuration)
    await expect(otherDuration).toHaveValue("31")
    await otherDuration.fill("59")
    await otherTab.reload()
    await expect(otherDuration).toHaveValue("59")

    await page.goto(runUrl)
    await expect(duration).toHaveValue("59")
    await otherTab.reload()
    await expect(otherDuration).toHaveValue("59")
  } finally {
    database.sqlite.close()
  }
})
