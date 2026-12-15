import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import type { OnDemandWorkoutPreview } from "../../types/on-demand-workout"
import { sessionExercise } from "../../stories/fixtures"
import { OfflineAvailabilityMessage } from "../OfflineWorkoutAvailability"
import { OnDemandWorkoutPreviewView } from "./OnDemandWorkoutPreviewView"

const press = {
  ...sessionExercise,
  exercise: {
    ...sessionExercise.exercise,
    name: "Incline Dumbbell Bench Press",
    primaryMuscles: ["Chest", "Triceps"],
    equipment: ["dumbbell", "bench"],
  },
  prescription: {
    ...sessionExercise.prescription,
    ref: { kind: "on_demand_workout", onDemandWorkoutExerciseId: "press" },
    sets: 4,
    repRange: "8–10",
    loadKg: 28,
    loadBasis: "history",
    loadHistoryAt: "2026-11-15T12:00:00Z",
    coachNote: "Lower the dumbbells under control and keep your feet planted.",
  },
} satisfies OnDemandWorkoutPreview["exercises"][number]

const row = {
  exercise: {
    id: "dumbbell-row",
    name: "Single-Arm Dumbbell Row",
    movement: "pull",
    primaryMuscles: ["Back", "Biceps"],
    equipment: ["dumbbell", "bench"],
  },
  prescription: {
    ...press.prescription,
    ref: { kind: "on_demand_workout", onDemandWorkoutExerciseId: "row" },
    orderIndex: 1,
    sets: 3,
    repRange: "10–12",
    loadKg: 24,
    loadBasis: "conservative_estimate",
    loadHistoryAt: null,
    coachNote: "Drive your elbow toward your hip and keep your torso steady.",
  },
  priorPerformance: null,
} satisfies OnDemandWorkoutPreview["exercises"][number]

const preview: OnDemandWorkoutPreview = {
  id: "d063caaf-06d8-4786-8993-6f3d437cc5a5",
  revisionId: "9b4fee84-7106-49b6-8451-ac83d76d3829",
  revisionNumber: 1,
  title: "Upper Body & Arms",
  prompt: "A short upper body workout with dumbbells and a bench",
  focus: "mixed",
  constraints: {
    timeMinutes: 45,
    equipment: ["dumbbell", "bench"],
    focus: "mixed",
    energy: 4,
    soreness: "Mild shoulder soreness",
  },
  reasoning:
    "Pair incline pressing with a supported row to train your chest and back. Keep two reps in reserve on each set.",
  editKind: "generated",
  estimatedDurationSeconds: 2400,
  createdAt: "2026-11-18T12:00:00Z",
  units: "kg",
  exercises: [press, row],
  alternatives: {
    press: [
      { ...press.exercise, id: "floor-press", name: "Dumbbell Floor Press" },
    ],
  },
  snapshot: {
    version: 1,
    revisionId: "9b4fee84-7106-49b6-8451-ac83d76d3829",
    title: "Upper Body & Arms",
    units: "kg",
    loadPolicyVersion: 1,
    exercises: [],
  },
}

const meta = {
  title: "On-Demand Workouts/Pages/Preview",
  parameters: { layout: "fullscreen" },
  component: OnDemandWorkoutPreviewView,
  args: {
    preview,
    online: true,
    offlineAvailability: <OfflineAvailabilityMessage ready />,
    onEdit: fn(),
    onStart: fn(),
    onDelete: fn(),
  },
} satisfies Meta<typeof OnDemandWorkoutPreviewView>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Edited: Story = {
  args: {
    preview: {
      ...preview,
      revisionNumber: 2,
      editKind: "preview_edit",
      exercises: [press],
    },
  },
}

export const OfflineResume: Story = {
  args: { online: false, resume: "cached-workout-run" },
}
