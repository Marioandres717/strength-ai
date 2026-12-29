import type { OnDemandWorkoutPreview } from "../../types/on-demand-workout"
import { prescriptionId } from "../../types/session"
import type { ExerciseInfo, SessionExercise } from "../../types/session"
import type { WorkoutBlock, WorkoutEffort } from "../../types/workout-blocks"

function movement(
  exercise: ExerciseInfo,
  orderIndex: number,
  prescription: Partial<SessionExercise["prescription"]> = {}
): SessionExercise {
  return {
    exercise,
    priorPerformance: null,
    prescription: {
      ref: {
        kind: "on_demand_workout",
        onDemandWorkoutExerciseId: `eb0efa3b-2130-49f9-a58a-${String(orderIndex).padStart(12, "0")}`,
      },
      orderIndex,
      sets: 3,
      repRange: "8-12",
      loadKg: 20,
      rirTarget: 2,
      restSeconds: 90,
      coachNote: null,
      loadBasis: "conservative_estimate",
      ...prescription,
    },
  }
}

const bench = movement(
  {
    id: "bench-press",
    name: "Barbell Bench Press",
    movement: "push",
    primaryMuscles: ["Chest", "Triceps"],
    equipment: ["barbell", "bench"],
  },
  0,
  {
    sets: 4,
    target: { kind: "reps", min: 6, max: 8 },
    repRange: "6-8",
    loadKg: 85,
    restSeconds: 150,
    coachNote: "Keep your feet planted and lower the bar under control.",
  }
)
const row = movement(
  {
    id: "dumbbell-row",
    name: "Single-Arm Dumbbell Row",
    movement: "pull",
    primaryMuscles: ["Back", "Biceps"],
    equipment: ["dumbbell", "bench"],
    unilateral: true,
  },
  1,
  { loadKg: 28, coachNote: "Drive your elbow toward your hip." }
)
const curl = movement(
  {
    id: "dumbbell-curl",
    name: "Incline Dumbbell Curl",
    movement: "isolation",
    primaryMuscles: ["Biceps"],
    equipment: ["dumbbell", "bench"],
  },
  2,
  { loadKg: 14 }
)
const plank = movement(
  {
    id: "plank",
    name: "Plank",
    movement: "isolation",
    primaryMuscles: ["Abs"],
    equipment: ["bodyweight"],
    measurement: "duration",
  },
  3,
  {
    target: { kind: "duration", minSeconds: 45, maxSeconds: 60 },
    loadKg: 0,
    loadBasis: "bodyweight",
    coachNote: "Squeeze your glutes and keep your ribs down.",
  }
)
const reverseCrunch = movement(
  {
    id: "reverse-crunch",
    name: "Reverse Crunch",
    movement: "isolation",
    primaryMuscles: ["Abs"],
    equipment: ["bodyweight"],
  },
  4,
  { loadKg: 0, loadBasis: "bodyweight", repRange: "12-15" }
)
const cableCrunch = movement(
  {
    id: "cable-crunch",
    name: "Cable Crunch",
    movement: "isolation",
    primaryMuscles: ["Abs"],
    equipment: ["cable"],
  },
  5,
  { loadKg: 25, repRange: "12-15" }
)
const hammerCurl = movement(
  {
    id: "hammer-curl",
    name: "Hammer Curl",
    movement: "isolation",
    primaryMuscles: ["Biceps"],
    equipment: ["dumbbell"],
  },
  6,
  { loadKg: 16, repRange: "10-12", rirTarget: 1, restSeconds: 60 }
)

const alternatives = {
  [prescriptionId(bench.prescription.ref)]: [
    { ...bench.exercise, id: "floor-press", name: "Dumbbell Floor Press" },
  ],
  [prescriptionId(plank.prescription.ref)]: [
    { ...plank.exercise, id: "side-plank", name: "Side Plank" },
  ],
}

const base = {
  id: "d063caaf-06d8-4786-8993-6f3d437cc5a5",
  revisionId: "9b4fee84-7106-49b6-8451-ac83d76d3829",
  title: "Upper Body, Biceps & Core",
  units: "kg",
  editKind: "generated",
  revisionNumber: 1,
  createdAt: "2026-11-18T12:00:00Z",
  focus: "hypertrophy",
} as const

