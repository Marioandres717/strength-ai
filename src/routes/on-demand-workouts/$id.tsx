import { createFileRoute } from "@tanstack/react-router"
import { loadDefinition } from "../../lib/workoutPersistence"
import { OnDemandWorkoutPreviewPage } from "../../components/on-demand-workouts/OnDemandWorkoutPreviewPage"
export const Route = createFileRoute("/on-demand-workouts/$id")({
  ssr: false,
  loader: ({ params }) => loadDefinition(params.id),
  component: Component,
})
function Component() {
  const preview = Route.useLoaderData()
  return <OnDemandWorkoutPreviewPage key={preview.id} data={preview} />
}
