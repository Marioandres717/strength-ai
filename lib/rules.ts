// ---------------------------------------------------------------------------
// Progression rule engine — pure functions, no DB access
// ---------------------------------------------------------------------------

export interface SetRecord {
  setNumber: number
  weightKg: number
  reps: number
  rirActual: number | null
}

export interface ExercisePrescription {
  plannedExerciseId: string
  sets: number
  /** e.g. "4-6" or "8–12" (hyphen or en-dash both supported) */
  repRange: string
  loadKg: number
  rirTarget: number
}

export type ProgressionDecision =
  | { kind: "increase"; newLoadKg: number; reason: string }
  | { kind: "maintain"; reason: string }

/**
 * Parse the upper bound from a rep range string.
 * Handles hyphen "-" and en-dash "–" separators.
 * If only one number is provided (e.g. "5"), that is both lower and upper.
 */
export function parseRepRangeUpper(repRange: string): number {
  const parts = repRange.split(/[-–]/)
  if (parts.length === 1) {
    const n = parseInt(parts[0].trim(), 10)
    if (isNaN(n)) throw new Error(`Invalid rep range: "${repRange}"`)
    return n
  }
  const upper = parseInt(parts[1].trim(), 10)
  if (isNaN(upper)) throw new Error(`Invalid rep range: "${repRange}"`)
  return upper
}

/**
 * Parse the lower bound from a rep range string.
 */
export function parseRepRangeLower(repRange: string): number {
  const parts = repRange.split(/[-–]/)
  const lower = parseInt(parts[0].trim(), 10)
  if (isNaN(lower)) throw new Error(`Invalid rep range: "${repRange}"`)
  return lower
}

/**
 * Determine whether load should increase for one exercise based on
 * the sets logged this session.
 *
 * Rules:
 * - If no sets recorded → maintain
 * - Every set must have hit reps >= upper bound of repRange
 * - Every set must have rirActual >= rirTarget (null rirActual → fail)
 * - If both conditions met → increase by 2.5 kg
 * - Otherwise → maintain
 */
export function computeProgression(
  prescription: ExercisePrescription,
  sets: SetRecord[]
): ProgressionDecision {
  if (sets.length === 0) {
    return { kind: "maintain", reason: "No sets recorded for this exercise." }
  }

  const upperBound = parseRepRangeUpper(prescription.repRange)

  for (const s of sets) {
    if (s.reps < upperBound) {
      return {
        kind: "maintain",
        reason: `Set ${s.setNumber}: ${s.reps} reps did not reach the target upper bound of ${upperBound}.`,
      }
    }
    if (s.rirActual === null) {
      return {
        kind: "maintain",
        reason: `Set ${s.setNumber}: RIR not recorded — cannot assess readiness to progress.`,
      }
    }
    if (s.rirActual < prescription.rirTarget) {
      return {
        kind: "maintain",
        reason: `Set ${s.setNumber}: RIR ${s.rirActual} was below target ${prescription.rirTarget}.`,
      }
    }
  }

  const newLoad = Math.round((prescription.loadKg + 2.5) * 100) / 100
  return {
    kind: "increase",
    newLoadKg: newLoad,
    reason: `All ${sets.length} sets hit ${upperBound}+ reps with RIR ≥ ${prescription.rirTarget}. Load increased from ${prescription.loadKg} kg to ${newLoad} kg.`,
  }
}
export function canApplyProgramRules(sourceKind: string): boolean {
  return sourceKind === "planned"
}

export function hasExerciseEquipment(required: string[], available: string[]) {
  return required.every(
    (equipment) => equipment === "bodyweight" || available.includes(equipment)
  )
}

export const planCoverageTargets = [
  "quadriceps",
  "posterior",
  "hamstrings",
  "glutes",
  "calves",
  "chestPush",
  "push",
  "pull",
  "chest",
  "back",
  "shoulders",
  "biceps",
  "triceps",
  "core",
] as const
export type CoverageTarget = (typeof planCoverageTargets)[number]

