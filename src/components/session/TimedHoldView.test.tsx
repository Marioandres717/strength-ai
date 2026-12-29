import { afterEach, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "../../test/utils"
import type { HoldTimer } from "../../lib/holdTimer"
import { TimedHoldView } from "./TimedHoldView"
import {
  fixtureStepIndex,
  holdTarget,
  structuredRun,
  structuredSteps,
} from "./structuredSession.fixture"

afterEach(() => vi.useRealTimers())

it("restarts a subsecond stop at the target and restores its new deadline", () => {
  vi.useFakeTimers()
  const step = structuredSteps[fixtureStepIndex("plank", 2)]
  const onUpdate = vi.fn<(timer: HoldTimer) => void>()
  const onCommit = vi.fn()
  const props = {
    exercise: structuredRun.exercises[step.exerciseIndex],
    exercises: structuredRun.exercises,
    step,
    target: holdTarget,
    isSubmitting: false,
    units: "kg" as const,
    onBack: () => undefined,
    onUpdate,
    onCommit,
  }
  const view = render(<TimedHoldView {...props} />)
  fireEvent.click(screen.getByRole("button", { name: "Start timer" }))
  vi.setSystemTime(Date.now() + 500)
  fireEvent.click(screen.getByRole("button", { name: "Stop timer" }))
  expect(screen.getByRole("button", { name: "Log hold" })).toBeDisabled()
  expect(screen.getByText("Timer stopped")).toBeVisible()
  fireEvent.click(screen.getByRole("button", { name: "Restart timer" }))
  const saved = onUpdate.mock.lastCall?.[0]
  expect(saved).toEqual({
    phase: "running",
    startedAt: Date.now(),
    deadline: Date.now() + 45000,
  })
  view.unmount()
  vi.setSystemTime(Date.now() + 2000)
  render(<TimedHoldView {...props} initialTimer={saved} />)
  expect(screen.getByRole("timer")).toHaveTextContent("00:43")
  expect(onCommit).not.toHaveBeenCalled()
})

it("starts at the lower target, extends, and confirms an exact editable 47-second hold", () => {
  vi.useFakeTimers()
  const onCommit = vi.fn()
  const onUpdate = vi.fn<(timer: HoldTimer) => void>()
  const index = fixtureStepIndex("plank", 2)
  const step = structuredSteps[index]
  const props = {
    exercise: structuredRun.exercises[step.exerciseIndex],
    exercises: structuredRun.exercises,
    step,
    next: structuredSteps[index + 1],
    target: holdTarget,
    isSubmitting: false,
    units: "kg" as const,
    onBack: () => undefined,
    onUpdate,
    onCommit,
  }
  const view = render(<TimedHoldView {...props} />)
  expect(screen.getByText("00:45")).toBeVisible()
  expect(screen.queryByRole("spinbutton", { name: "Weight" })).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Start timer" }))
  fireEvent.click(
    screen.getByRole("button", { name: "Extend hold by 15 seconds" })
  )
  const started = onUpdate.mock.lastCall?.[0]
  view.unmount()
  vi.setSystemTime(Date.now() + 47_000)
  render(<TimedHoldView {...props} initialTimer={started} />)
  expect(screen.getByRole("timer")).toHaveTextContent("00:13")
  fireEvent.click(screen.getByRole("button", { name: "Stop timer" }))
  const actual = screen.getByRole("spinbutton", {
    name: "Hold duration in seconds",
  })
  expect(actual).toHaveValue(47)
  expect(onCommit).not.toHaveBeenCalled()
  fireEvent.click(
    screen.getByRole("button", { name: "Increase hold duration by 5 seconds" })
  )
  expect(actual).toHaveValue(52)
  fireEvent.change(actual, { target: { value: "47" } })
  fireEvent.click(screen.getByRole("button", { name: "Log hold" }))
  expect(onCommit).toHaveBeenCalledExactlyOnceWith(47)
})

it("uses wall-clock time on background expiry and waits for confirmation", () => {
  vi.useFakeTimers()
  const onCommit = vi.fn()
  const step = structuredSteps[fixtureStepIndex("plank", 2)]
  render(
    <TimedHoldView
      exercise={structuredRun.exercises[step.exerciseIndex]}
      exercises={structuredRun.exercises}
      step={step}
      target={holdTarget}
      isSubmitting={false}
      units="kg"
      onBack={() => undefined}
      onUpdate={() => undefined}
      onCommit={onCommit}
    />
  )
  fireEvent.click(screen.getByRole("button", { name: "Start timer" }))
  vi.setSystemTime(Date.now() + 120_000)
  fireEvent(document, new Event("visibilitychange"))
  expect(
    screen.getByRole("spinbutton", { name: "Hold duration in seconds" })
  ).toHaveValue(45)
  expect(onCommit).not.toHaveBeenCalled()
})
