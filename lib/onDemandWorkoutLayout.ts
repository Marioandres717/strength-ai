import type {
  GenerateOnDemandWorkoutInput,
  OnDemandWorkoutGenerationContext,
} from "../src/types/on-demand-workout"
import type { ExerciseInfo } from "../src/types/session"
import type {
  WorkoutBlock,
  ExerciseTarget,
  BlockFormat,
  BlockPurpose,
} from "../src/types/workout-blocks"
import {
  eligibleSelection,
  matches,
  relevantExercises,
  selectionRequirements,
  validateSelection,
} from "./onDemandSelectionPolicy"
import {
  isCompound,
  isPrimarySquat,
  isPrimaryHinge,
  isDemandingLift,
  workoutProgrammingPolicy,
  validateWorkoutProgramming,
  generationWorkoutDuration,
} from "./onDemandWorkoutProgramming"

type Group = ReturnType<typeof selectionRequirements>["focus"][number]
const direct = (group: Group) => (e: ExerciseInfo) => matches(e, group, true)

// Reserve coverage first. Optional stations can be dropped from the tail
// without exchanging a requested movement for an unrelated one.
export function planLocalLayout(
  input: GenerateOnDemandWorkoutInput,
  context: OnDemandWorkoutGenerationContext
) {
  const policy = workoutProgrammingPolicy(input, context)
  const { focus, timeMinutes } = context.constraints
  const { demanding, compact, lowEnergy, lowerBody, effort, formats } = policy
  const groups = selectionRequirements(input).focus
  const pool = relevantExercises(
    input,
    eligibleSelection(input, context.library)
  )
  // Custom counts and techniques need the general prescription schema.
  if (
    policy.specific ||
    Object.values(formats).includes("requested") ||
    input.tweak
  )
    return
  const mains: ExerciseInfo[] = []
  const accessories: ExerciseInfo[] = []
  const used = new Set<string>()
  function take(list: ExerciseInfo[], match: (e: ExerciseInfo) => boolean) {
    const entry = pool.find((e) => !used.has(e.id) && match(e))
    if (entry) {
      list.push(entry)
      used.add(entry.id)
    }
    return entry
  }
  const heavy = demanding && !lowEnergy
  const weighted = (e: ExerciseInfo) => e.equipment.length > 0
  function takeMain(...preferences: ((entry: ExerciseInfo) => boolean)[]) {
    for (const match of preferences) if (take(mains, match)) return
  }
  if (lowerBody) {
    takeMain(
      (e) => isPrimarySquat(e) && weighted(e) && isDemandingLift(e),
      (e) => isPrimarySquat(e) && weighted(e),
      (e) => e.movement === "squat"
    )
    takeMain(
      isPrimaryHinge,
      (e) => e.movement === "hinge" && !/curl/i.test(e.name)
    )
  } else {
    const main = (e: ExerciseInfo) => isCompound(e) && (!heavy || weighted(e))
    if (groups.includes("back"))
      take(mains, (e) => main(e) && direct("back")(e) && isDemandingLift(e))
    if (!mains.length)
      takeMain((e) => main(e) && isDemandingLift(e), main, isCompound)
    // A restricted gym may offer only heavy rows. Give those their own
    // recovery instead of losing pull coverage in the accessory filter.
    if (
      !groups.length &&
      !mains.some(direct("back")) &&
      !pool.some((e) => direct("back")(e) && !isDemandingLift(e))
    ) {
      takeMain((e) => main(e) && direct("back")(e))
    }
    if (mains.length < 2 && !compact && effort !== "easy" && !lowEnergy) {
      takeMain(
        (e) =>
          main(e) &&
          weighted(e) &&
          (groups.length && !groups.includes("back")
            ? e.movement === mains[0]?.movement
            : e.movement !== mains[0]?.movement),
        (e) => main(e) && e.movement !== mains[0]?.movement
      )
    }
  }
  const targets: Group[] = lowerBody
    ? ["glutes", "hamstrings", "quadriceps", "calves"]
    : groups.length
      ? groups
      : ["back", "chest", "quadriceps", "core", "shoulders", "hamstrings"]
  const coreFinish =
    groups.includes("core") &&
    policy.finishWhenFeasible &&
    formats.circuit !== "excluded"
  const accessory = (e: ExerciseInfo) =>
    !isDemandingLift(e) && (!coreFinish || !direct("core")(e))
  const pick = (group: Group) =>
    take(
      accessories,
      (e) =>
        accessory(e) &&
        direct(group)(e) &&
        e.movement === "isolation" &&
        e.measurement !== "duration"
    ) ?? take(accessories, (e) => accessory(e) && direct(group)(e))
  for (const group of targets) {
    if (!mains.some(direct(group)) && (groups.length || used.size < 4))
      pick(group)
  }
  const targetCount = compact
    ? 4
    : lowEnergy || effort === "easy"
      ? 4
      : effort === "moderate"
        ? 5
        : effort === "hard"
          ? 6
          : 8
  while (used.size < targetCount) {
    const before = used.size
    for (const group of lowerBody
      ? [...targets.slice(1), targets[0]]
      : targets) {
      if (used.size >= targetCount) break
      pick(group)
    }
    if (used.size === before) break
  }
  const closing: ExerciseInfo[] = []
  if (coreFinish) {
    take(closing, (e) => direct("core")(e) && e.measurement === "duration")
    while (closing.length < 4 && take(closing, direct("core"))) {
      /* fill remaining stations */
    }
    closing.reverse()
  } else if (policy.finishWhenFeasible && lowerBody) {
    take(closing, (e) => e.measurement === "duration")
  }
  const budget = timeMinutes * 60
  const pair = heavy && formats.superset !== "excluded" && !compact
  const mainSets = compact
    ? 2
    : heavy
      ? policy.maximumSets
      : lowEnergy || effort === "easy"
        ? 2
        : 3
  const accessorySets = heavy && !compact ? 3 : 2
  function assemble() {
    const blocks: WorkoutBlock[] = []
    const prescriptions = []
    function block(
      entries: ExerciseInfo[],
      purpose: BlockPurpose,
      format: BlockFormat,
      title: string
    ) {
      if (!entries.length) return
      const primary = purpose === "primary"
      const sets = primary ? mainSets : accessorySets
      const straight = format === "straight"
      blocks.push({
        id: String.fromCharCode(65 + blocks.length),
        orderIndex: blocks.length,
        title,
        purpose,
        format,
        exerciseIds: entries.map((e) => e.id),
        rounds: straight ? 1 : sets,
        transitionSeconds: straight ? 60 : format === "circuit" ? 15 : 0,
        recoverySeconds: straight ? 0 : 75,
      })
    }
    block(mains, "primary", "straight", "Main lifts")
    // Order stations before forming pairs. Never split a completed block.
    const remaining = [...accessories].sort(
      (a, b) => Number(isCompound(b)) - Number(isCompound(a))
    )
    while (pair && remaining.length >= 2) {
      const first = remaining.shift()
      if (!first) break
      const partner = remaining.findIndex(
        (e) =>
          isCompound(e) === isCompound(first) &&
          (lowerBody
            ? e.primaryMuscles[0] !== first.primaryMuscles[0]
            : e.primaryMuscles[0] === first.primaryMuscles[0])
      )
      const second = remaining.splice(Math.max(0, partner), 1)[0]
      const finish =
        policy.finishWhenFeasible && !remaining.length && !lowerBody
      block(
        [first, second],
        finish ? "finisher" : "accessory",
        "superset",
        finish ? "Paired finisher" : "Accessory superset"
      )
    }
    block(remaining, "accessory", "straight", "Supporting work")
    if (closing.length >= 3)
      block(closing, "accessory", "circuit", "Core circuit")
    else block(closing, "finisher", "straight", "Closing challenge")
    for (const b of blocks) {
      for (const exerciseId of b.exerciseIds) {
        const entry = pool.find((e) => e.id === exerciseId)
        if (!entry) return
        const primary = b.purpose === "primary"
        const max = primary ? (focus === "strength" ? 6 : heavy ? 8 : 10) : 12
        const timed = entry.measurement === "duration"
        const target: ExerciseTarget = timed
          ? { kind: "duration", minSeconds: 30, maxSeconds: 45 }
          : { kind: "reps", min: max - 2, max }
        prescriptions.push({
          exerciseId,
          sets: primary ? mainSets : accessorySets,
          target,
          repRange: timed ? "1-1" : max - 2 + "-" + max,
          rirTarget: timed ? 0 : policy.minimumRir,
          restSeconds: primary
            ? Math.max(policy.primaryRecoverySeconds, heavy ? 120 : 90)
            : 75,
          loadKg: timed ? 0 : context.baselines[exerciseId].loadKg,
        })
      }
    }
    if (!prescriptions.length) return
    const duration = generationWorkoutDuration(prescriptions, blocks, context)
    return { exercises: prescriptions, blocks, duration }
  }
  let plan = assemble()
  while (
    plan &&
    (plan.duration > budget ||
      plan.exercises.length > 12 ||
      plan.exercises.reduce((n, e) => n + e.sets, 0) > 40)
  ) {
    if (accessories.length) accessories.pop()
    else if (mains.length > 1) mains.pop()
    else return
    plan = assemble()
  }
  if (
    !plan ||
    validateSelection(input, context.library, plan.exercises, context).length ||
    validateWorkoutProgramming(input, context, plan.exercises, plan.blocks)
      .length
  )
    return
  const slots = plan.exercises.map((p, index) => {
    const first = pool.find((e) => e.id === p.exerciseId)
    if (!first) throw new Error("Missing layout exercise")
    const choices = [first]
    for (const e of pool) {
      if (
        used.has(e.id) ||
        e.movement !== first.movement ||
        isCompound(e) !== isCompound(first) ||
        e.primaryMuscles[0] !== first.primaryMuscles[0] ||
        e.measurement !== first.measurement ||
        e.unilateral !== first.unilateral ||
        isDemandingLift(e) !== isDemandingLift(first) ||
        weighted(e) !== weighted(first) ||
        isPrimaryHinge(e) !== isPrimaryHinge(first) ||
        isPrimarySquat(e) !== isPrimarySquat(first)
      )
        continue
      choices.push(e)
      used.add(e.id)
    }
    return { key: "exercise" + (index + 1), choices, prescription: p }
  })
  return { slots, blocks: plan.blocks, duration: plan.duration }
}
