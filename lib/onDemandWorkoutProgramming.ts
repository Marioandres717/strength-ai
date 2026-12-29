import type { ExerciseInfo } from "../src/types/session"
import type {
  GenerateOnDemandWorkoutInput,
  OnDemandWorkoutGenerationContext,
} from "../src/types/on-demand-workout"
import type {
  ExerciseTarget,
  WorkoutBlock,
  WorkoutEffort,
} from "../src/types/workout-blocks"
import {
  estimateOnDemandWorkoutDuration,
  orderOnDemandWorkoutExercises,
} from "./onDemandWorkoutDuration"
import {
  eligibleSelection,
  namedExerciseRequests,
  parseExplicitSetCount,
  relevantExercises,
  selectionRequirements,
} from "./onDemandSelectionPolicy"

const effortPolicies = {
  easy: { minimumSets: 2, maximumSets: 3, minimumRir: 3, maximumRir: 4 },
  moderate: { minimumSets: 2, maximumSets: 3, minimumRir: 2, maximumRir: 3 },
  hard: { minimumSets: 3, maximumSets: 4, minimumRir: 1, maximumRir: 2 },
  intense: { minimumSets: 3, maximumSets: 4, minimumRir: 1, maximumRir: 2 },
} satisfies Record<WorkoutEffort, object>

function formatPreference(input: GenerateOnDemandWorkoutInput) {
  const text = `${input.prompt}. ${input.tweak ?? ""}`.replace(/[‘’]/g, "'")
  const straightOnly =
    /\b(?:only straight sets|straight sets only|(?:all|just) straight sets)\b/i.test(
      text
    )
  const formats = (name: "superset" | "circuit" | "finisher") => {
    const excluded = new RegExp(
      `\\b(?:no|without|avoid|skip|exclude|do not use|don't use)\\s+(?:(?:any|the)\\s+)?${name}s?\\b`,
      "i"
    ).test(text)
    const requested = new RegExp(
      `\\b(?:use|include|as|with|add|want)\\s+(?:(?:an?|some|the)\\s+)?${name}s?\\b`,
      "i"
    ).test(text)
    return (straightOnly && name !== "finisher") || excluded
      ? "excluded"
      : requested
        ? "requested"
        : "optional"
  }
  const superset = formats("superset")
  const circuit = formats("circuit")
  return {
    superset,
    circuit:
      superset === "excluded" && circuit === "optional" ? "excluded" : circuit,
    finisher: formats("finisher"),
  }
}

export function workoutProgrammingPolicy(
  input: GenerateOnDemandWorkoutInput,
  context: OnDemandWorkoutGenerationContext
) {
  const {
    effort = "moderate",
    energy,
    timeMinutes,
    focus,
  } = context.constraints
  const lowEnergy = energy != null && energy <= 2
  const demanding = effort === "hard" || effort === "intense"
  const compact = timeMinutes <= 30
  const advanced = context.profile.experience === "advanced"
  const { minimumSets, maximumSets, minimumRir, maximumRir } =
    effortPolicies[effort]
  const formats = formatPreference(input)
  const request = `${input.prompt}. ${input.tweak ?? ""}`.toLowerCase()
  const count = "(\\d+|one|two|three|four|five|six|seven|eight|nine|ten)"
  const setsPerExercise = parseExplicitSetCount(
    new RegExp(`\\b${count} sets? (?:each|per exercise)\\b`).exec(request)?.[1]
  )
  const totalSets = parseExplicitSetCount(
    new RegExp(`\\b(?:${count} sets? total|total of ${count} sets?)\\b`)
      .exec(request)
      ?.slice(1)
      .find(Boolean)
  )
  const restricted =
    formats.superset === "excluded" || formats.circuit === "excluded"
  const specific =
    namedExerciseRequests(input, context.library).some(
      (entry) => !entry.excluded
    ) ||
    setsPerExercise !== undefined ||
    totalSets !== undefined ||
    /\b(?:exactly|only|just)\s+(?:\w+\s+)?(?:sets?|exercises?)\b/i.test(request)
  const groups = selectionRequirements(input).focus
  return {
    effort,
    lowEnergy,
    demanding,
    compact,
    advanced,
    formats,
    setsPerExercise,
    totalSets,
    specific,
    lowerBody: groups.includes("legs"),
    minimumSets: compact || lowEnergy ? 2 : minimumSets,
    maximumSets: lowEnergy ? 3 : maximumSets,
    minimumRir: lowEnergy
      ? 3
      : Math.max(minimumRir, context.profile.experience === "beginner" ? 2 : 1),
    maximumRir: lowEnergy
      ? 4
      : Math.max(maximumRir, context.profile.experience === "beginner" ? 3 : 2),
    allowIsolationFailure: effort === "intense" && advanced && !lowEnergy,
    primaryRecoverySeconds: focus === "strength" ? 120 : 75,
    encourageHeavyOpening: demanding && !lowEnergy && !specific,
    pairingGoal:
      lowEnergy || compact || specific || restricted
        ? 0
        : effort === "intense" && advanced && timeMinutes >= 60
          ? 2
          : demanding
            ? 1
            : 0,
    finishWhenFeasible:
      effort === "intense" &&
      !lowEnergy &&
      !compact &&
      !specific &&
      !restricted &&
      formats.finisher !== "excluded" &&
      advanced &&
      timeMinutes >= 60,
  }
}