function snapshotExercises(exercises: SessionExercise[]) {
  return exercises.map(({ exercise, prescription }) => ({
    ...prescription,
    exerciseId: exercise.id,
    onDemandWorkoutExerciseId: prescriptionId(prescription.ref),
    loadBasis: prescription.loadBasis ?? "conservative_estimate",
    loadHistoryAt: prescription.loadHistoryAt ?? null,
    coachNote: prescription.coachNote ?? "",
  }))
}

function block(
  orderIndex: number,
  title: string,
  exercises: SessionExercise[],
  options?: Partial<
    Pick<
      WorkoutBlock,
      "format" | "purpose" | "rounds" | "transitionSeconds" | "recoverySeconds"
    >
  >
): WorkoutBlock {
  return {
    id: `block-${orderIndex}`,
    orderIndex,
    title,
    exerciseIds: exercises.map(({ exercise }) => exercise.id),
    purpose: orderIndex === 0 ? "primary" : "accessory",
    format: "straight",
    rounds: 1,
    transitionSeconds: 0,
    recoverySeconds: 0,
    ...options,
  }
}

function structuredPreview(
  effort: WorkoutEffort,
  reasoning: string,
  estimatedDurationSeconds: number,
  exercises: SessionExercise[],
  blocks: WorkoutBlock[],
  energy: number
): OnDemandWorkoutPreview {
  return {
    ...base,
    prompt: `${effort} upper body, biceps and core`,
    constraints: {
      timeMinutes: 75,
      equipment: ["barbell", "bench", "dumbbell", "cable"],
      focus: base.focus,
      effort,
      energy,
      soreness: null,
    },
    reasoning,
    estimatedDurationSeconds,
    exercises,
    blocks,
    alternatives,
    snapshot: {
      version: 2,
      revisionId: base.revisionId,
      title: base.title,
      units: base.units,
      loadPolicyVersion: 1,
      exercises: snapshotExercises(exercises),
      blocks,
      effort,
    },
  }
}

export const intensePreview = structuredPreview(
  "intense",
  "Open with heavy bench sets, then pair the row and curl to keep the accessory work moving. Finish your core circuit before the last biceps sets.",
  3660,
  [bench, row, curl, plank, reverseCrunch, cableCrunch, hammerCurl],
  [
    block(0, "Heavy opening", [bench]),
    block(1, "Back and biceps", [row, curl], {
      format: "superset",
      rounds: 3,
      recoverySeconds: 75,
    }),
    block(2, "Core", [plank, reverseCrunch, cableCrunch], {
      format: "circuit",
      rounds: 3,
      transitionSeconds: 15,
      recoverySeconds: 60,
    }),
    block(3, "Biceps", [hammerCurl], { purpose: "finisher" }),
  ],
  4
)

export const moderatePreview = structuredPreview(
  "moderate",
  "Use straight sets and leave two reps in reserve to keep your pace steady across the workout.",
  2580,
  [bench, row, curl, reverseCrunch, cableCrunch],
  [
    block(0, "Presses", [bench]),
    block(1, "Back and biceps", [row, curl]),
    block(2, "Core", [reverseCrunch, cableCrunch]),
  ],
  3
)

export const adjustedPreview = structuredPreview(
  "intense",
  "You reported low energy. I removed the circuit and finisher, increased the recovery between rounds and kept two reps in reserve.",
  2400,
  [bench, row, curl, plank],
  [
    block(0, "Presses", [bench]),
    block(1, "Back and biceps", [row, curl], {
      format: "superset",
      rounds: 3,
      recoverySeconds: 90,
    }),
    block(2, "Core", [plank]),
  ],
  2
)

export const legacyPreview: OnDemandWorkoutPreview = {
  ...base,
  ...moderatePreview,
  blocks: undefined,
  constraints: { ...moderatePreview.constraints, effort: undefined },
  snapshot: {
    version: 1,
    revisionId: base.revisionId,
    title: base.title,
    units: base.units,
    loadPolicyVersion: 1,
    exercises: snapshotExercises(moderatePreview.exercises),
  },
}
