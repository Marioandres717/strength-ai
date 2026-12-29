import type { SessionExercise, SessionRun } from "../src/types/session"
import type { WorkoutBlock } from "../src/types/workout-blocks"
import { setKey } from "../src/types/session"

interface SequenceExercise {
  exerciseId?: string
  sets: number
  restSeconds: number
}

export interface WorkoutStep {
  exerciseIndex: number
  setNumber: number
  block?: WorkoutBlock
  blockIndex?: number
  stationNumber: number
  round: number
  recovery: { kind: "set" | "transition" | "round"; seconds: number } | null
  // Equipment changes add setup time without imposing a recovery countdown.
  setupSeconds: number
}

export function buildWorkoutSequence(
  exercises: readonly SequenceExercise[],
  blocks?: readonly WorkoutBlock[] | null
): WorkoutStep[] {
  const steps: WorkoutStep[] = []
  const included = new Set<number>()
  const append = (
    exerciseIndex: number,
    setNumber: number,
    stationNumber: number,
    block?: WorkoutBlock,
    blockIndex?: number
  ) => {
    steps.push({
      exerciseIndex,
      setNumber,
      block,
      blockIndex,
      stationNumber,
      round: setNumber,
      recovery: null,
      setupSeconds: 0,
    })
  }

  for (const [blockIndex, block] of [...(blocks ?? [])]
    .sort((a, b) => a.orderIndex - b.orderIndex)
    .entries()) {
    const indices = block.exerciseIds.flatMap((id) => {
      const index = exercises.findIndex(
        (exercise) => exercise.exerciseId === id
      )
      if (index < 0 || included.has(index)) return []
      included.add(index)
      return [index]
    })
    if (block.format === "straight") {
      for (const [station, index] of indices.entries()) {
        for (let n = 1; n <= exercises[index].sets; n++)
          append(index, n, station + 1, block, blockIndex)
      }
    } else {
      for (let round = 1; round <= block.rounds; round++) {
        for (const [station, index] of indices.entries()) {
          if (round <= exercises[index].sets)
            append(index, round, station + 1, block, blockIndex)
        }
      }
    }
  }
  for (const [index, exercise] of exercises.entries()) {
    if (included.has(index)) continue
    for (let n = 1; n <= exercise.sets; n++) append(index, n, 1)
  }

  for (const [index, step] of steps.entries()) {
    const next = steps[index + 1]
    if (!next) continue
    const { block } = step
    const isPaired = block && block.format !== "straight"
    if (isPaired && next.block === block) {
      step.recovery =
        next.round === step.round
          ? { kind: "transition", seconds: block.transitionSeconds }
          : { kind: "round", seconds: block.recoverySeconds }
    } else {
      if (!isPaired)
        step.recovery = {
          kind: "set",
          seconds: exercises[step.exerciseIndex].restSeconds,
        }
      if (step.exerciseIndex !== next.exerciseIndex)
        step.setupSeconds =
          (block && block === next.block ? block.transitionSeconds : 0) || 60
    }
  }
  return steps
}

export function buildSessionSequence(
  exercises: readonly SessionExercise[],
  blocks?: SessionRun["blocks"]
): WorkoutStep[] {
  return buildWorkoutSequence(
    exercises.map(({ exercise, prescription }) => ({
      ...prescription,
      exerciseId: exercise.id,
    })),
    blocks
  )
}

export function sessionStepKey(
  exercises: readonly SessionExercise[],
  step: WorkoutStep
): string {
  return setKey(exercises[step.exerciseIndex].prescription.ref, step.setNumber)
}

export function getRunSequence(
  run: Pick<SessionRun, "source" | "blocks" | "snapshot" | "exercises">
): WorkoutStep[] {
  const blocks =
    run.source.kind === "on_demand_workout"
      ? (run.blocks ??
        (run.snapshot?.version === 2 ? run.snapshot.blocks : undefined))
      : undefined
  return buildSessionSequence(run.exercises, blocks)
}
