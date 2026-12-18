import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect } from "storybook/test"
import { OnboardingPage } from "./OnboardingPage"

const meta = {
  title: "Onboarding/Pages/Onboarding",
  parameters: { layout: "fullscreen" },
  component: OnboardingPage,
  args: {
    generatePlan: () =>
      Promise.reject(new Error("Could not generate your program. Try again.")),
    saveProfile: () => Promise.reject(new Error("Could not save your setup.")),
  },
} satisfies Meta<typeof OnboardingPage>
export default meta
type Story = StoryObj<typeof meta>
type Play = NonNullable<Story["play"]>

export const Default: Story = {}

const selectStrength: Play = async ({ canvas, userEvent }) => {
  await userEvent.click(
    await canvas.findByRole("button", { name: /^Strength/ })
  )
  await expect(
    canvas.getByRole("button", { name: /^Strength/ })
  ).toHaveAttribute("aria-pressed", "true")
}

export const GoalSelected: Story = { play: selectStrength }

const completeSchedule: Play = async (context) => {
  const { canvas, userEvent } = context
  const next = await canvas.findByRole("button", { name: "Continue" })
  await selectStrength(context)
  await userEvent.click(next)
  await userEvent.click(canvas.getByRole("button", { name: /^Full Gym/ }))
  await userEvent.click(next)
  await userEvent.click(canvas.getByRole("button", { name: /^Intermediate/ }))
  await userEvent.click(next)
  await userEvent.click(canvas.getByRole("button", { name: "4 days" }))
  await userEvent.click(canvas.getByRole("button", { name: "60 min" }))
}

export const ScheduleSelected: Story = { play: completeSchedule }

const enterNotes: Play = async (context) => {
  await completeSchedule(context)
  await context.userEvent.click(
    context.canvas.getByRole("button", { name: "Continue" })
  )
  await context.userEvent.type(
    context.canvas.getByRole("textbox"),
    "Prefer neutral-grip pressing."
  )
}

export const NotesEntered: Story = { play: enterNotes }

export const SaveSetupError: Story = {
  play: async (context) => {
    await enterNotes(context)
    await context.userEvent.click(
      context.canvas.getByRole("button", { name: "Skip for now" })
    )
    await expect(await context.canvas.findByRole("alert")).toHaveTextContent(
      "Could not save your setup."
    )
  },
}

export const GenerationError: Story = {
  play: async (context) => {
    await enterNotes(context)
    await context.userEvent.click(
      context.canvas.getByRole("button", { name: "Build My Program" })
    )
    await expect(await context.canvas.findByRole("alert")).toHaveTextContent(
      "Try again."
    )
  },
}
