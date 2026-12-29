import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import { OfflineAvailabilityMessage } from "../OfflineWorkoutAvailability"
import { OnDemandWorkoutPreviewView } from "./OnDemandWorkoutPreviewView"
import {
  adjustedPreview,
  intensePreview,
  legacyPreview,
  moderatePreview,
} from "./onDemandWorkoutPreview.fixture"

const meta = {
  title: "On-Demand Workouts/Pages/Preview",
  parameters: { layout: "fullscreen" },
  component: OnDemandWorkoutPreviewView,
  args: {
    preview: intensePreview,
    online: true,
    offlineAvailability: <OfflineAvailabilityMessage ready />,
    onEdit: fn(),
    onStart: fn(),
    onDelete: fn(),
  },
} satisfies Meta<typeof OnDemandWorkoutPreviewView>

export default meta
type Story = StoryObj<typeof meta>

export const Intense: Story = {}
export const Moderate: Story = { args: { preview: moderatePreview } }
export const ReadinessAdjusted: Story = { args: { preview: adjustedPreview } }
export const Legacy: Story = { args: { preview: legacyPreview } }
export const Edited: Story = {
  args: {
    preview: {
      ...moderatePreview,
      revisionNumber: 2,
      editKind: "preview_edit",
    },
  },
}
export const OfflineResume: Story = {
  args: { online: false, resume: "cached-workout-run" },
}
