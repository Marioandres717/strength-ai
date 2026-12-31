import { test, expect } from "@playwright/test"
import { eq } from "drizzle-orm"
import { openE2EDatabase, seedScenario } from "./fixtures/database"
import type { E2EDatabase } from "./fixtures/database"
import {
  buildGenerationContext,
  finalizeGenerationReceipt,
} from "../lib/onDemandWorkoutGeneration.server"
import {
  onDemandWorkoutGenerationRequest,
  exercise,
  plannedExercise,
  workoutLog,
  setLog,
  userProfile,
} from "../lib/schema"
import { logSetOperation } from "../src/functions/logSet.server"
import { completeSessionOperation } from "../src/functions/completeSession.server"
import {
  deleteOnDemandWorkoutOperation,
  editOnDemandWorkoutOperation,
  getOnDemandWorkoutOperation,
  getWorkoutRunOperation,
} from "../lib/onDemandWorkouts.server"
import type { OnDemandWorkoutPreview } from "../src/types/on-demand-workout"
import { prescriptionId } from "../src/types/session"
import { seedSwapTimeBudgetWorkout } from "../src/test/swapTimeBudget.fixture"

let database: E2EDatabase, preview: OnDemandWorkoutPreview
test.beforeEach(() => {
  database = openE2EDatabase()
  seedScenario(database.db, "active-program")
  preview = saveWorkout("On-demand upper", ["Barbell Bench Press"])
})
test.afterEach(() => database.sqlite.close())

function saveWorkout(title: string, movements: string[]) {
  const timed = movements.includes("Plank")
  const input = {
    requestId: crypto.randomUUID(),
    prompt: timed ? "Two sets of plank" : "Short independent upper workout",
    timeMinutes: 30,
    equipment: ["barbell", "bench", "rack"],
  }
  const context = buildGenerationContext(database.db, input)
  // Replay historical receipts for the legacy workout flows.
  if (!timed) delete context.constraints.effort
  database.db
    .insert(onDemandWorkoutGenerationRequest)
    .values({
      id: input.requestId,
      requestHash: "e2e",
      input,
      context,
      status: "calling",
      quotaDay: "2026-10-19",
      callStartedAt: new Date(),
      updatedAt: new Date(),
    })
    .run()
  const result = finalizeGenerationReceipt(database.db, {
    version: 1,
    requestId: input.requestId,
    requestHash: "e2e",
    input,
    context,
    receivedAt: new Date().toISOString(),
    response: {
      status: "workout",
      title,
      focus: context.constraints.focus,
      reasoning: "A short independent workout.",
      resolvedConstraints: context.constraints,
      estimatedDurationSeconds: 1,
      ...(timed && {
        blocks: [
          {
            id: "core",
            title: "Core control",
            orderIndex: 0,
            purpose: "accessory" as const,
            format: "straight" as const,
            rounds: 1,
            transitionSeconds: 0,
            recoverySeconds: 0,
            exerciseIds: context.library
              .filter((entry) => movements.includes(entry.name))
              .map((entry) => entry.id),
          },
        ],
      }),
      exercises: movements.map((name) => {
        const entry = database.db
          .select()
          .from(exercise)
          .where(eq(exercise.name, name))
          .get()
        if (!entry) throw new Error(`Exercise fixture missing: ${name}`)
        return {
          exerciseId: entry.id,
          sets: 2,
          repRange: timed ? "1-1" : "8-10",
          ...(timed && {
            target: {
              kind: "duration" as const,
              minSeconds: 30,
              maxSeconds: 60,
            },
          }),
          loadKg: timed ? 0 : 20,
          rirTarget: timed ? 0 : 2,
          restSeconds: 60,
          coachNote: timed
            ? "Brace and breathe steadily."
            : "Controlled repetitions.",
        }
      }),
    },
  })
  if (result.status !== "saved" || !result.preview)
    throw new Error(`Fixture generation failed. ${JSON.stringify(result)}`)
  return result.preview
}

