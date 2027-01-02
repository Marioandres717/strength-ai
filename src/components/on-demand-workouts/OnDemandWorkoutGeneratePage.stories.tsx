import type { Meta, StoryObj } from "@storybook/react-vite"
import { userEvent, within } from "storybook/test"
import { fn } from "storybook/test"
import { OnDemandWorkoutGenerator } from "./OnDemandWorkoutGenerator"
import { OnDemandRequestStatus } from "./OnDemandRequestStatus"

const meta = {
  title: "On-Demand Workouts/Pages/Generate",
  parameters: { layout: "fullscreen" },
  component: OnDemandWorkoutGenerator,
  args: { onGenerate: fn() },
} satisfies Meta<typeof OnDemandWorkoutGenerator>
export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = {}

export const EffortFromPrompt: Story = {
  args: {
    defaults: {
      timeMinutes: 90,
      equipment: [
        "barbell",
        "dumbbell",
        "bench",
        "rack",
        "cable",
        "bodyweight",
      ],
      experience: "advanced",
      focus: "hypertrophy",
      units: "kg",
    },
    initialPrompt: "Hardcore chest, biceps and abs",
  },
}

export const ProfileDefaults: Story = {
  args: {
    defaults: {
      timeMinutes: 45,
      equipment: ["dumbbell", "bench"],
      experience: "intermediate",
      focus: "hypertrophy",
      units: "lbs",
    },
    initialPrompt: "45 min, upper body with an arms finisher",
  },
}

export const EquipmentCustomization: Story = {
  args: ProfileDefaults.args,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(
      await canvas.findByRole("button", { name: "Minimal" })
    )
    await userEvent.click(canvas.getByRole("button", { name: "Customize (1)" }))
  },
}

export const BandsAndKettlebells: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(
      await canvas.findByRole("button", { name: "Resistance bands" })
    )
    await userEvent.click(canvas.getByRole("button", { name: "Customize (1)" }))
    await userEvent.click(canvas.getByRole("checkbox", { name: "kettlebell" }))
  },
}

export const Regenerate: Story = {
  args: {
    ...ProfileDefaults.args,
    initialEffort: "hard",
    regenerateFromId: "b556b664-d82f-46a3-99fb-4208ee3096b2",
  },
}

const recentRequest = {
  requestId: "db4255a4-daeb-470c-9a38-9b612ccc0e90",
  promptExcerpt: "45 min, upper body with an arms finisher",
  createdAt: "2026-11-18T12:00:00Z",
  onDemandWorkoutId: null,
}
const requestActions = { onCheck: fn(), onSelect: fn(), onRetry: fn() }

export const Generating: Story = {
  args: {
    ...ProfileDefaults.args,
    busy: true,
    children: (
      <OnDemandRequestStatus
        {...requestActions}
        result={{ status: "in_progress", requestId: recentRequest.requestId }}
        recent={[{ ...recentRequest, status: "in_progress" }]}
        busy
        checking={false}
        statusMessage=""
      />
    ),
  },
}

export const SavePending: Story = {
  args: {
    ...ProfileDefaults.args,
    children: (
      <OnDemandRequestStatus
        {...requestActions}
        result={{ status: "save_pending", requestId: recentRequest.requestId }}
        recent={[{ ...recentRequest, status: "save_pending" }]}
        busy={false}
        checking={false}
        statusMessage="Request status checked."
      />
    ),
  },
}