/** Infer coverage only from explicit session labels; unrecognized labels are left alone. */
export function sessionCoverageTargets(dayLabel: string): CoverageTarget[] {
  const label = dayLabel.toLowerCase()
  const has = (pattern: RegExp) => pattern.test(label)
  const targets = new Set<CoverageTarget>()
  if (has(/\b(full|total|whole)[\s-]*body\b/)) {
    return ["quadriceps", "posterior", "chestPush", "pull"]
  }
  const lower = has(/\b(lower|legs?|leg day)\b/)
  const upper = has(/\bupper\b/)
  const push = has(/\bpush\b/)
  const pull = has(/\bpull\b/)
  if (lower) {
    if (!pull || push) targets.add("quadriceps")
    if (!push || pull) targets.add("posterior")
  }
  if (!lower && (push || (upper && !pull)))
    targets.add(upper && !push && !pull ? "chestPush" : "push")
  if (!lower && (pull || (upper && !push))) targets.add("pull")
  if (has(/\bchest\b/)) targets.add("chest")
  if (has(/\bback\b/)) targets.add("back")
  if (has(/\bshoulders?\b/)) targets.add("shoulders")
  if (has(/\bbiceps\b/)) targets.add("biceps")
  if (has(/\btriceps\b/)) targets.add("triceps")
  if (has(/\barms?\b/)) {
    targets.add("biceps")
    targets.add("triceps")
  }
  if (has(/\b(core|abs|abdominals)\b/)) targets.add("core")
  if (has(/\b(quadriceps|quads?)\b/)) targets.add("quadriceps")
  if (has(/\bhamstrings?\b/)) targets.add("hamstrings")
  if (has(/\bglutes?\b/)) targets.add("glutes")
  if (has(/\b(calves|calf)\b/)) targets.add("calves")
  return [...targets].sort()
}

/** Check that an explicitly named session targets the corresponding muscles. */
export function missingSessionCoverage(
  dayLabel: string,
  exercises: { movement: string; primaryMuscles: string[] }[]
): string[] {
  return missingTargetCoverage(sessionCoverageTargets(dayLabel), exercises)
}

export function missingTargetCoverage(
  targets: CoverageTarget[],
  exercises: { movement: string; primaryMuscles: string[] }[]
): string[] {
  const muscles = new Set(
    exercises.flatMap((exercise) =>
      exercise.primaryMuscles.map((muscle) => muscle.toLowerCase())
    )
  )
  const hasAny = (names: string[]) => names.some((name) => muscles.has(name))
  const hasMuscle = (pattern: RegExp) =>
    [...muscles].some((muscle) => pattern.test(muscle))
  const movementTargets = (movement: string, pattern: RegExp) =>
    exercises.some(
      (exercise) =>
        exercise.movement === movement &&
        exercise.primaryMuscles.some((muscle) =>
          pattern.test(muscle.toLowerCase())
        )
    )
  const checks: Record<CoverageTarget, [boolean, string]> = {
    quadriceps: [hasAny(["quadriceps", "quads"]), "quadriceps"],
    posterior: [hasAny(["hamstrings", "glutes"]), "hamstrings or glutes"],
    hamstrings: [hasAny(["hamstrings"]), "hamstrings"],
    glutes: [hasAny(["glutes"]), "glutes"],
    calves: [hasAny(["calves"]), "calves"],
    chestPush: [
      movementTargets("push", /chest/),
      "chest-focused upper-body push",
    ],
    push: [movementTargets("push", /chest|delts|shoulders/), "upper-body push"],
    pull: [movementTargets("pull", /lats|back|rhomboids/), "upper-body pull"],
    chest: [hasMuscle(/chest/), "chest"],
    back: [hasMuscle(/lats|back|rhomboids/), "back"],
    shoulders: [hasMuscle(/delts|shoulders/), "shoulders"],
    biceps: [hasMuscle(/biceps/), "biceps"],
    triceps: [hasMuscle(/triceps/), "triceps"],
    core: [hasMuscle(/abdominals|obliques|core/), "core"],
  }
  return targets
    .filter((target) => !checks[target][0])
    .map((target) => checks[target][1])
}
