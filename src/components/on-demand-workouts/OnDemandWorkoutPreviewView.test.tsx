import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "../../test/utils"
import { prescriptionId } from "../../types/session"
import type { OnDemandWorkoutPreview } from "../../types/on-demand-workout"
import { OnDemandWorkoutPreviewView } from "./OnDemandWorkoutPreviewView"
import {
  adjustedPreview,
  intensePreview,
  legacyPreview,
} from "./onDemandWorkoutPreview.fixture"

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    disabled,
  }: {
    children: ReactNode
    disabled?: boolean
  }) => (
    <a href="#" aria-disabled={disabled}>
      {children}
    </a>
  ),
}))

function showPreview(preview: OnDemandWorkoutPreview, online = true) {
  const onEdit = vi.fn()
  const onStart = vi.fn()
  render(
    <OnDemandWorkoutPreviewView
      preview={preview}
      online={online}
      offlineAvailability="Ready offline"
      onEdit={onEdit}
      onStart={onStart}
      onDelete={vi.fn()}
    />
  )
  return { onEdit, onStart }
}

describe("on-demand workout preview", () => {
  it("uses stored block and station order, and shows target and recovery details", () => {
    showPreview({
      ...intensePreview,
      blocks: [...(intensePreview.blocks ?? [])].reverse(),
    })
    const movementList = screen.getByRole("region", {
      name: "Planned Movements",
    })
    expect(
      within(movementList)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent)
    ).toEqual(["Heavy opening", "Back and biceps", "Core", "Biceps"])
    expect(within(movementList).getByText("B1")).toBeVisible()
    expect(within(movementList).getByText("C3")).toBeVisible()
    expect(within(movementList).getByText("Finisher")).toBeVisible()
    expect(within(movementList).getByText(/75s round recovery/)).toBeVisible()
    expect(within(movementList).getByText(/15s transition/)).toBeVisible()
    expect(within(movementList).getByText(/150s rest/)).toBeVisible()
    expect(within(movementList).getByText(/reps per side/)).toBeVisible()
    const plank = within(movementList).getByText(/45–60s hold/)
    expect(plank).toBeVisible()
    expect(plank).not.toHaveTextContent("RIR")
    expect(screen.getByText("61 min estimate")).toBeVisible()
    expect(screen.getByText("22 sets")).toBeVisible()
  })

  it("offers only same-measurement swaps and edits the selected prescription", () => {
    const plank = intensePreview.exercises.find(
      ({ exercise }) => exercise.id === "plank"
    )
    if (!plank) throw new Error("The fixture requires a plank.")
    const id = prescriptionId(plank.prescription.ref)
    const { onEdit, onStart } = showPreview({
      ...intensePreview,
      alternatives: {
        ...intensePreview.alternatives,
        [id]: [
          ...intensePreview.alternatives[id],
          {
            ...plank.exercise,
            id: "crunch",
            name: "Crunch",
            measurement: "reps",
          },
        ],
      },
    })
    fireEvent.click(screen.getByLabelText("Options for Plank"))
    const swap = screen.getByRole("combobox", { name: "Replace Plank" })
    expect(
      within(swap).getByRole("option", { name: "Side Plank" })
    ).toBeVisible()
    expect(
      within(swap).queryByRole("option", { name: "Crunch" })
    ).not.toBeInTheDocument()
    expect(
      screen.getByText("Squeeze your glutes and keep your ribs down.")
    ).toBeVisible()
    fireEvent.change(swap, { target: { value: "side-plank" } })
    expect(onEdit).toHaveBeenCalledWith(id, "side-plank")
    fireEvent.click(screen.getByRole("button", { name: "Remove Plank" }))
    expect(onEdit).toHaveBeenLastCalledWith(id)
    fireEvent.click(screen.getByRole("button", { name: "Start workout" }))
    expect(onStart).toHaveBeenCalledOnce()
  })

  it("shows the saved readiness rationale without replacing the requested effort", () => {
    showPreview(adjustedPreview)
    expect(screen.getByText("Intense")).toBeVisible()
    expect(screen.getByText("Energy 2/5")).toBeVisible()
    expect(screen.getByText("Adjusted")).toBeVisible()
    expect(screen.getByText(adjustedPreview.reasoning)).toBeVisible()
  })

  it("keeps a cached legacy workout startable and disables online editing", () => {
    const { onStart } = showPreview(
      { ...legacyPreview, exercises: legacyPreview.exercises.slice(0, 1) },
      false
    )
    expect(screen.getByText("1 block · Straight sets")).toBeVisible()
    expect(
      screen.getByRole("combobox", { name: "Replace Barbell Bench Press" })
    ).toBeDisabled()
    expect(
      screen.getByRole("button", { name: "Remove Barbell Bench Press" })
    ).toBeDisabled()
    expect(
      screen.getByRole("link", { name: "Regenerate with a tweak" })
    ).toHaveAttribute("aria-disabled", "true")
    fireEvent.click(screen.getByRole("button", { name: "Start workout" }))
    expect(onStart).toHaveBeenCalledOnce()
  })
})
