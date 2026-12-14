import { E2E_IDS, E2E_VISUAL_TIMESTAMP } from "./fixtures/database"
import { expect, test } from "./fixtures/test"

test.beforeEach(({ isMobile }) => {
  test.skip(!isMobile)
  test.skip(process.platform !== "linux", "Visual baselines are Linux-only")
})

test("dashboard @visual", async ({ page }) => {
  await page.goto("/")
  await expect(
    page.getByRole("heading", { name: "Focused Strength Block" })
  ).toBeVisible()
  await expect(page).toHaveScreenshot("dashboard.png", { fullPage: true })
})

test.describe("workout states", () => {
  // Keep the service-worker update notice out of the steady workout captures.
  test.use({ scenario: "visual-workout", serviceWorkers: "block" })

  test.beforeEach(async ({ page }) => {
    // Freeze elapsed/rest calculations while letting hydration timers run.
    await page.clock.setFixedTime(new Date(E2E_VISUAL_TIMESTAMP))
  })

  test("active set @visual", async ({ page }) => {
    await page.goto(`/session/${E2E_IDS.currentSession}`)
    await expect(
      page.getByRole("heading", { name: "Barbell Bench Press" })
    ).toBeVisible()
    await expect(
      page.getByText("All workouts synced.", { exact: true })
    ).toBeVisible()
    await expect(page.getByText("00:00", { exact: true })).toBeVisible()
    await expect(page).toHaveScreenshot("active-set.png", { fullPage: true })
  })

  test("rest timer @visual", async ({ page }) => {
    await page.goto(`/session/${E2E_IDS.currentSession}`)
    await page.getByRole("button", { name: "Complete Set & Rest" }).click()
    await expect(
      page.getByRole("timer", { name: "Rest time remaining" })
    ).toHaveText("01:30")
    await expect(
      page.getByRole("heading", { name: "Set 1 Logged" })
    ).toBeVisible()
    await expect(
      page.getByRole("heading", { name: "Upcoming Set 2" })
    ).toBeVisible()
    await expect(page.getByRole("button", { name: "Log Set 2" })).toBeVisible()
    await expect(
      page.getByText("All workouts synced.", { exact: true })
    ).toBeVisible()
    await expect(page.getByText("Some sets are still syncing…")).toHaveCount(0)
    await expect(page.getByText("00:00", { exact: true })).toBeVisible()
    await expect(page).toHaveScreenshot("rest-timer.png", { fullPage: true })
  })
})

test.describe("completed workout", () => {
  test.use({ scenario: "completed-workout" })

  test("feedback @visual", async ({ page }) => {
    await page.goto(`/feedback/${E2E_IDS.completedWorkout}`)
    await expect(
      page.getByRole("heading", { name: "Session Logged" })
    ).toBeVisible()
    await expect(page).toHaveScreenshot("feedback.png", { fullPage: true })
  })
})
