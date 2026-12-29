import type { Meta, StoryObj } from "@storybook/react-vite"
import { WorkoutMetrics } from "./WorkoutMetrics"
import "./workoutCloseout.css"

const meta = {
  title: "Feedback/Components/Workout Metrics",
  component: WorkoutMetrics,
  decorators: [
    (Story) => (
      <div className="workout-closeout w-[min(350px,90vw)] p-4">
        <Story />
      </div>
    ),
  ],
  args: {
    telemetry: {
      volumeKg: 4820,
      setsLogged: 12,
      elapsedSeconds: 2775,
      averageRir: 2.2,
    },
    units: "kg",
  },
} satisfies Meta<typeof WorkoutMetrics>

export default meta
type Story = StoryObj<typeof meta>

export const Grid: Story = {}
export const Compact: Story = { args: { compact: true, units: "lbs" } }
export const WithTimedHolds: Story = {
  args: {
    onDemandSummary: {
      effort: "hard",
      blocks: [{ id: "core", title: "Core circuit", completed: true }],
      exerciseCount: 3,
      totalHoldSeconds: 92,
    },
  },
}
