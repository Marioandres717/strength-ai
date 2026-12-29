import type { Meta, StoryObj } from "@storybook/react-vite"
import { WorkoutCompletePage } from "./WorkoutCompletePage"

const meta = {
  title: "Feedback/Pages/Workout Complete",
  parameters: { layout: "fullscreen" },
  component: WorkoutCompletePage,
  args: {
    workoutLogId: "workout-1",
    sessionName: "Strength Foundation · Lower Body",
    units: "kg",
    telemetry: {
      volumeKg: 4820,
      setsLogged: 12,
      elapsedSeconds: 2775,
      averageRir: 2.2,
    },
    progressionChanges: [
      {
        plannedExerciseId: "planned-squat",
        exerciseName: "Back Squat",
        oldLoadKg: 100,
        newLoadKg: 102.5,
        reason: "Hit the top of the rep range at the target RIR.",
      },
    ],
  },
} satisfies Meta<typeof WorkoutCompletePage>

export default meta
type Story = StoryObj<typeof meta>

export const WithProgression: Story = {}

export const PendingSync: Story = {
  args: {
    sessionName: "Lower Body Strength",
    progressionChanges: [],
    returnTo: "/on-demand-workouts",
    pendingSync: true,
  },
}

export const OnDemandComplete: Story = {
  args: {
    sessionName: "Chest, Biceps & Core",
    returnTo: "/on-demand-workouts",
    progressionChanges: [],
    telemetry: {
      volumeKg: 5520,
      setsLogged: 38,
      elapsedSeconds: 4560,
      averageRir: 1.8,
    },
    onDemandSummary: {
      effort: "intense",
      exerciseCount: 12,
      totalHoldSeconds: 152,
      blocks: [
        { id: "press", title: "Heavy presses", completed: true },
        { id: "chest", title: "Chest superset", completed: true },
        { id: "arms", title: "Arms superset", completed: true },
        { id: "biceps", title: "Biceps finisher", completed: true },
        { id: "core", title: "Core circuit", completed: true },
      ],
    },
  },
}
