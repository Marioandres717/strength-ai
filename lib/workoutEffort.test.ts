import { describe, expect, it } from "vitest"
import { inferWorkoutEffort, resolveWorkoutEffort } from "./workoutEffort"

describe("workout effort", () => {
  it.each([
    ["Light recovery work", "easy"],
    ["Moderate chest, biceps and abs", "moderate"],
    ["Hard lower-body workout", "hard"],
    ["A demanding upper-body session", "hard"],
    ["Hardcore legs", "intense"],
    ["Intense legs, dumbbells only, 30 minutes", "intense"],
    ["Nothing too intense", undefined],
    ["Hard, nothing too intense", "hard"],
    ["Don't want it to be intense. Moderate is good", "moderate"],
    [
      "Easy exercise with light weights and plenty of recovery between sets",
      "easy",
    ],
  ])("infers effort from %s", (prompt, effort) => {
    expect(inferWorkoutEffort(prompt)).toBe(effort)
  })

  it("keeps an explicit choice through prompt edits and regeneration", () => {
    expect(
      resolveWorkoutEffort({ effort: "easy", prompt: "Hardcore legs" })
    ).toBe("easy")
    expect(
      resolveWorkoutEffort(
        { prompt: "Hardcore legs", tweak: "shorter rests" },
        "hard"
      )
    ).toBe("hard")
    expect(
      resolveWorkoutEffort(
        { prompt: "Hardcore legs", tweak: "Make it easy" },
        "intense"
      )
    ).toBe("easy")
    expect(resolveWorkoutEffort({ prompt: "Chest, biceps and abs" })).toBe(
      "moderate"
    )
  })
})