test("manual effort persists across edits and timed sets require confirmation", async ({
  page,
  context,
}) => {
  const workout = saveWorkout("Core stability", ["Plank"])
  await page.goto("/on-demand-workouts/new")
  const prompt = page.getByLabel("What do you want to train?")
  await prompt.fill("Hardcore legs")
  await expect(page.getByRole("radio", { name: "Intense" })).toBeChecked()
  await page.getByRole("radio", { name: "Easy" }).check()
  await prompt.fill("Hard back")
  await expect(page.getByRole("radio", { name: "Easy" })).toBeChecked()
  await page.goto(`/on-demand-workouts/${workout.id}`)
  await page.getByRole("button", { name: "Start workout", exact: true }).click()
  await expect(page).toHaveURL(/\/workout\//)
  await page.getByRole("button", { name: /manually/i }).click()
  await context.setOffline(true)
  await page.getByLabel("Hold duration in seconds").fill("47")
  const holds = () =>
    database.db
      .select()
      .from(setLog)
      .all()
      .flatMap((row) => row.durationSeconds ?? [])
  expect(holds()).toEqual([])
  await page.getByRole("button", { name: "Log hold" }).click()
  await expect(page.getByText(/47s logged/)).toBeVisible()
  expect(holds()).toEqual([])
  await context.setOffline(false)
  await expect.poll(holds).toEqual([47])
})

test("preview preserves editing, conflicts and regeneration through the library", async ({
  page,
}) => {
  const workout = saveWorkout("Upper Body Strength", [
    "Barbell Bench Press",
    "Barbell Row",
  ])
  const [press] = workout.exercises
  const [replacement] =
    workout.alternatives[prescriptionId(press.prescription.ref)]
  if (!replacement) throw new Error("Swap fixture has no replacement.")

  await page.goto("/on-demand-workouts")
  await page.getByRole("link", { name: workout.title }).click()
  await expect(page.getByRole("heading", { name: workout.title })).toBeVisible()
  await page
    .getByRole("combobox", { name: "Replace Barbell Bench Press" })
    .selectOption(replacement.id)
  await expect(
    page.getByRole("heading", { name: replacement.name, exact: true })
  ).toBeVisible()
  await expect(page.getByText(/original generation/)).toBeVisible()

  const revised = getOnDemandWorkoutOperation(database.db, workout.id)
  const swapped = revised.exercises.find(
    ({ exercise }) => exercise.id === replacement.id
  )
  if (!swapped)
    throw new Error("Replacement fixture missing from edited workout.")
  editOnDemandWorkoutOperation(database.db, {
    onDemandWorkoutId: workout.id,
    expectedRevisionId: revised.revisionId,
    action: {
      kind: "swap",
      onDemandWorkoutExerciseId: prescriptionId(swapped.prescription.ref),
      replacementExerciseId: press.exercise.id,
    },
  })
  const removeRow = page.getByRole("button", {
    name: "Remove Barbell Row",
    exact: true,
  })
  await removeRow.click()
  await expect(page.getByRole("alert")).toContainText(
    "The latest version is now shown."
  )
  await expect(
    page.getByRole("heading", { name: press.exercise.name, exact: true })
  ).toBeVisible()
  await removeRow.click()
  await expect(
    page.getByRole("heading", { name: "Barbell Row", exact: true })
  ).toHaveCount(0)
  await expect(
    page.getByRole("button", {
      name: `Remove ${press.exercise.name}`,
      exact: true,
    })
  ).toBeDisabled()

  await page.getByRole("link", { name: "Regenerate with a tweak" }).click()
  await expect(page).toHaveURL(new RegExp(`/new\\?from=${workout.id}$`))
  await expect(page.getByLabel("What do you want to train?")).toHaveValue(
    workout.prompt
  )
})

test("a saved generation result links to the preview", async ({ page }) => {
  await page.goto("/on-demand-workouts/new")
  await page
    .getByRole("button", { name: /Short independent upper workout/ })
    .click()
  await page.getByRole("link", { name: "Preview workout" }).click()
  await expect(page.getByRole("heading", { name: preview.title })).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`/on-demand-workouts/${preview.id}$`))
  await page.getByRole("link", { name: "Workout Library" }).click()
  await expect(page.getByRole("link", { name: preview.title })).toBeVisible()
})

