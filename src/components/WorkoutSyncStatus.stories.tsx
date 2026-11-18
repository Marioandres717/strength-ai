import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import { WorkoutSyncMessage } from "./WorkoutSyncStatus"

const meta = {
  title: "Shared Components/Workout Sync Status",
  component: WorkoutSyncMessage,
  args: { status: "synced", updateWaiting: false, onRetry: fn() },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof WorkoutSyncMessage>
export default meta
type Story = StoryObj<typeof meta>
export const Synced: Story = {}
export const Pending: Story = {
  args: { status: "pending" },
}
export const Conflict: Story = {
  args: {
    status: "conflict",
  },
}
export const StorageUnavailable: Story = {
  args: { status: "unavailable" },
}
export const UpdateReady: Story = { args: { updateWaiting: true } }
export const Retrying: Story = { args: { status: "pending", retrying: true } }
