import { describe, expect, it } from "vitest"
import type { WorkoutBlock } from "../src/types/workout-blocks"
import { buildWorkoutSequence } from "./workoutSequence"

const superset: WorkoutBlock = {
  id: "pair",
  orderIndex: 0,
  title: "Accessory superset",
  purpose: "accessory",
  format: "superset",
  exerciseIds: ["b", "a"],
  rounds: 2,
  transitionSeconds: 0,
  recoverySeconds: 75,
}

const circuit: WorkoutBlock = {
  ...superset,
  id: "circuit",
  orderIndex: 1,
  title: "Core circuit",
  purpose: "finisher",
  format: "circuit",
  exerciseIds: ["c", "d", "e"],
  transitionSeconds: 20,
  recoverySeconds: 60,
}

describe("workout sequence", () => {
  it("respects block and station order and recovers only at the prescribed boundaries", () => {
    const exercises = ["a", "b", "c", "d", "e"].map((exerciseId) => ({
      exerciseId,
      sets: 2,
      restSeconds: 90,
    }))
    const steps = buildWorkoutSequence(exercises, [circuit, superset])
    expect(
      steps.map((step) => [
        exercises[step.exerciseIndex].exerciseId,
        step.round,
        step.stationNumber,
        step.recovery?.kind ?? null,
        step.recovery?.seconds ?? 0,
      ])
    ).toEqual([
      ["b", 1, 1, "transition", 0],
      ["a", 1, 2, "round", 75],
      ["b", 2, 1, "transition", 0],
      ["a", 2, 2, null, 0],
      ["c", 1, 1, "transition", 20],
      ["d", 1, 2, "transition", 20],
      ["e", 1, 3, "round", 60],
      ["c", 2, 1, "transition", 20],
      ["d", 2, 2, "transition", 20],
      ["e", 2, 3, null, 0],
    ])
    expect(steps.map((step) => step.setupSeconds)).toEqual([
      0, 0, 0, 60, 0, 0, 0, 0, 0, 0,
    ])
  })
})
