import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "../../test/utils"
import { OnDemandWorkoutGeneratePage } from "./OnDemandWorkoutGeneratePage"

const api = vi.hoisted(() => ({
  list: vi.fn(),
  get: vi.fn(),
  generate: vi.fn(),
  retry: vi.fn(),
}))
vi.mock("../../functions/listOnDemandWorkoutGenerations", () => ({
  listOnDemandWorkoutGenerationsFn: api.list,
}))
vi.mock("../../functions/getOnDemandWorkoutGeneration", () => ({
  getOnDemandWorkoutGenerationFn: api.get,
}))
vi.mock("../../functions/generateOnDemandWorkout", () => ({
  generateOnDemandWorkoutFn: api.generate,
}))
vi.mock("../../functions/retryOnDemandWorkoutSave", () => ({
  retryOnDemandWorkoutSaveFn: api.retry,
}))
vi.mock("../../lib/workoutPersistence", () => ({
  cacheDefinition: vi.fn().mockResolvedValue(undefined),
  retainGenerationRequest: vi.fn().mockResolvedValue(undefined),
}))
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => (
    <a href="#">{children}</a>
  ),
}))

const recent = [
  {
    requestId: "first",
    promptExcerpt: "Chest and biceps",
    createdAt: "2026-11-18T12:00:00Z",
    status: "failed",
    onDemandWorkoutId: null,
  },
  {
    requestId: "second",
    promptExcerpt: "Leg day",
    createdAt: "2026-11-17T12:00:00Z",
    status: "failed",
    onDemandWorkoutId: null,
  },
]
const failed = (requestId: string) => ({
  status: "failed",
  requestId,
  code: "VALIDATION",
  reason: `Failure for ${requestId}`,
  attemptConsumed: true,
})

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  api.list.mockResolvedValue(recent)
  api.get.mockImplementation(({ data }: { data: { requestId: string } }) =>
    Promise.resolve(failed(data.requestId))
  )
  Element.prototype.scrollIntoView = vi.fn()
})

describe("on-demand request status", () => {
  it("submits a preset with the form overrides and shows the saved preview", async () => {
    api.generate.mockResolvedValueOnce({
      status: "saved",
      requestId: "submitted",
      onDemandWorkoutId: "workout-1",
      preview: {},
    })
    render(<OnDemandWorkoutGeneratePage />)
    await screen.findByRole("heading", { name: "Recent requests" })

    fireEvent.click(
      screen.getByRole("button", { name: "40 min DB Upper & Arms" })
    )
    fireEvent.click(screen.getByRole("button", { name: "60 min" }))
    fireEvent.click(screen.getByRole("radio", { name: "Hypertrophy" }))
    fireEvent.click(screen.getByRole("button", { name: "Generate workout" }))

    expect(
      await screen.findByRole("link", { name: "Preview workout" })
    ).toBeVisible()
    const requestId = localStorage.getItem("on-demand-generation-request")
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/)
    expect(api.generate).toHaveBeenCalledWith({
      data: {
        requestId,
        prompt: "40 min, dumbbells only, upper body with an arms finisher",
        timeMinutes: 60,
        equipment: ["dumbbell"],
        experience: "beginner",
        focus: "hypertrophy",
        units: "kg",
      },
    })
  })

  it("selects requests and confirms checking an unchanged status", async () => {
    render(<OnDemandWorkoutGeneratePage />)
    fireEvent.click(
      await screen.findByRole("button", { name: /Chest and biceps/ })
    )
    const details = await screen.findByRole("region", {
      name: "Request details",
    })
    expect(within(details).getByText(/Failure for first/)).toBeInTheDocument()
    expect(within(details).getByText(/Chest and biceps/)).toBeInTheDocument()
    fireEvent.click(
      within(details).getByRole("button", { name: "Check request status" })
    )
    await waitFor(() =>
      expect(within(details).getByRole("status")).toHaveTextContent(
        "Request status checked."
      )
    )
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2))
    fireEvent.click(screen.getByRole("button", { name: /Leg day/ }))
    expect(
      await within(details).findByText(/Failure for second/)
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: /Leg day/ })).toHaveAttribute(
      "aria-pressed",
      "true"
    )
    expect(api.list.mock.calls.length).toBeGreaterThan(1)
  })

  it("shows an error when a recent request cannot be loaded", async () => {
    api.get.mockRejectedValueOnce(new Error("offline"))
    render(<OnDemandWorkoutGeneratePage />)
    fireEvent.click(
      await screen.findByRole("button", { name: /Chest and biceps/ })
    )
    expect(
      await screen.findByText(/Could not check this request/)
    ).toBeInTheDocument()
  })

  it("displays save-pending and in-progress states and preserves their actions", async () => {
    api.get.mockResolvedValueOnce({
      status: "save_pending",
      requestId: "first",
    })
    api.retry.mockResolvedValueOnce({
      status: "in_progress",
      requestId: "first",
    })
    render(<OnDemandWorkoutGeneratePage />)
    fireEvent.click(
      await screen.findByRole("button", { name: /Chest and biceps/ })
    )
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Retry save without generating",
      })
    )
    expect(
      await screen.findByText(/Generating one workout/)
    ).toBeInTheDocument()
    expect(api.retry).toHaveBeenCalledWith({ data: { requestId: "first" } })
  })

  it("offers a preview for a saved request", async () => {
    api.get.mockResolvedValueOnce({
      status: "saved",
      requestId: "first",
      onDemandWorkoutId: "workout-1",
      preview: {},
    })
    render(<OnDemandWorkoutGeneratePage />)
    fireEvent.click(
      await screen.findByRole("button", { name: /Chest and biceps/ })
    )
    expect(
      await screen.findByRole("link", { name: "Preview workout" })
    ).toBeInTheDocument()
  })
})