interface Prescription {
  exerciseId: string
  sets: number
  repRange: string
  rirTarget: number
  loadKg: number
  restSeconds: number
  target?: ExerciseTarget | null
}

export function generationWorkoutDuration(
  exercises: Prescription[],
  blocks: WorkoutBlock[] | undefined,
  context: OnDemandWorkoutGenerationContext
): number {
  const catalog = new Map(context.library.map((entry) => [entry.id, entry]))
  if (!context.constraints.effort) {
    return estimateOnDemandWorkoutDuration(
      orderOnDemandWorkoutExercises(
        exercises,
        ({ exerciseId }) => catalog.get(exerciseId)?.movement
      ).map(({ sets, repRange, restSeconds }) => ({
        sets,
        repRange,
        restSeconds,
      }))
    )
  }
  return estimateOnDemandWorkoutDuration(
    exercises.map((entry) => ({
      ...entry,
      unilateral: catalog.get(entry.exerciseId)?.unilateral,
    })),
    blocks
  )
}

export const isPrimaryHinge = (entry: ExerciseInfo) =>
  entry.movement === "hinge" &&
  !/curl|pull-through|glute bridge|hip thrust/i.test(entry.name)
export const isPrimarySquat = (entry: ExerciseInfo) =>
  entry.movement === "squat" && /\bsquat\b|\bleg press\b/i.test(entry.name)
export const isCompound = (entry: ExerciseInfo) =>
  ["push", "pull", "squat", "hinge"].includes(entry.movement) &&
  !/\b(?:face pulls?|leg curl)\b/i.test(entry.name)
export const isDemandingLift = (entry: ExerciseInfo) =>
  isPrimaryHinge(entry) ||
  (isPrimarySquat(entry) && !/bodyweight|goblet/i.test(entry.name)) ||
  (isCompound(entry) && entry.equipment.includes("barbell"))
const isKneeDominant = (entry: ExerciseInfo) => entry.movement === "squat"
const isHipDominant = (entry: ExerciseInfo) =>
  entry.movement === "hinge" && !/curl/i.test(entry.name)
const primaryMuscle = (entry: ExerciseInfo, muscle: string) =>
  entry.primaryMuscles[0]?.toLowerCase().includes(muscle) ?? false

export function orderedWorkoutPrescriptions<T extends { exerciseId: string }>(
  exercises: T[],
  blocks: WorkoutBlock[]
): T[] {
  const byId = new Map(exercises.map((entry) => [entry.exerciseId, entry]))
  return [...blocks]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .flatMap((block) => block.exerciseIds.flatMap((id) => byId.get(id) ?? []))
}

