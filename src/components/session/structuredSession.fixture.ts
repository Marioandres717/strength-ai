import { buildSessionSequence } from "../../../lib/workoutSequence"
import type { SessionExercise, SessionRun } from "../../types/session"
import type { WorkoutBlock } from "../../types/workout-blocks"
import type { LoggedSet } from "../../stores/sessionStore"

const rows = [
  ["bench", "Barbell bench press", 80],
  ["incline", "Incline dumbbell press", 30],
  ["pushups", "Push-ups", 0],
  ["fly", "Pec deck fly", 40],
  ["barbell-curl", "Barbell curl", 25],
  ["incline-curl", "Incline dumbbell curl", 10],
  ["hammer", "Hammer curl", 15],
  ["cable-curl", "Cable curl", 15],
  ["knees", "Hanging knee raise", 0],
  ["crunch", "Cable crunch", 20],
  ["reverse", "Reverse crunch", 0],
  ["plank", "Plank", 0],
] as const

export const holdTarget = {
  kind: "duration",
  minSeconds: 45,
  maxSeconds: 60,
} as const

const exercises = rows.map(
  ([id, name, weight], index): SessionExercise => ({
    exercise: {
      id,
      name,
      movement: index < 3 ? "push" : "isolation",
      primaryMuscles: [index < 4 ? "chest" : index < 8 ? "biceps" : "abs"],
      equipment: weight ? ["gym"] : [],
      measurement: id === "plank" ? "duration" : "reps",
    },
    prescription: {
      ref: {
        kind: "on_demand_workout",
        onDemandWorkoutExerciseId: `prescription-${id}`,
      },
      orderIndex: index,
      loadKg: weight,
      sets: index < 2 ? 4 : 3,
      loadBasis: weight ? "conservative_estimate" : "bodyweight",
      repRange: index < 2 ? "6-8" : "12-15",
      rirTarget: index < 2 ? 2 : 1,
      restSeconds: index < 2 ? 120 : 60,
      target: id === "plank" ? holdTarget : undefined,
      coachNote:
        id === "plank"
          ? "Brace your core and keep breathing."
          : id === "fly" || id === "cable-curl"
            ? "Keep elbows still and squeeze at the top."
            : "Keep your trunk braced and control the lowering phase.",
    },
    priorPerformance: null,
  })
)

const blocks: WorkoutBlock[] = [
  {
    id: "presses",
    orderIndex: 0,
    title: "Heavy presses",
    purpose: "primary",
    format: "straight",
    exerciseIds: ["bench", "incline"],
    rounds: 1,
    transitionSeconds: 60,
    recoverySeconds: 120,
  },
  {
    id: "chest",
    orderIndex: 1,
    title: "Chest superset",
    purpose: "accessory",
    format: "superset",
    exerciseIds: ["pushups", "fly"],
    rounds: 3,
    transitionSeconds: 0,
    recoverySeconds: 75,
  },
  {
    id: "arms",
    orderIndex: 2,
    title: "Arms superset",
    purpose: "accessory",
    format: "superset",
    exerciseIds: ["barbell-curl", "incline-curl"],
    rounds: 3,
    transitionSeconds: 0,
    recoverySeconds: 75,
  },
  {
    id: "biceps",
    orderIndex: 3,
    title: "Biceps finisher",
    purpose: "finisher",
    format: "superset",
    exerciseIds: ["hammer", "cable-curl"],
    rounds: 3,
    transitionSeconds: 0,
    recoverySeconds: 60,
  },
  {
    id: "core",
    orderIndex: 4,
    title: "Core circuit",
    purpose: "finisher",
    format: "circuit",
    exerciseIds: ["knees", "crunch", "reverse", "plank"],
    rounds: 3,
    transitionSeconds: 30,
    recoverySeconds: 60,
  },
]

export const structuredRun: SessionRun = {
  source: {
    kind: "on_demand_workout",
    onDemandWorkoutId: "workout-chest-and-core",
    onDemandWorkoutRevisionId: "structured-revision",
  },
  workoutLogId: "structured-run",
  title: "Chest, Biceps & Core",
  programName: null,
  units: "kg",
  startedAt: new Date("2026-01-05T12:00:00Z"),
  effort: "intense",
  blocks,
  exercises,
  persistedSets: [],
}

export const structuredSteps = buildSessionSequence(exercises, blocks)

export function fixtureStepIndex(exerciseId: string, round: number): number {
  const index = structuredSteps.findIndex(
    (step) =>
      exercises[step.exerciseIndex].exercise.id === exerciseId &&
      step.round === round
  )
  if (index < 0)
    throw new Error("The exercise is missing from the story fixture.")
  return index
}

export function fixtureSetsBefore(index: number): SessionRun["persistedSets"] {
  return structuredSteps.slice(0, index).map((step, index) => {
    const { prescription } = exercises[step.exerciseIndex]
    const isHold = prescription.target?.kind === "duration"
    return {
      setLogId: `set-${index}`,
      prescriptionRef: prescription.ref,
      setNumber: step.setNumber,
      weightKg: prescription.loadKg,
      reps: isHold ? 0 : 12,
      rirActual: isHold ? 0 : 2,
      durationSeconds: isHold ? 47 : undefined,
      loggedAt: new Date(structuredRun.startedAt.getTime() + index * 60_000),
    }
  })
}

export function fixtureLoggedBefore(index: number): LoggedSet[] {
  return fixtureSetsBefore(index).map((set) => ({
    ...set,
    serverSetLogId: set.setLogId,
    syncStatus: "saved",
  }))
}