test("generation uses profile defaults and regeneration retains the source prompt", async ({
  page,
}) => {
  database.db
    .update(userProfile)
    .set({
      sessionLengthMin: 45,
      equipment: ["barbell", "bench"],
      experience: "advanced",
      units: "lbs",
      goal: "strength",
    })
    .run()
  await page.goto("/on-demand-workouts/new")
  await expect(page.getByLabel("Minutes available")).toHaveValue("45")
  await expect(page.getByRole("radio", { name: "Advanced" })).toBeChecked()
  await expect(page.getByLabel("Display units")).toHaveValue("lbs")
  await expect(page.getByRole("radio", { name: "Strength" })).toBeChecked()
  await page.getByRole("button", { name: "Customize (2)" }).click()
  await expect(
    page.getByRole("checkbox", { name: "barbell", exact: true })
  ).toBeChecked()
  await expect(
    page.getByRole("checkbox", { name: "dumbbells", exact: true })
  ).not.toBeChecked()
  await page.goto(`/on-demand-workouts/new?from=${preview.id}`)
  await expect(page.getByLabel("What do you want to train?")).toHaveValue(
    preview.prompt
  )
  await expect(page.getByLabel("What should change?")).toBeVisible()
})

test("prompt edits preserve explicit time and equipment overrides", async ({
  page,
}) => {
  await page.goto("/on-demand-workouts/new")
  const prompt = page.getByLabel("What do you want to train?")
  await prompt.fill("40 min, dumbbells only")
  await expect(page.getByLabel("Minutes available")).toHaveValue("40")
  await page.getByLabel("Minutes available").fill("20")
  await page.getByRole("button", { name: "Customize (1)" }).click()
  await page.getByRole("checkbox", { name: "bench", exact: true }).check()
  await prompt.fill("40 min, dumbbells only, upper body")
  await expect(page.getByLabel("Minutes available")).toHaveValue("20")
  await expect(
    page.getByRole("checkbox", { name: "bench", exact: true })
  ).toBeChecked()
  await page.getByRole("button", { name: "30 min Hotel Core & Legs" }).click()
  await expect(prompt).toHaveValue(/hotel room bodyweight/)
  await expect(page.getByLabel("Minutes available")).toHaveValue("20")
  await expect(
    page.getByRole("checkbox", { name: "bench", exact: true })
  ).toBeChecked()
  await page.getByRole("button", { name: "Clear prompt" }).click()
  await expect(prompt).toBeFocused()
  await expect(prompt).toHaveValue("")
  await expect(
    page.getByRole("button", { name: "Generate workout" })
  ).toBeDisabled()
})

test("duration shortcuts retain valid custom times and block invalid submissions", async ({
  page,
}) => {
  await page.goto("/on-demand-workouts/new")
  await page.getByRole("button", { name: "40 min DB Upper & Arms" }).click()
  const time = page.getByLabel("Minutes available")
  await expect(time).toHaveValue("40")
  await page.getByRole("button", { name: "Customize (1)" }).click()
  await expect(
    page.getByRole("checkbox", { name: "dumbbells", exact: true })
  ).toBeChecked()

  const shortcut = page.getByRole("button", { name: "60 min", exact: true })
  await shortcut.click()
  await expect(shortcut).toHaveAttribute("aria-pressed", "true")
  await expect(time).toHaveValue("60")
  await time.fill("37")
  await expect(shortcut).toHaveAttribute("aria-pressed", "false")
  await time.fill("121")
  await page.getByRole("button", { name: "Generate workout" }).click()
  await expect(time).toBeFocused()
  expect(
    await time.evaluate(
      (input: HTMLInputElement) => input.validity.rangeOverflow
    )
  ).toBe(true)
  await expect(
    page.getByRole("button", { name: "Generate workout" })
  ).toBeEnabled()
})

test("a remote deletion prevents cached previews and new starts", async ({
  page,
  context,
}) => {
  const url = `/on-demand-workouts/${preview.id}`
  await page.goto(url)
  await expect(page.getByRole("heading", { name: preview.title })).toBeVisible()
  deleteOnDemandWorkoutOperation(database.db, preview.id)
  await page.getByRole("button", { name: "Start workout", exact: true }).click()
  await expect(page.getByRole("alert")).toContainText(
    "Could not save the workout"
  )
  expect(database.db.select().from(workoutLog).all()).toHaveLength(0)
  await page.reload()
  await expect(
    page.getByRole("heading", { name: "This screen is unavailable" })
  ).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller))
    )
    .toBe(true)
  await context.setOffline(true)
  await page.reload()
  await expect(
    page.getByRole("heading", { name: "This screen is unavailable" })
  ).toBeVisible()
})

