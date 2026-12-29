import type { WorkoutEffort } from "../src/types/workout-blocks"

const effortWords = new Map<string, WorkoutEffort>([
  ["easy", "easy"],
  ["light", "easy"],
  ["recovery", "easy"],
  ["moderate", "moderate"],
  ["balanced", "moderate"],
  ["hard", "hard"],
  ["challenging", "hard"],
  ["demanding", "hard"],
  ["hardcore", "intense"],
  ["hard-core", "intense"],
  ["brutal", "intense"],
  ["intense", "intense"],
])

export function inferWorkoutEffort(prompt: string): WorkoutEffort | undefined {
  const text = prompt.toLowerCase().replace(/[‘’]/g, "'")
  let inferred: WorkoutEffort | undefined
  for (const match of text.matchAll(
    /\b(?:easy|light|recovery|moderate|balanced|hardcore|hard-core|hard|challenging|demanding|brutal|intense)\b/g
  )) {
    const prefix = text.slice(0, match.index)
    const suffix = text.slice(match.index + match[0].length)
    if (
      /\b(?:no|not|nothing|without|avoid|never|don't|do not)\s+(?:(?:want|make|anything|something|too|very|that|so|it|to be|an?|easy|light|moderate|balanced|hard|challenging|demanding|hardcore|brutal|intense|or|nor)\s+)*$/.test(
        prefix
      ) ||
      /^\s+(?:equipment|weights?|loads?|time|between|rests?|days?|to\s+\w+)/.test(
        suffix
      )
    )
      continue
    inferred = effortWords.get(match[0])
  }
  return inferred
}

export function resolveWorkoutEffort(
  input: { effort?: WorkoutEffort; prompt: string; tweak?: string },
  previous?: WorkoutEffort
): WorkoutEffort {
  return (
    input.effort ??
    inferWorkoutEffort(input.tweak ?? "") ??
    previous ??
    inferWorkoutEffort(input.prompt) ??
    "moderate"
  )
}
