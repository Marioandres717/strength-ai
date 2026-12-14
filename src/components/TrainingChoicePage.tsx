import { Link, useRouter } from "@tanstack/react-router"
import { ArrowRight } from "lucide-react"
import { useState } from "react"
import { generatePlanFromProfileFn } from "../functions/generatePlanFromProfile"
import { PlanGenerationStatus } from "./PlanGenerationScreen"
import { Alert, AlertDescription } from "./ui/alert"
import "./onboarding.css"

export function TrainingChoicePage({
  generatePlan = generatePlanFromProfileFn,
}: {
  generatePlan?: () => ReturnType<typeof generatePlanFromProfileFn>
}) {
  const router = useRouter()
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState(false)

  async function buildPlan() {
    if (generating) return
    setGenerating(true)
    setError(false)
    try {
      await generatePlan()
      await router.invalidate()
    } catch {
      setError(true)
    } finally {
      setGenerating(false)
    }
  }

  return (
    <main className="training-choice min-h-[calc(100dvh-3.5rem)]">
      {generating ? (
        <div className="flex min-h-[calc(100dvh-3.5rem)]" role="status">
          <PlanGenerationStatus />
        </div>
      ) : (
        <div className="onboarding-column grid gap-4 pt-7 pb-8">
          <h1 className="onboarding-heading mb-2 text-balance">
            How do you want to train?
          </h1>
          <Link
            to="/on-demand-workouts/new"
            className="training-choice-action training-choice-primary"
            aria-labelledby="workout-choice-title"
            aria-describedby="workout-choice-description"
          >
            <span className="grid gap-1">
              <span id="workout-choice-title">Generate a Workout</span>
              <span
                id="workout-choice-description"
                className="training-choice-description"
              >
                Get a single session based on your goals, equipment, and time.
              </span>
            </span>
            <ArrowRight aria-hidden="true" className="size-5" />
          </Link>
          <button
            type="button"
            className="training-choice-action"
            aria-labelledby="plan-choice-title"
            aria-describedby="plan-choice-description"
            onClick={() => void buildPlan()}
          >
            <span className="grid gap-1">
              <span id="plan-choice-title">Build a 4-Week Plan</span>
              <span
                id="plan-choice-description"
                className="training-choice-description"
              >
                Follow a structured program with a weekly schedule and
                progression.
              </span>
            </span>
            <ArrowRight aria-hidden="true" className="size-5" />
          </button>
          {error && (
            <Alert className="onboarding-error">
              <AlertDescription>
                Could not build your program. Try again.
              </AlertDescription>
            </Alert>
          )}
        </div>
      )}
    </main>
  )
}
