import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect } from "storybook/test"
import { profile, program, session } from "../stories/fixtures"
import { PlanPage } from "./PlanPage"
const meta = {
  title: "Training Plan/Pages/Plan",
  parameters: { layout: "fullscreen", appPath: "/plan" },
  component: PlanPage,
  args: {
    data: {
      kind: "active",
      profile,
      program,
      currentWeek: 1,
      sessionsByWeek: { 1: [session] },
    },
  },
} satisfies Meta<typeof PlanPage>
export default meta
type Story = StoryObj<typeof meta>
export const ActivePlan: Story = {
  play: async ({ canvas }) => {
    const current = await canvas.findByRole("tab", {
      name: "Week 1",
      selected: true,
    })
    await expect(current).toHaveStyle({ backgroundColor: "rgb(0, 229, 190)" })
  },
}
export const EmptyWeek: Story = {
  args: {
    data: {
      kind: "active",
      profile,
      program,
      currentWeek: 2,
      sessionsByWeek: { 1: [session] },
    },
  },
}