test("resuming a cached run merges remote sets and completion", async ({
  page,
}) => {
  await page.goto(`/on-demand-workouts/${preview.id}`)
  await page.getByRole("button", { name: "Start workout", exact: true }).click()
  await expect(page).toHaveURL(/\/workout\//)
  await expect(
    page.getByRole("button", { name: "Complete Set & Rest" })
  ).toBeVisible()
  const runId = page.url().split("/").at(-1)!
  await expect(
    page.getByText("All workouts synced.", { exact: true })
  ).toBeVisible()
  await expect
    .poll(
      () =>
        database.db
          .select()
          .from(workoutLog)
          .where(eq(workoutLog.id, runId))
          .get()?.id
    )
    .toBe(runId)
  const entry = {
    workoutLogId: runId,
    prescriptionRef: preview.exercises[0].prescription.ref,
    setNumber: 1,
    weightKg: 20,
    reps: 8,
    rirActual: 2,
    loggedAt: new Date(),
  }
  logSetOperation(database.db, entry)
  await page.goto(`/on-demand-workouts/${preview.id}`)
  await expect(page.getByRole("button", { name: "Run again" })).toBeVisible()
  await page.getByRole("link", { name: "Resume workout" }).click()
  await expect(page).toHaveURL(new RegExp(`/workout/${runId}$`))
  await expect(page.getByText("Set 2", { exact: false }).first()).toBeVisible()
  logSetOperation(database.db, { ...entry, setNumber: 2, loggedAt: new Date() })
  completeSessionOperation(database.db, { workoutLogId: runId })
  await page.reload()
  await expect(page).toHaveURL(new RegExp(`/feedback/${runId}$`))
  await expect(
    page.getByRole("heading", { name: "Session Complete!" })
  ).toBeVisible()
  await page.getByRole("link", { name: "Return to Workout Library" }).click()
  await expect(page).toHaveURL(/\/on-demand-workouts\/?$/)
})

test("remote refresh preserves pending local sets and their outbox commands", async ({
  page,
  context,
}) => {
  await page.goto(`/on-demand-workouts/${preview.id}`)
  await page.getByRole("button", { name: "Start workout", exact: true }).click()
  await expect(page).toHaveURL(/\/workout\//)
  const runId = page.url().split("/").at(-1)!
  await expect
    .poll(
      () =>
        database.db
          .select()
          .from(workoutLog)
          .where(eq(workoutLog.id, runId))
          .get()?.id
    )
    .toBe(runId)
  await context.setOffline(true)
  await page.getByRole("button", { name: "Complete Set & Rest" }).click()
  await expect(page.getByText("Resting", { exact: true })).toBeVisible()
  await page.route("**/_serverFn/**", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue()
  )
  logSetOperation(database.db, {
    workoutLogId: runId,
    prescriptionRef: preview.exercises[0].prescription.ref,
    setNumber: 2,
    weightKg: 25,
    reps: 10,
    rirActual: 3,
    loggedAt: new Date(),
  })
  await context.setOffline(false)
  await page.reload()
  await expect(page).toHaveURL(new RegExp(`/feedback/${runId}$`))
  const pending = await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("strength-ai-workouts", 1)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () =>
        reject(request.error ?? new Error("Could not open device storage"))
    })
    try {
      return await new Promise<unknown[]>((resolve, reject) => {
        const request = database
          .transaction("outbox", "readonly")
          .objectStore("outbox")
          .getAll()
        request.onsuccess = () => resolve(request.result as unknown[])
        request.onerror = () =>
          reject(request.error ?? new Error("Could not read pending commands"))
      })
    } finally {
      database.close()
    }
  })
  expect(pending).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        command: expect.objectContaining({
          kind: "set",
          data: expect.objectContaining({
            workoutLogId: runId,
            setNumber: 1,
            weightKg: 20,
          }),
        }),
      }),
    ])
  )
  expect(
    database.db
      .select()
      .from(setLog)
      .where(eq(setLog.workoutLogId, runId))
      .all()
  ).toHaveLength(1)
})

