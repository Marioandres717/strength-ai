import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import { OnDemandRequestStatus } from "./OnDemandRequestStatus"

const failedRequest = {
  requestId: "request-1",
  promptExcerpt: "Chest and biceps",
  createdAt: "2026-11-18T12:00:00Z",
  status: "failed",
  onDemandWorkoutId: null,
}

const meta = {
  title: "On-Demand Workouts/Components/Request status",
  component: OnDemandRequestStatus,
  args: {
    result: {
      status: "failed",
      requestId: failedRequest.requestId,
      code: "VALIDATION",
      reason:
        "The workout could not be generated or validated. Start a new request to try again.",
      attemptConsumed: true,
    },
    recent: [
      failedRequest,
      {
        ...failedRequest,
        requestId: "request-2",
        promptExcerpt: "Leg day",
        status: "save_pending",
      },
    ],
    checking: false,
    busy: false,
    statusMessage: "",
    onCheck: fn(),
    onSelect: fn(),
    onRetry: fn(),
  },
} satisfies Meta<typeof OnDemandRequestStatus>
export default meta
type Story = StoryObj<typeof meta>
export const Failed: Story = {}
export const Checked: Story = {
  args: { statusMessage: "Request status checked." },
}
export const SavePending: Story = {
  args: { result: { status: "save_pending", requestId: "request-2" } },
}
export const Checking: Story = {
  args: { checking: true, statusMessage: "Checking request status…" },
}
