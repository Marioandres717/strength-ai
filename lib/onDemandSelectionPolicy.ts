import type { ExerciseInfo } from "../src/types/session"
import type {
  GenerateOnDemandWorkoutInput,
  OnDemandWorkoutGenerationContext,
} from "../src/types/on-demand-workout"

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

const movementPatterns = [
  {
    label: "horizontal press",
    request: /\bhorizontal press(?:es)?\b/i,
    movement: "push",
    names: /\b(?:bench press|floor press|push-ups?)\b/i,
  },
  {
    label: "row",
    request: /\brows?\b/i,
    movement: "pull",
    names: /\brows?\b/i,
  },
  {
    label: "squat",
    request: /\bsquats?\b/i,
    movement: "squat",
    names: /\bsquats?\b/i,
  },
  {
    label: "hip hinge",
    request: /\bhip hinges?\b/i,
    movement: "hinge",
    names: /\b(?:deadlift|good morning|pull-through)\b/i,
  },
] as const
type MovementPattern = (typeof movementPatterns)[number]

function requestedMovements(
  input: GenerateOnDemandWorkoutInput
): MovementPattern[] {
  // Recognize movement requirements in explicit inclusion clauses, keeping
  // unrelated mentions in notes or exclusions out of the required list.
  const request = `${input.prompt}. ${input.tweak ?? ""}`.replace(/[‘’]/g, "'")
  const inclusions = request.matchAll(
    /(?<!don't )(?<!do not )(?<!never )\b(?:include|must have|i want)\s+([^.!?;]+)/gi
  )
  const requested = Array.from(
    inclusions,
    ([, clause]) =>
      clause.split(/\b(?:no|not|without|avoid|exclude|skip|except)\b/i)[0]
  )
  return movementPatterns.filter(({ request }) =>
    requested.some((clause) => request.test(clause))
  )
}

function matchesMovement(
  exercise: ExerciseInfo,
  pattern: MovementPattern
): boolean {
  return (
    exercise.movement === pattern.movement && pattern.names.test(exercise.name)
  )
}

export function resolveRequiredEquipment(
  input: GenerateOnDemandWorkoutInput,
  equipment: readonly string[]
): "dumbbell" | undefined {
  if (equipment.length !== 1 || equipment[0] !== "dumbbell") return
  if (
    /\b(?:dumbbells?[- ]only|only dumbbells?|use (?:a )?dumbbells? for (?:every|each|all) exercise(?:s)?)\b/i.test(
      `${input.prompt}. ${input.tweak ?? ""}`
    )
  )
    return "dumbbell"
}

export function usesRequiredEquipment(
  requiredEquipment: string | undefined,
  exercise: ExerciseInfo
): boolean {
  return (
    requiredEquipment === undefined ||
    (exercise.equipment.length > 0 &&
      exercise.equipment.every((item) => item === requiredEquipment))
  )
}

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
  const focusErrors = focus
    .filter((group) => !eligible.some((exercise) => matches(exercise, group)))
    .map((group) =>
      sore.length && library.some((exercise) => matches(exercise, group))
        ? `Cannot satisfy ${group} focus while avoiding reported soreness (${sore.join(", ")}). Change the focus or wait until soreness resolves.`
        : `No eligible ${group} exercise is available. Change the focus or available equipment.`
    )
  const movementErrors = requestedMovements(input)
    .filter(
      (pattern) => !eligible.some((entry) => matchesMovement(entry, pattern))
    )
    .map(
      ({ label }) =>
        `No eligible ${label} is available with the requested equipment and restrictions.`
    )
  return [...focusErrors, ...movementErrors]
}

export function rotateExerciseLibrary(
  input: GenerateOnDemandWorkoutInput,
  library: ExerciseInfo[],
  previousIds: readonly string[]
): ExerciseInfo[] {
  const tweak = input.tweak?.trim() ?? ""
  const request = `${input.prompt}. ${tweak}`.toLowerCase()
  const wantsDifferentExercises =
    /\b(?:different|new|other|alternative) (?:\w+ ){0,2}(?:exercises|movements|lifts)\b|\b(?:rotate|swap|replace|change|vary)(?: the)? (?:exercises|movements|lifts)\b|\b(?:more|some) variety\b/i.test(
      tweak
    )
  if (
    !previousIds.length ||
    (tweak && !wantsDifferentExercises) ||
    /\b(?:same exercises|same lifts|keep (?:all |the )?exercises)\b/i.test(
      request
    )
  )
    return library

  const previous = new Set(previousIds)
  const eligible = eligibleSelection(input, library)
  const alternatives = eligible.filter((entry) => !previous.has(entry.id))
  const assigned = new Set<string>()
  const movements = requestedMovements(input)
  const requestedNames = ` ${normalizeExerciseName(request)} `
  let candidates = library
  for (const entry of eligible) {
    if (
      !previous.has(entry.id) ||
      requestedNames.includes(` ${normalizeExerciseName(entry.name)} `)
    )
      continue

    const replacement = alternatives.find(
      (option) =>
        !assigned.has(option.id) &&
        option.movement === entry.movement &&
        movements.every(
          (pattern) =>
            !matchesMovement(entry, pattern) || matchesMovement(option, pattern)
        ) &&
        option.primaryMuscles.some((muscle) =>
          entry.primaryMuscles.includes(muscle)
        )
    )
    if (!replacement) continue

    const remaining = candidates.filter((option) => option.id !== entry.id)
    if (selectionAvailabilityErrors(input, remaining).length) continue
    candidates = remaining
    assigned.add(replacement.id)
  }
  return candidates
}

function normalizeExerciseName(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(push|pull|chin|sit)\s*ups?\b/g, "$1ups")
    .trim()
}

export function validateSelection(
  input: GenerateOnDemandWorkoutInput,
  library: ExerciseInfo[],
  exercises: { exerciseId: string; sets: number }[],
  policy: Pick<
    OnDemandWorkoutGenerationContext,
    "selectionPolicyVersion" | "requiredEquipment"
  > = {}
): string[] {
  const { focus, sore, excluded } = selectionRequirements(input)
  const selected = exercises.map((entry) => ({
    ...entry,
    exercise: library.find((item) => item.id === entry.exerciseId),
  }))
  const errors: string[] = []
  const movementRequirements =
    policy.selectionPolicyVersion === 1 ? [] : requestedMovements(input)
  for (const pattern of movementRequirements)
    if (
      !selected.some(
        ({ exercise }) => exercise && matchesMovement(exercise, pattern)
      )
    )
      errors.push(`Missing requested movement: ${pattern.label}.`)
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
      if (
        policy.selectionPolicyVersion !== 1 &&
        !usesRequiredEquipment(policy.requiredEquipment, entry.exercise)
      )
        errors.push(
          `${entry.exercise.name} does not use the requested dumbbell-only equipment.`
        )
      const blocked = [...new Set([...sore, ...excluded])].filter((group) =>
        matches(entry.exercise!, group)
      )
      if (blocked.length)
        errors.push(
          `${entry.exercise.name} targets excluded or sore muscle groups: ${blocked.join(", ")}.`
        )
    } else if (policy.selectionPolicyVersion !== 1 && input.regenerateFromId)
      errors.push(
        `Exercise ID ${entry.exerciseId} is outside the eligible library.`
      )
  return errors
}