test("an offline swap respects the saved time budget and syncs a compatible replacement", async ({
  page,
  context,
}) => {
  const { preview, frontSquat } = seedSwapTimeBudgetWorkout(database.db)
  await page.goto(`/on-demand-workouts/${preview.id}`)
  await expect(page.getByRole("heading", { name: preview.title })).toBeVisible()
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller))
    )
    .toBe(true)
  await context.setOffline(true)
  await page.getByRole("button", { name: "Start workout", exact: true }).click()
  await expect(page).toHaveURL(/\/workout\//)
  const runId = page.url().split("/").at(-1)!
  await page.getByRole("button", { name: "Swap exercise", exact: true }).click()
  await expect(
    page.getByRole("button", { name: /Dumbbell Walking Lunges/ })
  ).toHaveCount(0)
  await page.getByRole("button", { name: /Dumbbell Front Squat/ }).click()
  await expect(
    page.getByRole("heading", { name: frontSquat.name })
  ).toBeVisible()
  await page.reload()
  await expect(
    page.getByRole("heading", { name: frontSquat.name })
  ).toBeVisible()
  await context.setOffline(false)
  await expect(
    page.getByText("All workouts synced.", { exact: true })
  ).toBeVisible()
  expect(
    getWorkoutRunOperation(database.db, runId).exercises[0].exercise.id
  ).toBe(frontSquat.id)
})

test("cold offline launch, durable rest/resume, completion, feedback and tombstone replay", async ({
  page,
  context,
}) => {
  const programBefore = database.db.select().from(plannedExercise).all()
  await page.goto(`/on-demand-workouts/${preview.id}`)
  await expect(
    page.getByRole("heading", { name: "On-demand upper" })
  ).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller))
    )
    .toBe(true)
  await context.setOffline(true)
  await page.close()
  const offline = await context.newPage()
  await offline.goto(`/on-demand-workouts/${preview.id}`)
  await expect(
    offline.getByRole("heading", { name: "On-demand upper" })
  ).toBeVisible()
  await expect(
    offline.getByRole("link", { name: "Regenerate with a tweak" })
  ).toBeDisabled()
  await expect(
    offline.getByRole("combobox", { name: "Replace Barbell Bench Press" })
  ).toBeDisabled()
  await offline
    .getByRole("button", { name: "Start workout", exact: true })
    .click()
  await expect(offline).toHaveURL(/\/workout\//)
  const runId = offline.url().split("/").at(-1)!
  const replacement = preview.swapOptions?.[
    prescriptionId(preview.exercises[0].prescription.ref)
  ]?.find(({ exercise }) => exercise.id !== preview.exercises[0].exercise.id)
  if (!replacement) throw new Error("Missing offline swap fixture.")
  await offline
    .getByRole("button", { name: "Swap exercise", exact: true })
    .click()
  await offline
    .getByRole("button", { name: new RegExp(replacement.exercise.name) })
    .click()
  await expect(
    offline.getByRole("heading", { name: replacement.exercise.name })
  ).toBeVisible()
  await offline.getByRole("button", { name: "Complete Set & Rest" }).click()
  await expect(offline.getByText("Resting", { exact: true })).toBeVisible()
  await offline.reload()
  await expect(offline.getByText("Resting", { exact: true })).toBeVisible()
  await expect(
    offline.getByRole("timer", { name: "Rest time remaining" })
  ).toBeVisible()
  await offline.getByRole("button", { name: "Skip", exact: true }).click()
  await offline
    .getByRole("button", { name: "Complete Workout", exact: true })
    .click()
  await expect(offline).toHaveURL(new RegExp(`/feedback/${runId}$`))
  await expect(
    offline.getByText(/Saved on this device; sync pending/).first()
  ).toBeVisible()
  await expect(
    offline.getByRole("heading", { name: "Session Complete!" })
  ).toBeVisible()
  await expect(
    offline.getByText("Sets Logged", { exact: true }).locator("..")
  ).toContainText("2")
  await offline.getByRole("link", { name: "Log Feedback & Finish" }).click()
  await offline
    .getByRole("textbox", { name: "Training Notes" })
    .fill("Completed offline.")
  await offline.getByRole("button", { name: "Save & Finish" }).click()
  await expect(offline).toHaveURL(/\/on-demand-workouts\/?$/)
  await expect(offline.getByText("1 completed", { exact: true })).toBeVisible()
  // Another device deletes the definition while this device is disconnected.
  deleteOnDemandWorkoutOperation(database.db, preview.id)
  await context.setOffline(false)
  // Reconnecting automatically drains the outbox and hides the retry action.
  await expect(
    offline.getByText("All workouts synced.", { exact: true })
  ).toBeVisible()
  await expect
    .poll(
      () =>
        database.db
          .select()
          .from(workoutLog)
          .where(eq(workoutLog.id, runId))
          .get()?.notes
    )
    .toBe("Completed offline.")
  expect(
    database.db
      .select()
      .from(setLog)
      .where(eq(setLog.workoutLogId, runId))
      .all()
  ).toHaveLength(2)
  expect(
    getWorkoutRunOperation(database.db, runId).exercises[0].exercise.id
  ).toBe(replacement.exercise.id)
  expect(database.db.select().from(plannedExercise).all()).toEqual(
    programBefore
  )
  await offline.reload()
  await expect(
    offline.getByRole("heading", { name: "On-demand workouts", exact: true })
  ).toBeVisible()
  await expect(
    offline.getByText("On-demand upper", { exact: true })
  ).toHaveCount(0)
  expect(
    database.db
      .select()
      .from(setLog)
      .where(eq(setLog.workoutLogId, runId))
      .all()
  ).toHaveLength(2)
})

