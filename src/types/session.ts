import type {
  ExerciseTarget,
  WorkoutBlock,
  WorkoutEffort,
} from "./workout-blocks"

type SessionSource =
  | { kind: "planned"; sessionTemplateId: string; programId: string }
  | {
      kind: "on_demand_workout"
      onDemandWorkoutId: string
      onDemandWorkoutRevisionId: string
    }

export type PrescriptionRef =
  | { kind: "planned"; plannedExerciseId: string }
  | { kind: "on_demand_workout"; onDemandWorkoutExerciseId: string }

export function prescriptionId(ref: PrescriptionRef): string {
  return ref.kind === "planned"
    ? ref.plannedExerciseId
    : ref.onDemandWorkoutExerciseId
}

export function setKey(ref: PrescriptionRef, setNumber: number): string {
  return `${ref.kind}:${prescriptionId(ref)}:${setNumber}`
}

export interface PriorPerformance {
  weightKg: number
  reps: number
  rirActual: number | null
  date: string
}

export type LoadBasis = "history" | "conservative_estimate" | "bodyweight"
interface SessionPrescription {
  ref: PrescriptionRef
  orderIndex: number
  sets: number
  repRange: string
  target?: ExerciseTarget
  loadKg: number
  rirTarget: number
  restSeconds: number
  coachNote: string | null
  loadBasis?: LoadBasis
  loadHistoryAt?: string | null
}

export interface ExerciseInfo {
  id: string
  name: string
  movement: "squat" | "hinge" | "push" | "pull" | "carry" | "isolation"
  primaryMuscles: string[]
  equipment: string[]
  measurement?: "reps" | "duration"
  unilateral?: boolean
  onDemandOnly?: boolean
}

export interface SessionExercise {
  prescription: SessionPrescription
  exercise: ExerciseInfo
  priorPerformance: PriorPerformance | null
}

export type WorkoutSwapOptions = Record<string, SessionExercise[]>

export interface WorkoutSwapInput {
  workoutLogId: string
  prescriptionRef: PrescriptionRef
  expectedExerciseId: string
  replacementExerciseId: string
}

export type WorkoutSwapDetails = Pick<
  SessionPrescription,
  "loadKg" | "loadBasis" | "loadHistoryAt" | "coachNote"
>

export interface PersistedSet {
  setLogId: string
  prescriptionRef: PrescriptionRef
  setNumber: number
  weightKg: number
  reps: number
  rirActual: number
  durationSeconds?: number | null
  loggedAt: Date
}

export interface SessionRun {
  restDeadline?: number | null
  restSeconds?: number
  workoutLogId: string
  source: SessionSource
  title: string
  programName: string | null
  units: "kg" | "lbs"
  startedAt: Date
  completedAt?: Date | null
  exercises: SessionExercise[]
  persistedSets: PersistedSet[]
  snapshot?: OnDemandWorkoutRunSnapshot
  blocks?: WorkoutBlock[]
  effort?: WorkoutEffort
  swapOptions?: WorkoutSwapOptions
  swapTimeLimitSeconds?: number
}

interface OnDemandWorkoutRunSnapshotBase {
  revisionId: string
  title: string
  units: "kg" | "lbs"
  loadPolicyVersion: 1
  exercises: {
    onDemandWorkoutExerciseId: string
    exerciseId: string
    unilateral?: boolean
    sets: number
    repRange: string
    target?: ExerciseTarget
    loadKg: number
    loadBasis: LoadBasis
    loadHistoryAt: string | null
    rirTarget: number
    restSeconds: number
    coachNote: string
  }[]
}

export interface OnDemandWorkoutRunSnapshotV1 extends OnDemandWorkoutRunSnapshotBase {
  version: 1
}

export interface OnDemandWorkoutRunSnapshotV2 extends OnDemandWorkoutRunSnapshotBase {
  version: 2
  blocks: WorkoutBlock[]
  effort: WorkoutEffort
}

export type OnDemandWorkoutRunSnapshot =
  | OnDemandWorkoutRunSnapshotV1
  | OnDemandWorkoutRunSnapshotV2
