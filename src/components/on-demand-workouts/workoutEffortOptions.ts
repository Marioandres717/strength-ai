import type { WorkoutEffort } from "../../types/workout-blocks"

export const effortOptions = [
  { value: "easy", label: "Easy", description: "Light work" },
  { value: "moderate", label: "Moderate", description: "Balanced sets" },
  { value: "hard", label: "Hard", description: "Heavy work" },
  { value: "intense", label: "Intense", description: "Dense supersets" },
] as const satisfies readonly {
  value: WorkoutEffort
  label: string
  description: string
}[]

export function effortLabel(effort: WorkoutEffort): string {
  return (
    effortOptions.find((option) => option.value === effort)?.label ?? effort
  )
}