test("a failed device transaction cannot advance a set or lose the retry", async ({
  page,
}) => {
  await page.goto(`/on-demand-workouts/${preview.id}`)
  await page.getByRole("button", { name: "Start workout", exact: true }).click()
  await expect(
    page.getByRole("button", { name: "Complete Set & Rest" })
  ).toBeVisible()
  await page.evaluate(() => {
    // The test wrapper explicitly applies the original method with its object-store receiver.
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const original = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (
      ...args: Parameters<IDBObjectStore["put"]>
    ) {
      if (this.name === "sets")
        throw new DOMException("Device storage full", "QuotaExceededError")
      return original.apply(this, args)
    }
  })
  await page.getByRole("button", { name: "Complete Set & Rest" }).click()
  await expect(
    page.getByText(/Failed to save set on this device/)
  ).toBeVisible()
  await expect(page.getByText("Resting", { exact: true })).toHaveCount(0)
  await page.reload()
  await expect(page.getByText("Set 1", { exact: false }).first()).toBeVisible()
  await page.getByRole("button", { name: "Complete Set & Rest" }).click()
  await expect(page.getByText("Resting", { exact: true })).toBeVisible()
})

test("a pending local deletion cannot be resurrected by a stale online library page", async ({
  page,
  context,
}) => {
  await page.goto(`/on-demand-workouts/${preview.id}`)
  await expect(
    page.getByRole("heading", { name: "On-demand upper" })
  ).toBeVisible()
  await expect(
    page.getByText("Available offline on this device", { exact: true })
  ).toBeVisible({ timeout: 15_000 })
  await context.setOffline(true)
  await page
    .getByRole("button", { name: "Delete from library", exact: true })
    .click()
  await page
    .getByRole("button", { name: "Delete workout", exact: true })
    .click()
  await expect(page).toHaveURL(/\/on-demand-workouts\/?$/)
  let releaseBlockedSync: (() => void) | undefined
  const blockedSync = new Promise<void>((resolve) => {
    releaseBlockedSync = resolve
  })
  await page.route("**/_serverFn/**", async (route) => {
    if (route.request().method() === "POST") {
      await blockedSync
      await route.abort()
    } else {
      await route.continue()
    }
  })
  const syncStarted = page.waitForRequest(
    (request) =>
      request.method() === "POST" && request.url().includes("/_serverFn/")
  )
  await context.setOffline(false)
  // Reload during an in-flight sync, rather than racing whether it has started.
  await syncStarted
  await page.reload()
  await expect(
    page.getByRole("heading", { name: "On-demand workouts", exact: true })
  ).toBeVisible()
  await expect(page.getByText("On-demand upper", { exact: true })).toHaveCount(
    0
  )
  // The old document's intercepted request was deliberately cancelled by reload.
  await page.unrouteAll({ behavior: "ignoreErrors" })
  releaseBlockedSync?.()
  await expect(
    page.getByText("All workouts synced.", { exact: true })
  ).toBeVisible()
  const { onDemandWorkout } = await import("../lib/schema")
  await expect
    .poll(
      () =>
        database.db
          .select()
          .from(onDemandWorkout)
          .where(eq(onDemandWorkout.id, preview.id))
          .get()?.deletedAt !== null
    )
    .toBe(true)
})
