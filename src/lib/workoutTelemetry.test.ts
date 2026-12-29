import { expect, it } from "vitest"
import type { OnDemandWorkoutRunSnapshotV2 } from "../types/session"
import { summarizeOnDemandWorkout, summarizeWorkout } from "./workoutTelemetry"

it("counts holds as working sets and keeps seconds out of RIR and weight volume", () => {
  const sets = [
    {
      prescriptionId: "press-p",
      setNumber: 1,
      weightKg: 20,
      reps: 12,
      rirActual: 2,
    },
    {
      prescriptionId: "plank-p",
      setNumber: 1,
      weightKg: 0,
      reps: 0,
      rirActual: 0,
      durationSeconds: 47,
    },
  ]
  const snapshot: OnDemandWorkoutRunSnapshotV2 = {
    version: 2,
    revisionId: "revision",
    title: "Strength and holds",
    units: "kg",
    loadPolicyVersion: 1,
    effort: "intense",
    blocks: [
      {
        id: "pair",
        title: "Timed finisher",
        purpose: "finisher",
        orderIndex: 0,
        exerciseIds: ["press", "plank"],
        format: "superset",
        recoverySeconds: 60,
        transitionSeconds: 0,
        rounds: 1,
      },
    ],
    exercises: ["press", "plank"].map((id) => ({
      exerciseId: id,
      onDemandWorkoutExerciseId: `${id}-p`,
      sets: 1,
      repRange: "8-12",
      loadKg: id === "press" ? 20 : 0,
      loadBasis: id === "press" ? "conservative_estimate" : "bodyweight",
      loadHistoryAt: null,
      rirTarget: 2,
      restSeconds: 60,
      coachNote: "Exhale and brace.",
    })),
  }
  expect(summarizeWorkout(sets, new Date(0), new Date(120_000))).toEqual({
    volumeKg: 240,
    setsLogged: 2,
    elapsedSeconds: 120,
    averageRir: 2,
  })
  expect(summarizeOnDemandWorkout(snapshot, sets)).toEqual({
    effort: "intense",
    blocks: [{ id: "pair", title: "Timed finisher", completed: true }],
    exerciseCount: 2,
    totalHoldSeconds: 47,
  })
  expect(
    summarizeOnDemandWorkout(snapshot, sets.slice(0, 1))?.blocks[0]?.completed
  ).toBe(false)
})
