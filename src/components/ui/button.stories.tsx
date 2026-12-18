import type { Meta, StoryObj } from "@storybook/react-vite"
import { ArrowLeft } from "lucide-react"
import { expect } from "storybook/test"
import { Button } from "./button"

const meta = {
  title: "UI Primitives/Button",
  component: Button,
  args: { children: "Start workout" },
} satisfies Meta<typeof Button>
export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = {}
export const Secondary: Story = { args: { variant: "secondary" } }
export const Disabled: Story = { args: { disabled: true } }
export const Destructive: Story = {
  args: { variant: "destructive", children: "Delete workout" },
}
export const Outline: Story = { args: { variant: "outline" } }
export const Ghost: Story = { args: { variant: "ghost" } }
export const Link: Story = { args: { variant: "link" } }
export const Large: Story = { args: { size: "lg" } }
export const MintAction: Story = {
  args: { variant: "mint", size: "lg" },
  play: async ({ canvas }) => {
    const button = await canvas.findByRole("button", { name: "Start workout" })
    await expect(button).toHaveStyle({ backgroundColor: "rgb(0, 229, 190)" })
  },
}
export const TouchIcon: Story = {
  args: {
    variant: "secondary",
    size: "icon-touch",
    "aria-label": "Back to workouts",
    children: <ArrowLeft aria-hidden="true" />,
  },
}
