import { useEffect } from "react"
import { useRouter } from "@tanstack/react-router"
import { createFileRoute } from "@tanstack/react-router"
import { loadWorkoutFeedback } from "../../lib/workoutPersistence"
import { FeedbackPage } from "../../components/feedback/FeedbackPage"
import { WorkoutCompletePage } from "../../components/feedback/WorkoutCompletePage"

export const Route = createFileRoute("/feedback/$id")({
  ssr: false,
  validateSearch: (search): { step?: "feedback" } => ({
    step: search.step === "feedback" ? "feedback" : undefined,
  }),
  loader: ({ params }) => loadWorkoutFeedback(params.id),
  component: Component,
})

function Component() {
  const data = Route.useLoaderData()
  const { step } = Route.useSearch()
  const router = useRouter()
  useEffect(() => {
    if (!data.pendingSync) return
    const update = () => {
      void router.invalidate()
    }
    window.addEventListener("strength-sync-status", update)
    // Completion can be acknowledged between the loader and effect subscription.
    update()
    return () => window.removeEventListener("strength-sync-status", update)
  }, [data.pendingSync, router])
  return step === "feedback" ? (
    <FeedbackPage key={data.workoutLogId} {...data} />
  ) : (
    <WorkoutCompletePage {...data} />
  )
}
