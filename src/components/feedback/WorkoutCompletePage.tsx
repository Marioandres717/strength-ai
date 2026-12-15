import { Link } from "@tanstack/react-router"
import { ArrowRightIcon, CheckIcon, TrendingUpIcon } from "lucide-react"
import type { GetFeedbackDataResult } from "../../functions/getFeedbackData"
import { formatWeight } from "../../lib/weightUnits"
import { Button } from "../ui/button"
import { WorkoutMetrics } from "./WorkoutMetrics"
import "./workoutCloseout.css"

export function WorkoutCompletePage({
  workoutLogId,
  sessionName,
  progressionChanges,
  telemetry,
  units,
  returnTo = "/",
  pendingSync = false,
}: GetFeedbackDataResult) {
  return (
    <main className="workout-closeout">
      <div className="relative isolate mx-auto flex w-full max-w-[430px] flex-1 flex-col overflow-hidden px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -z-10 size-80 -translate-x-1/2 rounded-full bg-(--closeout-mint)/10 blur-[100px]"
        />
        <header className="flex min-h-8 items-center gap-2">
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full bg-(--closeout-mint)"
          />
          <p className="closeout-label break-words">{sessionName}</p>
        </header>

        <section className="flex flex-col items-center pt-4 pb-7 text-center">
          <div
            aria-hidden="true"
            className="mb-5 grid size-24 place-items-center rounded-full border border-(--closeout-mint)/30 p-2 text-(--closeout-mint)"
          >
            <div className="grid size-full place-items-center rounded-full border border-(--closeout-mint)/70 bg-(--closeout-mint)/10 shadow-[0_0_28px_#00e5be38]">
              <CheckIcon className="size-9" strokeWidth={2.75} />
            </div>
          </div>
          <h1 className="text-[28px] leading-tight font-extrabold tracking-tight sm:text-[32px]">
            Session Complete!
          </h1>
          <p role="status" className="mt-2 text-xs text-(--closeout-muted)">
            {pendingSync
              ? "Saved on this device; sync pending. Program results will be available after sync."
              : "Workout logged"}
          </p>
        </section>

        <section aria-labelledby="workout-metrics-heading">
          <h2 id="workout-metrics-heading" className="closeout-label mb-2.5">
            Workout Telemetry
          </h2>
          <WorkoutMetrics telemetry={telemetry} units={units} />
        </section>

        {progressionChanges.length > 0 && (
          <section
            aria-labelledby="load-progressions-heading"
            className="closeout-card mt-4 p-3.5"
          >
            <h2
              id="load-progressions-heading"
              className="closeout-label mb-1 flex items-center gap-2 text-(--closeout-mint)"
            >
              <TrendingUpIcon aria-hidden="true" className="size-4" />
              Load Progressions
            </h2>
            <ul className="divide-y divide-(--closeout-line)">
              {progressionChanges.map((change) => (
                <li key={change.plannedExerciseId} className="py-2 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-sm font-bold">
                    <span>{change.exerciseName || "Exercise"}</span>
                    <span className="flex items-center gap-1.5 tabular-nums">
                      <span className="text-(--closeout-muted)">
                        {formatWeight(change.oldLoadKg, units)}
                      </span>
                      <span className="sr-only">to</span>
                      <ArrowRightIcon aria-hidden="true" className="size-3" />
                      <span className="text-(--closeout-mint)">
                        {formatWeight(change.newLoadKg, units)}
                      </span>
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-(--closeout-muted)">
                    {change.reason}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <footer className="mt-auto flex flex-col gap-2.5 pt-6">
          <Button
            asChild
            className="closeout-primary h-14 rounded-xl text-base font-extrabold"
          >
            <Link
              to="/feedback/$id"
              params={{ id: workoutLogId }}
              search={{ step: "feedback" }}
            >
              Log Feedback &amp; Finish
              <ArrowRightIcon aria-hidden="true" />
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="h-11 rounded-xl border-(--closeout-line) bg-transparent text-(--closeout-muted) hover:bg-(--closeout-elevated) hover:text-white dark:border-(--closeout-line) dark:bg-transparent dark:hover:bg-(--closeout-elevated)"
          >
            <Link to={returnTo}>
              {returnTo === "/"
                ? "Return to Dashboard"
                : "Return to Workout Library"}
            </Link>
          </Button>
        </footer>
      </div>
    </main>
  )
}
