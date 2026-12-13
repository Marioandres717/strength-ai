import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import { ChipButton } from "./ChipButton"

const meta = {
  title: "Onboarding/Components/Chip Button",
  decorators: [
    (Story) => (
      <div className="onboarding w-[min(350px,90vw)] p-4">
        <Story />
      </div>
    ),
  ],
  component: ChipButton,
  args: {
    label: "60",
    sublabel: "min",
    badge: "popular",
    selected: false,
    onSelect: fn(),
  },
} satisfies Meta<typeof ChipButton>
export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = {}
export const Selected: Story = { args: { selected: true } }
