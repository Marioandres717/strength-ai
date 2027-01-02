import {
  exclusiveEquipment,
  type ExclusiveEquipment,
} from "./onDemandEquipment"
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
    words: /\b(?:legs?(?!\s+(?:press|curl|extension|raise))|lower[- ]body)\b/gi,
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

const legacyMovementPatterns = [
  {
    label: "horizontal press",
    request: /\bhorizontal press(?:es)?\b/i,
    movement: "push",
    names:
      /\b(?:bench press|floor press|chest press)\b|^(?:diamond )?push-ups?$/i,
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

const movementPatterns = [
  ...legacyMovementPatterns,
  {
    label: "leg press",
    request: /\bleg press(?:es)?\b/i,
    movement: "squat",
    names: /\bleg press\b/i,
  },
  {
    label: "deadlift",
    request: /\bdeadlifts?\b/i,
    movement: "hinge",
    names: /\bdeadlifts?\b/i,
  },
] as const
type MovementPattern = (typeof movementPatterns)[number]

function requestedMovements(
  input: GenerateOnDemandWorkoutInput,
  structured = true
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
  return (structured ? movementPatterns : legacyMovementPatterns).filter(
    ({ request }) => requested.some((clause) => request.test(clause))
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

function excludedMovements(
  input: GenerateOnDemandWorkoutInput
): MovementPattern[] {
  const request = `${input.prompt}. ${input.tweak ?? ""}`.replace(/[‘’]/g, "'")
  const exclusions = request.matchAll(
    /\b(?:no|without|avoid|exclude|skip|never|don't|do not)\s+([^.!?;]+)/gi
  )
  const clauses = Array.from(
    exclusions,
    ([, clause]) =>
      clause
        .replace(/^(?:include|use|do|add|perform)\s+/i, "")
        .split(/,|\b(?:but|however|include|instead|use)\b/i)[0]
  ).flatMap((clause) =>
    clause
      .split(/\b(?:and|or)\b/i)
      .map((part) => part.trim().replace(/^any\s+/i, ""))
  )
  return movementPatterns.filter(({ request }) =>
    clauses.some((clause) => request.exec(clause)?.index === 0)
  )
}

export function resolveRequiredEquipment(
  input: GenerateOnDemandWorkoutInput,
  equipment: readonly string[]
): ExclusiveEquipment | undefined {
  const only =
    exclusiveEquipment(input.tweak ?? "") ?? exclusiveEquipment(input.prompt)
  return equipment.length === 1 && equipment[0] === only ? only : undefined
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
  soreness = false,
  structured = true
): { included: Group[]; excluded: Group[] } {
  const included: Group[] = [],
    excluded: Group[] = []
  for (const group of Object.keys(groups) as Group[]) {
    const words =
      !structured && group === "legs"
        ? /\b(?:legs?|lower body)\b/gi
        : groups[group].words
    for (const match of text.matchAll(words)) {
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
        structured &&
        !soreness &&
        /^(?:-supported|\s+(?:curls?|extensions?|pushdowns?|kickbacks?|flies|fly)\b)/.test(
          suffix
        )
      )
        continue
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

export function matches(
  exercise: ExerciseInfo,
  group: Group,
  direct = false
): boolean {
  return (
    direct ? exercise.primaryMuscles.slice(0, 1) : exercise.primaryMuscles
  ).some((muscle) =>
    groups[group].tags.some((tag) => muscle.toLowerCase().includes(tag))
  )
}

export function selectionRequirements(
  input: GenerateOnDemandWorkoutInput,
  structured = true
) {
  const focus = recognized(
    `${input.prompt}. ${input.tweak ?? ""}`,
    false,
    structured
  )
  const soreness = recognized(input.soreness ?? "", true, structured)
  return {
    focus: focus.included,
    excluded: focus.excluded,
    sore: soreness.included,
  }
}

export function relevantExercises(
  input: GenerateOnDemandWorkoutInput,
  exercises: ExerciseInfo[]
): ExerciseInfo[] {
  const { focus } = selectionRequirements(input)
  return focus.length
    ? exercises.filter((entry) =>
        focus.some((group) => matches(entry, group, true))
      )
    : exercises
}

export function eligibleSelection(
  input: GenerateOnDemandWorkoutInput,
  library: ExerciseInfo[]
) {
  const requirements = selectionRequirements(input)
  const movements = excludedMovements(input)
  return library.filter(
    (exercise) =>
      ![...requirements.sore, ...requirements.excluded].some((group) =>
        matches(exercise, group)
      ) && !movements.some((pattern) => matchesMovement(exercise, pattern))
  )
}

export function selectionAvailabilityErrors(
  input: GenerateOnDemandWorkoutInput,
  library: ExerciseInfo[],
  direct = false
): string[] {
  const { focus, sore } = selectionRequirements(input)
  const eligible = eligibleSelection(input, library)
  const focusErrors = focus
    .filter(
      (group) => !eligible.some((exercise) => matches(exercise, group, direct))
    )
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

const negationWords =
  /\b(?:no|not|without|avoid|exclude|excluding|skip|except|never|don['’]t)\b/i

const setCountWords = [
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
]

export function parseExplicitSetCount(
  token: string | undefined
): number | undefined {
  return token
    ? Number(token) || setCountWords.indexOf(token) + 1 || undefined
    : undefined
}

export function excludedEquipment(
  input: GenerateOnDemandWorkoutInput,
  equipment: string[]
): string[] {
  const clauses = `${input.prompt}. ${input.tweak ?? ""}`
    .toLowerCase()
    .split(/[,.!?;]|\b(?:but|however|with|using|include)\b/)
  const aliases: Record<string, string> = {
    "cable machine": "cables?|cable machines?",
    bodyweight: "body[ -]?weight",
    "resistance band": "(?:resistance[ -])?bands?",
  }
  const skipMachines = clauses.some((clause) =>
    /\b(?:no|without|avoid|exclude|skip|never|don't use|do not use) (?:any |all )?machines?\b/.test(
      clause
    )
  )
  return equipment.filter((key) => {
    if (skipMachines && key.endsWith(" machine")) return true
    const term =
      aliases[key] ?? `${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?`
    const equipmentMention = new RegExp(
      `\\b(?:${term})(?:\\s+(?:equipment|exercises?|work))?(?=\\s*(?:$|and\\b|or\\b))`
    )
    return clauses.some((clause) => {
      const negation = negationWords.exec(clause)
      return (
        negation &&
        equipmentMention.test(clause.slice(negation.index + negation[0].length))
      )
    })
  })
}

export function namedExerciseRequests(
  input: GenerateOnDemandWorkoutInput,
  library: ExerciseInfo[]
): { exercise: ExerciseInfo; excluded: boolean; sets?: number }[] {
  const clauses = `${input.prompt}. ${input.tweak ?? ""}`
    .replace(/[‘’]/g, "'")
    .replace(/\b(?:don't|do not)\b/gi, "avoid")
    .split(/[,.!?;]|\b(?:but|however)\b/)
  const names = library.map((exercise) => ({
    exercise,
    name: normalizeExerciseName(exercise.name),
  }))
  const requested = new Map<
    string,
    { exercise: ExerciseInfo; excluded: boolean; sets?: number }
  >()
  for (const clause of clauses) {
    const normalized = ` ${normalizeExerciseName(clause)} `
    const matches = names.filter(({ name }) => normalized.includes(` ${name} `))
    for (const { name, exercise } of matches) {
      // A qualified variant can contain another exercise's name.
      if (
        matches.some(
          (other) =>
            other.name !== name && ` ${other.name} `.includes(` ${name} `)
        )
      )
        continue
      const index = normalized.indexOf(` ${name} `)
      const prefix = normalized.slice(0, index + 1)
      const suffix = normalized.slice(index + name.length + 1)
      const before =
        /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)(?: (?:easy|hard|light|heavy|working))? sets?(?: of)? $/.exec(
          prefix
        )
      const after =
        /^ (\d+|one|two|three|four|five|six|seven|eight|nine|ten) sets?\b/.exec(
          suffix
        )
      const sets = parseExplicitSetCount(before?.[1] ?? after?.[1])
      requested.set(exercise.id, {
        exercise,
        excluded: negationWords.test(prefix),
        ...(sets ? { sets } : {}),
      })
    }
  }
  return [...requested.values()]
}

export function validateSelection(
  input: GenerateOnDemandWorkoutInput,
  library: ExerciseInfo[],
  exercises: { exerciseId: string; sets: number }[],
  policy: Partial<
    Pick<
      OnDemandWorkoutGenerationContext,
      "selectionPolicyVersion" | "requiredEquipment" | "constraints"
    >
  > = {}
): string[] {
  const direct = policy.constraints?.effort !== undefined
  const { focus, sore, excluded } = selectionRequirements(input, direct)
  const selected = exercises.map((entry) => ({
    ...entry,
    exercise: library.find((item) => item.id === entry.exerciseId),
  }))
  const errors: string[] = []
  const movementRequirements =
    policy.selectionPolicyVersion === 1 ? [] : requestedMovements(input, direct)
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
        (entry) => entry.exercise && matches(entry.exercise, group, direct)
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
          `${entry.exercise.name} does not use the requested ${policy.requiredEquipment}-only equipment.`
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
  if (direct) {
    for (const pattern of excludedMovements(input))
      if (
        selected.some(
          ({ exercise }) => exercise && matchesMovement(exercise, pattern)
        )
      )
        errors.push(`Omit the excluded movement: ${pattern.label}.`)
    for (const { exercise, excluded, sets } of namedExerciseRequests(
      input,
      library
    )) {
      const prescription = selected.find(
        ({ exerciseId }) => exerciseId === exercise.id
      )
      if (excluded && prescription)
        errors.push(`Omit the excluded ${exercise.name}.`)
      if (!excluded && !prescription)
        errors.push(`Include the requested ${exercise.name}.`)
      if (!excluded && prescription && sets && prescription.sets !== sets)
        errors.push(`Prescribe exactly ${sets} sets of ${exercise.name}.`)
    }
  }
  return errors
}
