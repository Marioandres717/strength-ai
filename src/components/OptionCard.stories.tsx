import { Dumbbell } from "lucide-react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import { OptionCard } from "./OptionCard"

const meta = {
  title: "Onboarding/Components/Option Card",
  decorators: [
    (Story) => (
      <div className="onboarding w-[min(350px,90vw)] p-4">
        <Story />
      </div>
    ),
  ],
  component: OptionCard,
  args: {
    icon: Dumbbell,
    label: "Strength",
    sublabel:
      "Maximize 1RM output and neural efficiency on core compound lifts.",
    selected: false,
    onSelect: fn(),
  },
} satisfies Meta<typeof OptionCard>
export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = {}
export const Selected: Story = { args: { selected: true } }