export function validateWorkoutProgramming(
  input: GenerateOnDemandWorkoutInput,
  context: OnDemandWorkoutGenerationContext,
  exercises: Prescription[],
  blocks: WorkoutBlock[] | undefined
): string[] {
  if (!blocks?.length)
    return ["Supply workout blocks covering every prescribed exercise."]
  const errors: string[] = []
  const orderedBlocks = [...blocks].sort((a, b) => a.orderIndex - b.orderIndex)
  const memberIds = orderedBlocks.flatMap((block) => block.exerciseIds)
  const byId = new Map(exercises.map((entry) => [entry.exerciseId, entry]))
  const catalog = new Map(context.library.map((entry) => [entry.id, entry]))
  const policy = workoutProgrammingPolicy(input, context)
  const available = relevantExercises(
    input,
    eligibleSelection(input, context.library)
  )
  const selected = memberIds.flatMap((id) => catalog.get(id) ?? [])
  if (
    new Set(orderedBlocks.map(({ id }) => id)).size !== blocks.length ||
    orderedBlocks.some(({ orderIndex }, index) => orderIndex !== index)
  )
    errors.push(
      "Use a unique ID and a consecutive zero-based orderIndex for every block."
    )
  if (
    memberIds.length !== byId.size ||
    new Set(memberIds).size !== byId.size ||
    memberIds.some((id) => !byId.has(id))
  )
    errors.push(
      "Each prescribed exercise must appear exactly once across all workout blocks."
    )

  const explicitlyNamed = namedExerciseRequests(input, context.library)
  if (
    policy.totalSets &&
    exercises.reduce((count, { sets }) => count + sets, 0) !== policy.totalSets
  )
    errors.push(`Use exactly ${policy.totalSets} total working sets.`)
  let isolationFailureCount = 0
  for (const prescription of exercises) {
    const entry = catalog.get(prescription.exerciseId)
    if (!entry) continue
    const { target } = prescription
    const label = entry.name
    if (target?.kind !== (entry.measurement ?? "reps")) {
      errors.push(`Use a ${entry.measurement ?? "reps"} target for ${label}.`)
    } else if (target.kind === "duration") {
      if (
        target.minSeconds > target.maxSeconds ||
        prescription.repRange !== "1-1" ||
        prescription.loadKg !== 0 ||
        prescription.rirTarget !== 0
      )
        errors.push(
          `Use an ascending hold range, a "1-1" repRange placeholder, zero load and zero RIR for ${label}.`
        )
    } else if (
      target.min > target.max ||
      prescription.repRange !== `${target.min}-${target.max}`
    ) {
      errors.push(`Match repRange to the ascending rep target for ${label}.`)
    }
    const exactSets =
      explicitlyNamed.find(({ exercise }) => exercise.id === entry.id)?.sets ??
      policy.setsPerExercise
    if (exactSets && prescription.sets !== exactSets)
      errors.push(`Prescribe exactly ${exactSets} sets of ${label}.`)
    if (
      prescription.sets > policy.maximumSets &&
      exactSets !== prescription.sets &&
      policy.totalSets === undefined
    )
      errors.push(
        `Use at most ${policy.maximumSets} sets of ${label} for this effort and readiness.`
      )
    if (target?.kind === "duration") continue
    if (
      prescription.rirTarget === 0 &&
      policy.allowIsolationFailure &&
      entry.movement === "isolation"
    ) {
      isolationFailureCount++
    } else if (
      prescription.rirTarget < policy.minimumRir ||
      prescription.rirTarget > policy.maximumRir
    ) {
      errors.push(
        `Use ${policy.minimumRir}–${policy.maximumRir} RIR for ${label} at this effort and readiness.`
      )
    }
  }
  if (isolationFailureCount > 1)
    errors.push("Limit zero RIR to one isolation exercise.")

  let sawAccessory = false
  let sawIsolation = false
  for (const block of orderedBlocks) {
    const members = block.exerciseIds.flatMap((id) => catalog.get(id) ?? [])
    // Alternating stations stay together. A later block must not introduce
    // another compound once isolation work has begun.
    if (sawIsolation && members.some(isCompound))
      errors.push(
        `Put compounds before isolations across blocks. Move ${block.title} earlier.`
      )
    if (members.some((entry) => entry.movement === "isolation"))
      sawIsolation = true
    const prescriptions = block.exerciseIds.flatMap((id) => byId.get(id) ?? [])
    if (
      block.purpose === "primary" &&
      (sawAccessory || block.format !== "straight")
    )
      errors.push(
        "Keep primary work in straight sets before accessory and finisher blocks."
      )
    if (block.purpose !== "primary") sawAccessory = true
    if (
      block.purpose === "finisher" &&
      (block.format === "circuit" ||
        policy.formats.finisher === "excluded" ||
        (policy.lowEnergy && policy.formats.finisher !== "requested"))
    )
      errors.push(
        "Use a straight or paired finisher only when readiness supports it."
      )
    if (block.format === "straight") {
      if (block.rounds !== 1 || block.recoverySeconds !== 0)
        errors.push(
          "Straight blocks use one pass and individual set recovery. Set rounds to 1 and recoverySeconds to 0."
        )
      const firstIsolation = members.findIndex(
        (entry) => entry.movement === "isolation"
      )
      if (
        firstIsolation !== -1 &&
        members.slice(firstIsolation + 1).some(isCompound)
      )
        errors.push(`Put compounds before isolations within ${block.title}.`)
      if (
        block.purpose === "primary" &&
        policy.encourageHeavyOpening &&
        prescriptions.some((entry) => {
          const exercise = catalog.get(entry.exerciseId)
          return (
            exercise &&
            entry.sets > 1 &&
            isDemandingLift(exercise) &&
            entry.restSeconds < policy.primaryRecoverySeconds
          )
        })
      )
        errors.push(
          `Use at least ${policy.primaryRecoverySeconds} seconds of rest for heavy primary lifts.`
        )
      if (
        block.purpose === "primary" &&
        policy.encourageHeavyOpening &&
        !policy.compact &&
        prescriptions.some((entry) => {
          const exercise = catalog.get(entry.exerciseId)
          return (
            exercise &&
            isDemandingLift(exercise) &&
            entry.sets < policy.minimumSets
          )
        })
      )
        errors.push(
          `Use at least ${policy.minimumSets} sets on the main demanding lifts.`
        )
      continue
    }
    const stations = block.exerciseIds.length
    if (
      (block.format === "superset" && stations !== 2) ||
      (block.format === "circuit" && (stations < 3 || stations > 4))
    )
      errors.push(
        `Give ${block.title} ${block.format === "superset" ? "two" : "three or four"} stations.`
      )
    if (prescriptions.some(({ sets }) => sets !== block.rounds))
      errors.push(`Match each exercise's sets to the rounds in ${block.title}.`)
    if (block.rounds > 1 && block.recoverySeconds < 30)
      errors.push(`Allow at least 30 seconds between rounds in ${block.title}.`)
    if (members.filter(isDemandingLift).length > 1)
      errors.push(`Separate the demanding compound lifts in ${block.title}.`)
    if (
      policy.formats[block.format] === "excluded" ||
      (policy.effort === "easy" &&
        policy.formats[block.format] !== "requested") ||
      (policy.lowEnergy && policy.formats[block.format] !== "requested")
    )
      errors.push(
        `Use straight sets instead of the ${block.format} in ${block.title} for these constraints.`
      )
  }
  for (const format of ["superset", "circuit"] as const)
    if (
      policy.formats[format] === "requested" &&
      !blocks.some((block) => block.format === format)
    )
      errors.push(`Include the requested ${format}.`)
  if (
    policy.formats.finisher === "requested" &&
    !blocks.some(({ purpose }) => purpose === "finisher")
  )
    errors.push("Include the requested finisher.")

  const primary = orderedBlocks[0]
  const opening = catalog.get(primary.exerciseIds[0])
  if (policy.lowerBody && !policy.specific) {
    const hasSeparateHinge = selected.some(isHipDominant)
    if (available.some(isKneeDominant) && !selected.some(isKneeDominant))
      errors.push(
        "Include a knee-dominant squat, lunge or leg press for lower-body work."
      )
    if (available.some(isHipDominant) && !hasSeparateHinge)
      errors.push(
        "Include a separate hip-dominant movement for lower-body work."
      )
    if (policy.encourageHeavyOpening && available.some(isPrimarySquat)) {
      if (primary.purpose !== "primary" || !opening || !isPrimarySquat(opening))
        errors.push(
          "Open the lower-body workout with a challenging squat or leg press in a straight primary block."
        )
      const secondMain = available.some(isPrimaryHinge) && !policy.compact
      if (
        secondMain &&
        !orderedBlocks.some(
          (block) =>
            block.purpose === "primary" &&
            block.exerciseIds.some((id) => {
              const entry = catalog.get(id)
              return entry && isPrimaryHinge(entry)
            })
        )
      )
        errors.push(
          "Give the separate hip hinge its own straight sets before lower-body accessory work."
        )
    }
    if (policy.demanding && !policy.compact && !policy.lowEnergy)
      for (const muscle of ["quadriceps", "hamstrings", "glutes"])
        if (
          available.some((entry) => primaryMuscle(entry, muscle)) &&
          !selected.some((entry) => primaryMuscle(entry, muscle))
        )
          errors.push(
            `Include a separate exercise directly targeting ${muscle}.`
          )
  } else if (
    policy.encourageHeavyOpening &&
    !policy.compact &&
    available.some(
      (entry) => isCompound(entry) && entry.equipment.length > 0
    ) &&
    (primary.purpose !== "primary" ||
      !opening ||
      !isCompound(opening) ||
      opening.equipment.length === 0)
  )
    errors.push("Open with a relevant compound in a straight primary block.")

  const pairings = blocks.filter(
    (block) => block.format === "superset" && block.purpose !== "primary"
  ).length
  if (
    available.filter((entry) => !isDemandingLift(entry)).length >=
      2 * policy.pairingGoal &&
    pairings < policy.pairingGoal
  )
    errors.push(
      `Use at least ${policy.pairingGoal} practical accessory or finisher supersets.`
    )

  const closing = orderedBlocks.at(-1)
  if (
    policy.finishWhenFeasible &&
    available.length >= 6 &&
    closing?.purpose !== "finisher"
  ) {
    const coreFinish =
      !policy.lowerBody &&
      closing?.format === "circuit" &&
      closing.exerciseIds.every((id) =>
        catalog.get(id)?.primaryMuscles.includes("abdominals")
      )
    if (!coreFinish)
      errors.push(
        "Close the intense workout with a dedicated challenge, such as a finisher or core circuit."
      )
  }
  return errors
}
