import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect } from "storybook/test"
import { profile, program, session } from "../stories/fixtures"
import { DashboardPage } from "./DashboardPage"

const startedAt = new Date("2024-01-02T12:00:00Z")
const completed = {
  ...session,
  template: {
    ...session.template,
    id: "completed",
    dayLabel: "Lower Strength",
  },
  workoutLog: {
    id: "workout-completed",
    sessionTemplateId: "completed",
    startedAt,
    completedAt: new Date("2024-01-02T12:55:00Z"),
    createdAt: startedAt,
    fatigueRating: null,
    notes: null,
    onDemandWorkoutRevisionId: null,
    runSnapshot: null,
    userId: null,
  },
}
const upcoming = {
  ...session,
  template: { ...session.template, id: "upcoming", dayLabel: "Full Body" },
}
const meta = {
  title: "Dashboard/Pages/Dashboard",
  parameters: { layout: "fullscreen", appPath: "/" },
  component: DashboardPage,
  args: {
    data: {
      kind: "active",
      profile,
      program,
      currentWeek: 1,
      sessionsThisWeek: [completed, session, upcoming],
      nextSession: session,
    },
  },
} satisfies Meta<typeof DashboardPage>
export default meta
type Story = StoryObj<typeof meta>
export const ActiveProgram: Story = {}
export const WeekComplete: Story = {
  args: {
    data: {
      kind: "active",
      profile,
      program,
      currentWeek: 1,
      sessionsThisWeek: [completed],
      nextSession: null,
    },
  },
}
export const EmptyWeek: Story = {
  args: {
    data: {
      kind: "active",
      profile,
      program,
      currentWeek: 1,
      sessionsThisWeek: [],
      nextSession: null,
    },
  },
}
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
      await canvas.findByRole("button", { name: "Build a 4-Week Plan" })
    )
    await expect(
      await canvas.findByRole("heading", { name: "Building your program..." })
    ).toBeVisible()
  },
}

export const FirstProgramError: Story = {
  args: NoProgram.args,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      await canvas.findByRole("button", { name: "Build a 4-Week Plan" })
    )
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Try again."
    )
  },
}
