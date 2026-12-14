import type { Meta, StoryObj } from "@storybook/react-vite"
import { fn } from "storybook/test"
import { sessionExercise } from "../../stories/fixtures"
import { SetDetailView } from "./SetDetailView"
const meta = {
  title: "Workout Session/Components/Set Detail View",
  component: SetDetailView,
  args: {
    exercise: sessionExercise,
    setNumber: 1,
    totalSets: 3,
    exerciseIndex: 0,
    totalExercises: 1,
    inputWeight: 80,
    units: "kg",
    inputReps: 6,
    inputRir: 2,
    isSubmitting: false,
    errorMessage: null,
    onBack: fn(),
    onWeightChange: fn(),
    onRepsChange: fn(),
    onRirChange: fn(),
    onComplete: fn(),
  },
} satisfies Meta<typeof SetDetailView>
export default meta
type Story = StoryObj<typeof meta>
export const Default: Story = {}
export const NarrowPhone: Story = {
  decorators: [
    (Story) => (
      <div className="w-[288px] max-w-full">
        <Story />
      </div>
    ),
  ],
}
export const Pounds: Story = { args: { units: "lbs", inputWeight: 175 } }
export const WriteError: Story = {
  args: { errorMessage: "Failed to save set. Try again." },
}
export const SavingFinalSet: Story = {
  args: { setNumber: 3, isSubmitting: true },
}
export const FirstWorkout: Story = {
  args: {
    exercise: {
      ...sessionExercise,
      priorPerformance: null,
      prescription: {
        ...sessionExercise.prescription,
        coachNote: null,
        loadBasis: "conservative_estimate",
      },
    },
  },
}
