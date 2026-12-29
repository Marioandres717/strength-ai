import type { Meta, StoryObj } from "@storybook/react-vite"
import { SessionHeader } from "./SessionHeader"
import { TimedHoldView } from "./TimedHoldView"
import {
  fixtureStepIndex,
  holdTarget,
  structuredRun,
  structuredSteps,
} from "./structuredSession.fixture"

const index = fixtureStepIndex("plank", 2)
const step = structuredSteps[index]
const meta = {
  title: "Workout Session/Execution/Timed Hold",
  component: TimedHoldView,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="workout-execution workout-shell flex flex-col">
        <div className="workout-frame mx-auto flex flex-1 flex-col">
          <SessionHeader
            title={structuredRun.title}
            currentExerciseIndex={step.exerciseIndex}
            totalExercises={structuredRun.exercises.length}
            elapsedSeconds={2390}
            totalVolumeKg={0}
            units="kg"
            step={step}
            timed
          />
          <Story />
        </div>
      </div>
    ),
  ],
  args: {
    exercise: structuredRun.exercises[step.exerciseIndex],
    target: holdTarget,
    step,
    exercises: structuredRun.exercises,
    next: structuredSteps[index + 1],
    units: "kg",
    isSubmitting: false,
    onBack: () => undefined,
    onUpdate: () => undefined,
    onCommit: () => undefined,
  },
} satisfies Meta<typeof TimedHoldView>

export default meta
type Story = StoryObj<typeof meta>

export const Ready: Story = {}
export const Running: Story = {
  render: (args) => {
    const now = Date.now()
    return (
      <TimedHoldView
        {...args}
        initialTimer={{
          phase: "running",
          startedAt: now - 27_000,
          deadline: now + 18_000,
        }}
      />
    )
  },
}
export const Completed: Story = {
  args: { initialTimer: { phase: "completed", seconds: 47 } },
}
export const StoppedImmediately: Story = {
  args: { initialTimer: { phase: "completed", seconds: 0 } },
}
