import type { Meta, StoryObj } from "@storybook/react-vite"
import { StepIndicator } from "./StepIndicator"

const meta = {
  title: "Onboarding/Components/Step Indicator",
  decorators: [
    (Story) => (
      <div className="onboarding w-[min(350px,90vw)] p-4">
        <Story />
      </div>
    ),
  ],
  component: StepIndicator,
  args: { current: 2 },
} satisfies Meta<typeof StepIndicator>
export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = {}
