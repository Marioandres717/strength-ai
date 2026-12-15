import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import { sessionExercise } from "../../stories/fixtures"
import type { LoggedSet } from "../../stores/sessionStore"
import { ExecutionView } from "./ExecutionView"

const loggedSet = {
  prescriptionRef: { kind: "planned", plannedExerciseId: "press" },
  setNumber: 2,
  weightKg: 80,
  reps: 6,
  rirActual: 2,
  loggedAt: new Date("2026-01-01T12:00:00Z"),
  serverSetLogId: "set-2",
  syncStatus: "saved",
} satisfies LoggedSet

const meta = {
  title: "Workout Session/Components/Execution View",
  component: ExecutionView,
  args: {
    units: "kg",
    exercises: [
      sessionExercise,
      {
        ...sessionExercise,
        exercise: {
          ...sessionExercise.exercise,
          id: "press",
          name: "Bench Press",
          movement: "push",
        },
        prescription: {
          ...sessionExercise.prescription,
          ref: { kind: "planned", plannedExerciseId: "press" },
        },
      },
      {
        ...sessionExercise,
        exercise: {
          ...sessionExercise.exercise,
          id: "row",
          name: "Barbell Row",
          movement: "pull",
        },
        prescription: {
          ...sessionExercise.prescription,
          ref: { kind: "planned", plannedExerciseId: "row" },
        },
      },
    ],
    currentExerciseIndex: 1,
    currentSetNumber: 2,
    restSecondsRemaining: 60,
    restSecondsTotal: 120,
    loggedSets: [loggedSet],
    onLogSet: fn(),
    onAdjustTimer: fn(),
    onSkipRest: fn(),
  },
} satisfies Meta<typeof ExecutionView>
export default meta
type Story = StoryObj<typeof meta>
export const MidSession: Story = {}
export const RestBeforeNextExercise: Story = {
  args: {
    currentExerciseIndex: 0,
    currentSetNumber: 3,
    restSecondsRemaining: 90,
    loggedSets: [
      {
        ...loggedSet,
        prescriptionRef: sessionExercise.prescription.ref,
        setNumber: 3,
      },
    ],
  },
}
export const FinalExercise: Story = {
  args: {
    currentExerciseIndex: 2,
    currentSetNumber: 2,
    restSecondsRemaining: 15,
    loggedSets: [
      {
        ...loggedSet,
        prescriptionRef: { kind: "planned", plannedExerciseId: "row" },
        serverSetLogId: null,
        syncStatus: "failed",
      },
    ],
  },
}
