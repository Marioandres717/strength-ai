import type { Meta, StoryObj } from "@storybook/react-vite"
import { CalendarDays, Sparkles } from "lucide-react"
import { expect } from "storybook/test"
import { ProgramDisclosure } from "./ProgramDisclosure"

const meta = {
  title: "Training Plan/Components/Program Disclosure",
  component: ProgramDisclosure,
  args: {
    label: "AI Rationale",
    icon: Sparkles,
    className: "w-[min(22rem,90vw)]",
    children: (
      <p className="text-secondary-text px-4 pb-4 text-sm">
        Build strength with a steady increase in training load.
      </p>
    ),
  },
} satisfies Meta<typeof ProgramDisclosure>

export default meta
type Story = StoryObj<typeof meta>

export const Collapsed: Story = {}

export const Expanded: Story = {
  args: { open: true, accented: true, label: "AI Program Rationale" },
}

export const Toggle: Story = {
  args: { label: "Workout Schedule", icon: CalendarDays },
  play: async ({ canvas, userEvent }) => {
    const summary = await canvas.findByText("Workout Schedule")
    await userEvent.click(summary)
    await expect(summary.closest("details")).toHaveAttribute("open")
    await userEvent.click(summary)
    await expect(summary.closest("details")).not.toHaveAttribute("open")
  },
}
