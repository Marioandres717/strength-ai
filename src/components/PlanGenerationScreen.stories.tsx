import type { Meta, StoryObj } from "@storybook/react-vite"
import { PlanGenerationStatus } from "./PlanGenerationScreen"

const meta = {
  title: "Onboarding/Components/Plan Generation",
  parameters: { layout: "fullscreen" },
  component: PlanGenerationStatus,
  args: { completedCount: 0 },
  decorators: [
    (Story) => (
      <main className="onboarding flex min-h-dvh">
        <Story />
      </main>
    ),
  ],
} satisfies Meta<typeof PlanGenerationStatus>
export default meta
type Story = StoryObj<typeof meta>
export const Generating: Story = { args: { completedCount: 2 } }
export const Complete: Story = { args: { completedCount: 3 } }
