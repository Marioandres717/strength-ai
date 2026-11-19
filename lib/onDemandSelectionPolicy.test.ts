import { describe, expect, it } from "vitest"
import {
  eligibleSelection,
  selectionAvailabilityErrors,
  selectionRequirements,
  validateSelection,
} from "./onDemandSelectionPolicy"
import type { ExerciseInfo } from "../src/types/session"

const library: ExerciseInfo[] = [
  {
    id: "abs",
    name: "Reverse Crunch",
    movement: "isolation",
    primaryMuscles: ["abdominals"],
    equipment: ["bodyweight"],
  },
  {
    id: "squat",
    name: "Back Squat",
    movement: "squat",
    primaryMuscles: ["quadriceps", "glutes"],
    equipment: ["barbell"],
  },
  {
    id: "chest",
    name: "Push-Ups",
    movement: "push",
    primaryMuscles: ["chest", "triceps"],
    equipment: ["bodyweight"],
  },
]
const input = (prompt: string, soreness?: string) => ({
  requestId: crypto.randomUUID(),
  prompt,
  soreness,
})

describe("exercise selection policy", () => {
  it("recognizes aliases, multiple groups, exclusions and ambiguity", () => {
    expect(
      selectionRequirements(input("abs and chest, no legs", "none"))
    ).toEqual({ focus: ["core", "chest"], excluded: ["legs"], sore: [] })
    expect(
      selectionRequirements(input("maybe core, something fun", "perhaps legs"))
    ).toEqual({ focus: [], excluded: [], sore: [] })
    expect(
      selectionRequirements(input("core", "legs are not sore")).sore
    ).toEqual([])
  })
  it("requires direct coverage and a majority of sets", () => {
    expect(
      validateSelection(input("core workout"), library, [
        { exerciseId: "squat", sets: 3 },
        { exerciseId: "abs", sets: 1 },
      ])
    ).toContain("A majority of sets must target core.")
    expect(
      validateSelection(input("abs and chest"), library, [
        { exerciseId: "abs", sets: 3 },
      ])
    ).toContain("Missing exercise directly targeting chest.")
    expect(
      validateSelection(input("abs"), library, [{ exerciseId: "abs", sets: 3 }])
    ).toEqual([])
  })
  it("avoids all recognized sore groups and explains incompatible focus", () => {
    const request = input("legs", "legs sore and chest sore")
    expect(eligibleSelection(request, library).map((e) => e.id)).toEqual([
      "abs",
    ])
    expect(selectionAvailabilityErrors(request, library)[0]).toContain(
      "Cannot satisfy legs focus"
    )
    expect(
      validateSelection(request, library, [{ exerciseId: "squat", sets: 2 }])[0]
    ).toContain("sore")
    expect(
      selectionAvailabilityErrors(input("core"), library.slice(1))[0]
    ).toContain("No eligible core")
  })
})
