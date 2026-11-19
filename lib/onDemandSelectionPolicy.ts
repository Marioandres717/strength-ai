import type { ExerciseInfo } from "../src/types/session"
import type { GenerateOnDemandWorkoutInput } from "../src/types/on-demand-workout"

const groups = {
  core: {
    words: /\b(?:abs|abdominals?|core)\b/gi,
    tags: ["abdominals", "abs", "core"],
  },
  chest: { words: /\b(?:chest|pecs?|pectorals?)\b/gi, tags: ["chest"] },
  back: {
    words: /\b(?:back|lats?|latissimus)\b/gi,
    tags: ["lats", "back", "rhomboids", "erectors"],
  },
  shoulders: {
    words: /\b(?:shoulders?|delts?|deltoids?)\b/gi,
    tags: ["delts", "deltoids", "shoulders"],
  },
  biceps: { words: /\b(?:biceps?|bis)\b/gi, tags: ["biceps", "brachialis"] },
  triceps: { words: /\b(?:triceps?|tris)\b/gi, tags: ["triceps"] },
  legs: {
    words: /\b(?:legs?|lower body)\b/gi,
    tags: ["quadriceps", "quads", "hamstrings", "glutes", "calves"],
  },
  quadriceps: {
    words: /\b(?:quadriceps|quads?)\b/gi,
    tags: ["quadriceps", "quads"],
  },
  hamstrings: { words: /\b(?:hamstrings?|hams)\b/gi, tags: ["hamstrings"] },
  glutes: { words: /\b(?:glutes?|buttocks)\b/gi, tags: ["glutes"] },
  calves: { words: /\b(?:calves|calf)\b/gi, tags: ["calves"] },
} as const
type Group = keyof typeof groups

function recognized(
  text: string,
  soreness = false
): { included: Group[]; excluded: Group[] } {
  const included: Group[] = [],
    excluded: Group[] = []
  for (const group of Object.keys(groups) as Group[]) {
    for (const match of text.matchAll(groups[group].words)) {
      const prefix =
        text
          .slice(Math.max(0, match.index - 60), match.index)
          .toLowerCase()
          .split(/[.;!?]|\b(?:but|however|yet|focus on|focus)\b/)
          .pop() ?? ""
      const suffix = text
        .slice(
          match.index + match[0].length,
          match.index + match[0].length + 30
        )
        .toLowerCase()
      if (group === "back" && /^\s+(?:into|to|from)\b/.test(suffix)) continue
      if (
        soreness &&
        /^\s*(?:are|is|feel|feels|feeling)?\s*(?:tired|tight|weak|stiff)/.test(
          suffix
        )
      )
        continue
      if (
        /\b(?:maybe|perhaps|possibly|unsure|might|if)\b/.test(prefix) ||
        /^\s*(?:might|may|perhaps|maybe)\b/.test(suffix)
      )
        continue
      const negated =
        /\b(?:no|not|avoid|exclude|excluding|without|skip|except)\b[^.;!?]*$/.test(
          prefix
        ) ||
        /^\s*(?:(?:aren't|isn't)\s+(?:sore|aching|hurt)|(?:are|is|feel|feels)?\s*(?:not\s+(?:sore|aching|hurt)|fine|good|recovered))/.test(
          suffix
        )
      ;(negated ? excluded : included).push(group)
    }
  }
  return {
    included: [...new Set(included)].filter((g) => !excluded.includes(g)),
    excluded: [...new Set(excluded)],
  }
}

function matches(exercise: ExerciseInfo, group: Group): boolean {
  return exercise.primaryMuscles.some((muscle) =>
    groups[group].tags.some((tag) => muscle.toLowerCase().includes(tag))
  )
}

export function selectionRequirements(input: GenerateOnDemandWorkoutInput) {
  const focus = recognized(`${input.prompt}. ${input.tweak ?? ""}`)
  const soreness = recognized(input.soreness ?? "", true)
  return {
    focus: focus.included,
    excluded: focus.excluded,
    sore: soreness.included,
  }
}

export function eligibleSelection(
  input: GenerateOnDemandWorkoutInput,
  library: ExerciseInfo[]
) {
  const requirements = selectionRequirements(input)
  return library.filter(
    (exercise) =>
      ![...requirements.sore, ...requirements.excluded].some((group) =>
        matches(exercise, group)
      )
  )
}

export function selectionAvailabilityErrors(
  input: GenerateOnDemandWorkoutInput,
  library: ExerciseInfo[]
): string[] {
  const { focus, sore } = selectionRequirements(input)
  const eligible = eligibleSelection(input, library)
  return focus
    .filter((group) => !eligible.some((exercise) => matches(exercise, group)))
    .map((group) =>
      sore.length && library.some((exercise) => matches(exercise, group))
        ? `Cannot satisfy ${group} focus while avoiding reported soreness (${sore.join(", ")}). Change the focus or wait until soreness resolves.`
        : `No eligible ${group} exercise is available. Change the focus or available equipment.`
    )
}

export function validateSelection(
  input: GenerateOnDemandWorkoutInput,
  library: ExerciseInfo[],
  exercises: { exerciseId: string; sets: number }[]
): string[] {
  const { focus, sore, excluded } = selectionRequirements(input)
  const selected = exercises.map((entry) => ({
    ...entry,
    exercise: library.find((item) => item.id === entry.exerciseId),
  }))
  const errors: string[] = []
  for (const group of focus)
    if (
      !selected.some(
        (entry) => entry.exercise && matches(entry.exercise, group)
      )
    )
      errors.push(`Missing exercise directly targeting ${group}.`)
  if (
    focus.length &&
    selected.reduce(
      (sum, entry) =>
        sum +
        (entry.exercise &&
        focus.some((group) => matches(entry.exercise!, group))
          ? entry.sets
          : 0),
      0
    ) <=
      exercises.reduce((sum, entry) => sum + entry.sets, 0) / 2
  )
    errors.push(`A majority of sets must target ${focus.join(", ")}.`)
  for (const entry of selected)
    if (entry.exercise) {
      const blocked = [...new Set([...sore, ...excluded])].filter((group) =>
        matches(entry.exercise!, group)
      )
      if (blocked.length)
        errors.push(
          `${entry.exercise.name} targets excluded or sore muscle groups: ${blocked.join(", ")}.`
        )
    }
  return errors
}
