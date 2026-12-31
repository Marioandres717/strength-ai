import type { Meta, StoryObj } from "@storybook/react-vite"
import { userEvent, within } from "storybook/test"
import { run, sessionExercise } from "../../stories/fixtures"
import { prescriptionId } from "../../types/session"
import { SessionPage } from "./SessionPage"
import {
  fixtureSetsBefore,
  fixtureStepIndex,
  structuredRun,
} from "./structuredSession.fixture"
const persistedSet = {
  setLogId: "set-1",
  prescriptionRef: sessionExercise.prescription.ref,
  setNumber: 1,
  weightKg: 80,
  reps: 6,
  rirActual: 2,
  loggedAt: new Date("2026-01-01T12:00:00Z"),
}
const meta = {
  title: "Workout Session/Pages/Session",
  parameters: { layout: "fullscreen" },
  component: SessionPage,
  args: {
    loaderData: run,
    persistence: {
      prepare: (run) => Promise.resolve({ ...run, startedAt: new Date() }),
      commit: () => Promise.resolve("set-1"),
      complete: () => Promise.resolve({ workoutLogId: "workout-1" }),
      updateRest: () => Promise.resolve(),
    },
  },
} satisfies Meta<typeof SessionPage>
export default meta
type Story = StoryObj<typeof meta>
export const Executing: Story = {}
export const OnDemandSuperset: Story = {
  args: {
    loaderData: {
      ...structuredRun,
      persistedSets: fixtureSetsBefore(fixtureStepIndex("pushups", 2)),
    },
  },
}
export const Resting: Story = {
  args: {
    persistence: {
      ...meta.args.persistence,
      prepare: (run) =>
        Promise.resolve({
          ...run,
          startedAt: new Date(),
          persistedSets: [persistedSet],
          restDeadline: Date.now() + 120_000,
          restSeconds: 120,
        }),
    },
  },
}
const replacement = {
  ...sessionExercise,
  exercise: {
    ...sessionExercise.exercise,
    id: "front-squat",
    name: "Front Squat",
  },
  prescription: { ...sessionExercise.prescription, loadKg: 40 },
}
export const SwappingExercise: Story = {
  args: {
    loaderData: {
      ...run,
      swapOptions: {
        [prescriptionId(sessionExercise.prescription.ref)]: [replacement],
      },
    },
    persistence: {
      ...meta.args.persistence,
      swap: () => Promise.resolve(replacement),
    },
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      await within(canvasElement).findByRole("button", {
        name: "Swap exercise",
      })
    )
  },
}
export const Complete: Story = {
  args: {
    loaderData: {
      ...run,
      persistedSets: [
        persistedSet,
        { ...persistedSet, setLogId: "set-2", setNumber: 2 },
        { ...persistedSet, setLogId: "set-3", setNumber: 3 },
      ],
    },
    persistence: {
      ...meta.args.persistence,
      complete: () => new Promise(() => undefined),
    },
  },
}
