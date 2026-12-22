import type { Meta, StoryObj } from "@storybook/react-vite"
import { FeedbackPage } from "./FeedbackPage"

const meta = {
  title: "Feedback/Pages/Feedback",
  parameters: { layout: "fullscreen" },
  component: FeedbackPage,
  args: {
    workoutLogId: "workout-1",
    sessionName: "Strength Foundation · Lower Body",
    telemetry: {
      volumeKg: 4820,
      setsLogged: 12,
      elapsedSeconds: 2775,
      averageRir: 2.2,
    },
    units: "kg",
    returnTo: "/",
    onSave: () => Promise.resolve(),
  },
} satisfies Meta<typeof FeedbackPage>
export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = {}

export const PendingSync: Story = {
  args: { pendingSync: true, returnTo: "/on-demand-workouts" },
}

export const SaveFailed: Story = {
  args: {
    onSave: () => Promise.reject(new Error("Feedback did not reach storage.")),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Save & Finish" })
    )
    await canvas.findByRole("alert")
  },
}
