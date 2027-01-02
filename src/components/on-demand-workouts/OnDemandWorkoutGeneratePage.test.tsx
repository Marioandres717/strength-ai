import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "../../test/utils"
import type {
  GenerateOnDemandWorkoutInput,
  GenerationResult,
} from "../../types/on-demand-workout"
import { OnDemandWorkoutGeneratePage } from "./OnDemandWorkoutGeneratePage"
import { intensePreview } from "./onDemandWorkoutPreview.fixture"

const api = vi.hoisted(() => ({
  list: vi.fn(),
  get: vi.fn(),
  generate:
    vi.fn<
      (input: {
        data: GenerateOnDemandWorkoutInput
      }) => Promise<GenerationResult>
    >(),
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
const failed = (requestId: string): GenerationResult => ({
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
  it("infers effort from the prompt and submits a manual override after later edits", async () => {
    api.generate.mockResolvedValueOnce(failed("submitted"))
    render(<OnDemandWorkoutGeneratePage />)
    await screen.findByRole("heading", { name: "Recent requests" })
    const prompt = screen.getByRole("textbox", {
      name: "What do you want to train?",
    })

    expect(screen.getByRole("radio", { name: "Moderate" })).toBeChecked()
    fireEvent.change(prompt, { target: { value: "Nothing too intense today" } })
    expect(screen.getByRole("radio", { name: "Moderate" })).toBeChecked()
    expect(screen.queryByText("From prompt")).not.toBeInTheDocument()

    fireEvent.change(prompt, { target: { value: "Hardcore legs" } })
    expect(screen.getByRole("radio", { name: "Intense" })).toBeChecked()
    expect(screen.getByText("From prompt")).toBeVisible()

    fireEvent.click(screen.getByRole("radio", { name: "Intense" }))
    fireEvent.change(prompt, { target: { value: "Easy legs with dumbbells" } })
    expect(screen.getByRole("radio", { name: "Intense" })).toBeChecked()
    expect(screen.queryByText("From prompt")).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Generate workout" }))
    await waitFor(() =>
      expect(api.generate.mock.lastCall?.[0].data).toMatchObject({
        prompt: "Easy legs with dumbbells",
        effort: "intense",
      })
    )
  })

  it("preserves saved effort for regeneration and follows explicit effort in the tweak", async () => {
    api.generate.mockResolvedValueOnce(failed("submitted"))
    render(
      <OnDemandWorkoutGeneratePage
        initialPrompt="Easy leg day"
        initialEffort="hard"
        regenerateFromId="b556b664-d82f-46a3-99fb-4208ee3096b2"
      />
    )
    await screen.findByRole("heading", { name: "Recent requests" })
    expect(screen.getByRole("radio", { name: "Hard" })).toBeChecked()

    fireEvent.change(
      screen.getByRole("textbox", { name: "What do you want to train?" }),
      {
        target: { value: "Hardcore legs with dumbbells" },
      }
    )
    expect(screen.getByRole("radio", { name: "Hard" })).toBeChecked()

    fireEvent.change(
      screen.getByRole("textbox", { name: "What should change?" }),
      {
        target: { value: "Make it moderate" },
      }
    )
    expect(screen.getByRole("radio", { name: "Moderate" })).toBeChecked()
    expect(screen.getByText("From tweak")).toBeVisible()

    fireEvent.click(screen.getByRole("button", { name: "Generate workout" }))
    await waitFor(() =>
      expect(api.generate.mock.lastCall?.[0].data).toMatchObject({
        regenerateFromId: "b556b664-d82f-46a3-99fb-4208ee3096b2",
        tweak: "Make it moderate",
      })
    )
    expect(api.generate.mock.lastCall?.[0].data).not.toHaveProperty("effort")
  })

  it("submits a preset with the form overrides and shows the saved preview", async () => {
    api.generate.mockResolvedValueOnce({
      status: "saved",
      requestId: "submitted",
      onDemandWorkoutId: "workout-1",
      preview: intensePreview,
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

  it("offers home presets and individual gym machines", async () => {
    render(<OnDemandWorkoutGeneratePage />)
    await screen.findByRole("heading", { name: "Recent requests" })
    const button = (name: string) => screen.getByRole("button", { name })
    fireEvent.change(
      screen.getByRole("textbox", { name: "What do you want to train?" }),
      { target: { value: "Kettlebells only" } }
    )
    expect(button("Kettlebells")).toHaveAttribute("aria-pressed", "true")
    fireEvent.click(button("Resistance bands"))
    fireEvent.click(button("Customize (1)"))
    expect(
      screen.getByRole("checkbox", { name: "resistance band" })
    ).toBeChecked()
    fireEvent.click(button("Full Gym"))
    expect(
      screen.getByRole("checkbox", { name: "smith machine" })
    ).toBeChecked()
    fireEvent.click(button("Bodyweight"))
    expect(button("Customize (0)")).toBeVisible()
  })

  it("customizes the Minimal preset and retains manual equipment across prompt edits", async () => {
    render(<OnDemandWorkoutGeneratePage />)
    await screen.findByRole("heading", { name: "Recent requests" })
    const preset = screen.getByRole("button", { name: "Minimal" })
    fireEvent.click(preset)
    expect(preset).toHaveAttribute("aria-pressed", "true")
    expect(
      screen.queryByRole("checkbox", { name: "pull-up bar" })
    ).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Customize (1)" }))
    expect(screen.getByRole("checkbox", { name: "pull-up bar" })).toBeChecked()
    fireEvent.click(screen.getByRole("checkbox", { name: "bench" }))
    expect(preset).toHaveAttribute("aria-pressed", "false")
    fireEvent.click(screen.getByRole("button", { name: "Customize (2)" }))
    fireEvent.change(
      screen.getByRole("textbox", { name: "What do you want to train?" }),
      {
        target: { value: "30 min, dumbbells only, upper body" },
      }
    )
    fireEvent.click(screen.getByRole("button", { name: "Generate workout" }))
    await waitFor(() =>
      expect(api.generate.mock.lastCall?.[0].data.equipment).toEqual([
        "pull-up bar",
        "bench",
      ])
    )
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
