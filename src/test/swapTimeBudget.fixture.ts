import { eq } from "drizzle-orm"
import { estimateOnDemandWorkoutDuration } from "../../lib/onDemandWorkoutDuration"
import { getOnDemandWorkoutOperation } from "../../lib/onDemandWorkouts.server"
import type { WorkoutDatabase } from "../../lib/onDemandWorkouts.server"
import {
  exercise,
  onDemandWorkout,
  onDemandWorkoutExercise,
  onDemandWorkoutGenerationRequest,
  onDemandWorkoutRevision,
} from "../../lib/schema"
import { seedExercises } from "../../lib/seed"
import type { ResolvedOnDemandWorkoutConstraints } from "../types/on-demand-workout"
import type { WorkoutBlock } from "../types/workout-blocks"

export function seedSwapTimeBudgetWorkout(
  db: WorkoutDatabase,
  layout: "structured" | "flat" | "two-exercises" = "structured"
) {
  seedExercises(db)
  function findExercise(name: string) {
    const entry = db
      .select()
      .from(exercise)
      .where(eq(exercise.name, name))
      .get()
    if (!entry) throw new Error(`Missing fixture exercise: ${name}`)
    return entry
  }
  const squat = findExercise("Goblet Squat")
  const frontSquat = findExercise("Dumbbell Front Squat")
  const walkingLunges = findExercise("Dumbbell Walking Lunges")
  const reverseLunge = findExercise("Reverse Lunge")
  const twoExercises = layout === "two-exercises"
  const entries = twoExercises ? [squat, frontSquat] : [squat]
  const requestId = crypto.randomUUID()
  const revisionId = crypto.randomUUID()
  const workoutId = crypto.randomUUID()
  const prompt = "Lower-body strength"
  const constraints: ResolvedOnDemandWorkoutConstraints = {
    timeMinutes: 10,
    equipment: ["dumbbell"],
    focus: "strength",
    effort: "moderate",
    energy: null,
    soreness: null,
  }
  const blocks: WorkoutBlock[] | null =
    layout === "flat"
      ? null
      : [
          {
            id: "primary",
            title: "Squat strength",
            orderIndex: 0,
            purpose: "primary",
            format: "straight",
            exerciseIds: entries.map(({ id }) => id),
            rounds: 1,
            transitionSeconds: 0,
            recoverySeconds: 0,
          },
        ]
  const prescriptions = entries.map((entry, orderIndex) => ({
    id: crypto.randomUUID(),
    onDemandWorkoutRevisionId: revisionId,
    exerciseId: entry.id,
    orderIndex,
    sets: twoExercises ? 1 : 4,
    repRange: twoExercises ? "12-15" : "10-12",
    loadBasis: "conservative_estimate" as const,
    loadKg: 5,
    rirTarget: 2,
    restSeconds: 30,
    coachNote: "Keep the reps controlled.",
  }))
  db.insert(onDemandWorkoutGenerationRequest)
    .values({
      id: requestId,
      requestHash: requestId,
      input: { requestId, prompt },
      context: {
        constraints,
        profile: { experience: "beginner", units: "kg", directives: "" },
        library: [],
        baselines: {},
        recentHistory: [],
        nextPlannedSession: null,
      },
      status: "saved",
      quotaDay: "2026-12-30",
      updatedAt: new Date(),
    })
    .run()
  db.insert(onDemandWorkout)
    .values({ id: workoutId, generationRequestId: requestId })
    .run()
  db.insert(onDemandWorkoutRevision)
    .values({
      id: revisionId,
      onDemandWorkoutId: workoutId,
      revisionNumber: 1,
      title: "Ten-minute lower body",
      prompt,
      constraints,
      blocks,
      focus: "strength",
      estimatedDurationSeconds: estimateOnDemandWorkoutDuration(
        prescriptions,
        blocks
      ),
      reasoning: "A short strength session.",
      editKind: "generated",
    })
    .run()
  db.insert(onDemandWorkoutExercise).values(prescriptions).run()
  return {
    preview: getOnDemandWorkoutOperation(db, workoutId),
    squat,
    frontSquat,
    walkingLunges,
    reverseLunge,
  }
}
