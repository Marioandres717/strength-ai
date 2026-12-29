import { getOnDemandWorkoutDefaultsFn } from "../../functions/getOnDemandWorkoutDefaults"
import { getOnDemandWorkoutFn } from "../../functions/getOnDemandWorkout"
import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"
import { OnDemandWorkoutGeneratePage } from "../../components/on-demand-workouts/OnDemandWorkoutGeneratePage"
export const Route = createFileRoute("/on-demand-workouts/new")({
  ssr: false,
  validateSearch: (input: unknown) =>
    z.object({ from: z.uuid().optional() }).parse(input),
  loaderDeps: ({ search }) => ({ from: search.from }),
  loader: async ({ deps }) => {
    const [defaults, source] = await Promise.allSettled([
      getOnDemandWorkoutDefaultsFn(),
      deps.from
        ? getOnDemandWorkoutFn({ data: { onDemandWorkoutId: deps.from } })
        : null,
    ])
    return {
      defaults: defaults.status === "fulfilled" ? defaults.value : null,
      source: source.status === "fulfilled" ? source.value : null,
    }
  },
  component: Component,
})
function Component() {
  const { defaults, source } = Route.useLoaderData()
  const { from } = Route.useSearch()
  const generationDefaults = source
    ? {
        experience: defaults?.experience ?? ("beginner" as const),
        equipment: source.constraints.equipment,
        timeMinutes: source.constraints.timeMinutes,
        focus: source.focus,
        units: source.units,
      }
    : (defaults ?? undefined)
  return (
    <OnDemandWorkoutGeneratePage
      key={from ?? "new"}
      defaults={generationDefaults}
      initialPrompt={source?.prompt.slice(0, 2000)}
      initialEffort={
        source?.constraints.effort ??
        (source?.snapshot.version === 2 ? source.snapshot.effort : undefined)
      }
      regenerateFromId={from}
    />
  )
}
