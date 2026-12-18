import type { Meta, StoryObj } from "@storybook/react-vite"
import { WorkoutEditorHeader } from "./WorkoutEditorHeader"
import "./onDemandWorkoutGenerator.css"
import "./onDemandWorkoutPreview.css"

const meta = {
  title: "On-Demand Workouts/Components/Editor Header",
  component: WorkoutEditorHeader,
  parameters: { layout: "fullscreen" },
  args: { screen: "generator", title: "AI Workout Generator" },
  decorators: [
    (Story, { args }) => (
      <div
        className={
          args.screen === "preview" ? "workout-preview" : "workout-generator"
        }
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof WorkoutEditorHeader>

export default meta
type Story = StoryObj<typeof meta>

export const Generator: Story = {}

export const Preview: Story = {
  args: { screen: "preview", title: "Workout Preview" },
}
