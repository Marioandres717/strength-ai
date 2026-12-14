import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect } from "storybook/test"
import { profile, program, session } from "../stories/fixtures"
import { DashboardPage } from "./DashboardPage"
const meta = {
  title: "Dashboard/Pages/Dashboard",
  parameters: { layout: "fullscreen" },
  component: DashboardPage,
  args: {
    data: {
      kind: "active",
      profile,
      program,
      currentWeek: 1,
      sessionsThisWeek: [session],
      nextSession: session,
    },
  },
} satisfies Meta<typeof DashboardPage>
export default meta
type Story = StoryObj<typeof meta>
export const ActiveProgram: Story = {}
export const NoProgram: Story = {
  args: {
    data: { kind: "no_program", profile },
    generatePlan: () => Promise.reject(new Error("Generation failed")),
  },
}

export const BuildingFirstProgram: Story = {
  args: {
    ...NoProgram.args,
    generatePlan: () => new Promise<never>(() => undefined),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Build a 4-Week Plan" })
    )
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Building your program"
    )
  },
}

export const FirstProgramError: Story = {
  args: NoProgram.args,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Build a 4-Week Plan" })
    )
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Try again."
    )
  },
}
