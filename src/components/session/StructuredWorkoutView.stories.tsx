import type { Meta, StoryObj } from "@storybook/react-vite"
import {
  fixtureLoggedBefore,
  fixtureStepIndex,
  structuredRun,
  structuredSteps,
} from "./structuredSession.fixture"
import {
  StructuredRecoveryView,
  StructuredSetView,
} from "./StructuredWorkoutView"
import { SessionHeader } from "./SessionHeader"

function stepExample(exerciseId: string, round: number) {
  const index = fixtureStepIndex(exerciseId, round)
  const step = structuredSteps[index]
  return {
    index,
    step,
    next: structuredSteps[index + 1],
    exercises: structuredRun.exercises,
    loggedSets: fixtureLoggedBefore(index),
    units: structuredRun.units,
    inputWeight:
      structuredRun.exercises[step.exerciseIndex].prescription.loadKg,
    inputReps: exerciseId === "pushups" ? 16 : 13,
    inputRir: 1,
  }
}

const meta = {
  title: "Workout Session/Execution/Structured Sets",
  component: StructuredSetView,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story, context) => {
      const { step, exercises, units } = context.args
      return (
        <div className="workout-execution workout-shell flex flex-col">
          <div className="workout-frame mx-auto flex flex-1 flex-col">
            <SessionHeader
              title={structuredRun.title}
              currentExerciseIndex={step.exerciseIndex}
              totalExercises={exercises.length}
              elapsedSeconds={2085}
              totalVolumeKg={3360}
              units={units}
              step={step}
            />
            <Story />
          </div>
        </div>
      )
    },
  ],
  args: {
    ...stepExample("pushups", 2),
    isSubmitting: false,
    onBack: () => undefined,
    onWeightChange: () => undefined,
    onRepsChange: () => undefined,
    onRirChange: () => undefined,
    onComplete: () => undefined,
  },
} satisfies Meta<typeof StructuredSetView>

export default meta
type Story = StoryObj<typeof meta>

export const SupersetStart: Story = {}
export const BandResistance: Story = {
  args: {
    exercises: structuredRun.exercises.map((entry) =>
      entry.exercise.id === "pushups"
        ? {
            ...entry,
            exercise: {
              ...entry.exercise,
              name: "Band Overhead Press",
              equipment: ["resistance band"],
              primaryMuscles: ["front delts", "triceps"],
            },
            prescription: {
              ...entry.prescription,
              loadKg: 0,
              loadBasis: "bodyweight",
              coachNote:
                "Choose band tension that leaves the target reps in reserve.",
            },
          }
        : entry
    ),
  },
}
export const SupersetEnd: Story = { args: stepExample("fly", 2) }
export const CircuitStation: Story = { args: stepExample("crunch", 2) }
export const PairedFinisher: Story = { args: stepExample("cable-curl", 3) }

const exampleRecovery = (
  exerciseId: string,
  round: number,
  secondsRemaining: number
): Story => {
  const example = stepExample(exerciseId, round)
  return {
    args: example,
    render: (args) => (
      <StructuredRecoveryView
        {...args}
        loggedSets={fixtureLoggedBefore(example.index + 1)}
        following={structuredSteps[example.index + 2]}
        secondsRemaining={secondsRemaining}
        secondsTotal={example.step.recovery?.seconds ?? 0}
        onAdjust={() => undefined}
        onSkip={() => undefined}
      />
    ),
  }
}

export const SupersetRest: Story = exampleRecovery("fly", 2, 52)
export const CircuitTransition: Story = exampleRecovery("crunch", 2, 18)
