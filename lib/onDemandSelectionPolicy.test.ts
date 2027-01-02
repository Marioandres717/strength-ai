import { describe, expect, it } from "vitest"
import { exercises } from "../data/exercises"
import {
  eligibleSelection,
  resolveRequiredEquipment,
  rotateExerciseLibrary,
  selectionAvailabilityErrors,
  selectionRequirements,
  usesRequiredEquipment,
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
  it("distinguishes kickback names from glute focus and soreness", () => {
    expect(
      selectionRequirements(input("Cable Upright Row, Cable Glute Kickback"))
        .focus
    ).toEqual([])
    expect(
      selectionRequirements(input("Glutes with cable glute kickbacks")).focus
    ).toEqual(["glutes"])
    expect(
      selectionRequirements(input("Full body", "sore glutes")).sore
    ).toEqual(["glutes"])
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

  it("rotates previous exercises when distinct eligible alternatives cover their roles", () => {
    const candidates = [
      ...library,
      { ...library[0], id: "dead-bug", name: "Dead Bug" },
      { ...library[1], id: "lunge", name: "Reverse Lunge" },
      {
        ...library[1],
        id: "hinge",
        name: "Deadlift",
        movement: "hinge" as const,
      },
    ]
    expect(
      rotateExerciseLibrary(input("legs and core"), candidates, [
        "abs",
        "squat",
        "chest",
      ]).map((entry) => entry.id)
    ).toEqual(["chest", "dead-bug", "lunge", "hinge"])
    expect(
      rotateExerciseLibrary(
        {
          ...input("legs and core with Reverse Crunch"),
          tweak: "Use different exercises with the same movements",
        },
        candidates,
        ["abs", "squat"]
      ).map((entry) => entry.id)
    ).toEqual(["abs", "chest", "dead-bug", "lunge", "hinge"])
    expect(
      rotateExerciseLibrary(
        { ...input("legs and core"), tweak: "Use shorter rests" },
        candidates,
        ["abs", "squat"]
      )
    ).toEqual(candidates)
  })

  it("keeps a repeat when two previous exercises share a single eligible alternative", () => {
    const candidates = [
      ...library,
      { ...library[0], id: "dead-bug", name: "Dead Bug" },
      { ...library[0], id: "heel-tap", name: "Heel Tap" },
    ]
    expect(
      rotateExerciseLibrary(input("core"), candidates, ["abs", "heel-tap"]).map(
        (entry) => entry.id
      )
    ).toEqual(["squat", "chest", "dead-bug", "heel-tap"])
  })

  it.each(["Don't", "Don’t"])(
    "does not require an excluded row with %s",
    (negation) => {
      const request = input(`Bodyweight only. ${negation} include rows.`)
      expect(selectionAvailabilityErrors(request, library)).toEqual([])
      expect(
        validateSelection(request, library, [{ exerciseId: "chest", sets: 1 }])
      ).toEqual([])
    }
  )

  it.each(["pushups", "push-ups", "push ups", "push‑up"])(
    "keeps a named Push-Ups exercise during rotation for %s",
    (name) => {
      const candidates = [
        ...library,
        {
          ...library[2],
          id: "floor-press",
          name: "Dumbbell Floor Press",
          equipment: ["dumbbell"],
        },
      ]
      expect(
        rotateExerciseLibrary(input(`One set of ${name}`), candidates, [
          "chest",
        ])
      ).toEqual(candidates)
    }
  )

  it("rotates dumbbell-only lifts within the requested movement patterns", () => {
    const request = input(
      "Dumbbells-only full body. Include a horizontal press, a row, a squat, and a hip hinge."
    )
    const candidates = exercises.map((entry) => ({ ...entry, id: entry.name }))
    const previous = [
      "Dumbbell Floor Press",
      "One-Arm Dumbbell Row",
      "Goblet Squat",
      "Dumbbell Romanian Deadlift",
    ]
    const alternatives = [
      "Dumbbell Squeeze Floor Press",
      "Bent-Over Dumbbell Row",
      "Dumbbell Front Squat",
      "Kickstand Dumbbell Romanian Deadlift",
    ]
    const describeSets = (names: string[]) =>
      names.map((exerciseId) => ({ exerciseId, sets: 2 }))
    const requiredEquipment = resolveRequiredEquipment(request, ["dumbbell"])
    const eligible = eligibleSelection(request, candidates).filter((entry) =>
      usesRequiredEquipment(requiredEquipment, entry)
    )
    expect(requiredEquipment).toBe("dumbbell")
    expect(
      eligible.every((entry) => entry.equipment.join() === "dumbbell")
    ).toBe(true)
    const rotated = rotateExerciseLibrary(request, eligible, previous)
    expect(rotated.filter((entry) => previous.includes(entry.id))).toEqual([])
    expect(
      validateSelection(request, rotated, describeSets(alternatives))
    ).toEqual([])
    expect(
      rotateExerciseLibrary(
        request,
        eligible.filter((entry) => entry.id !== alternatives[0]),
        previous
      ).map((entry) => entry.id)
    ).toContain(previous[0])
    expect(
      validateSelection(
        request,
        candidates,
        describeSets([
          "Dumbbell Shoulder Press",
          previous[1],
          "Reverse Lunge",
          "Glute Bridge",
        ]),
        { requiredEquipment }
      )
    ).toEqual([
      "Missing requested movement: horizontal press.",
      "Missing requested movement: squat.",
      "Missing requested movement: hip hinge.",
      "Reverse Lunge does not use the requested dumbbell-only equipment.",
      "Glute Bridge does not use the requested dumbbell-only equipment.",
    ])
  })
})
