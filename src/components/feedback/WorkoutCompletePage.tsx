import { Link } from "@tanstack/react-router"
import {
  ArrowRightIcon,
  CheckIcon,
  CircleCheck,
  TrendingUpIcon,
} from "lucide-react"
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
  onDemandSummary,
}: GetFeedbackDataResult) {
  return (
    <main className="workout-closeout">
      <div className="relative isolate mx-auto flex w-full max-w-[430px] flex-1 flex-col overflow-hidden px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div
          aria-hidden="true"
          className="bg-mint/10 pointer-events-none absolute -top-24 left-1/2 -z-10 size-80 -translate-x-1/2 rounded-full blur-[100px]"
        />
        <header className="flex min-h-8 items-center gap-2">
          <span
            aria-hidden="true"
            className="bg-mint size-2 shrink-0 rounded-full"
          />
          <p className="section-label break-words">{sessionName}</p>
        </header>

        <section className="flex flex-col items-center pt-4 pb-7 text-center">
          <div
            aria-hidden="true"
            className="border-mint/30 text-mint mb-5 grid size-24 place-items-center rounded-full border p-2"
          >
            <div className="border-mint/70 bg-mint/10 grid size-full place-items-center rounded-full border shadow-[0_0_28px_#00e5be38]">
              <CheckIcon className="size-9" strokeWidth={2.75} />
            </div>
          </div>
          <h1 className="text-[28px] leading-tight font-extrabold tracking-tight sm:text-[32px]">
            {onDemandSummary ? "Workout complete" : "Session Complete!"}
          </h1>
          {onDemandSummary?.effort && (
            <p className="closeout-card mt-2 rounded-full px-3 py-1.5 text-xs text-zinc-300">
              {sessionName} ·{" "}
              <span className="font-bold capitalize">
                {onDemandSummary.effort}
              </span>
            </p>
          )}
          <p role="status" className="text-secondary-text mt-2 text-xs">
            {pendingSync
              ? onDemandSummary
                ? "Saved on this device. Sync pending."
                : "Saved on this device; sync pending. Program results will be available after sync."
              : "Workout logged"}
          </p>
        </section>

        <section aria-labelledby="workout-metrics-heading">
          <h2 id="workout-metrics-heading" className="section-label mb-2.5">
            Workout Telemetry
          </h2>
          <WorkoutMetrics
            telemetry={telemetry}
            units={units}
            onDemandSummary={onDemandSummary}
          />
        </section>

        {onDemandSummary && onDemandSummary.blocks.length > 0 && (
          <section aria-labelledby="workout-breakdown" className="mt-4">
            <h2 id="workout-breakdown" className="section-label mb-2">
              Workout breakdown
            </h2>
            <ol className="closeout-card divide-y divide-(--color-edge-panel) px-3.5">
              {onDemandSummary.blocks.map((block, index) => (
                <li
                  key={block.id}
                  className="flex flex-wrap items-center gap-2.5 py-2.5"
                >
                  <span
                    aria-hidden="true"
                    className="bg-elevated grid size-7 shrink-0 place-items-center rounded-lg text-xs font-bold text-zinc-300"
                  >
                    {String.fromCharCode(65 + index)}
                  </span>
                  <span className="flex-1 text-sm font-bold">
                    {block.title}
                  </span>
                  {block.completed && (
                    <span className="text-mint flex items-center gap-1 text-xs font-semibold">
                      <CircleCheck className="size-4" aria-hidden="true" />{" "}
                      Completed
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}

        {progressionChanges.length > 0 && (
          <section
            aria-labelledby="load-progressions-heading"
            className="closeout-card mt-4 p-3.5"
          >
            <h2
              id="load-progressions-heading"
              className="section-label text-mint mb-1 flex items-center gap-2"
            >
              <TrendingUpIcon aria-hidden="true" className="size-4" />
              Load Progressions
            </h2>
            <ul className="divide-y divide-(--color-edge-panel)">
              {progressionChanges.map((change) => (
                <li key={change.plannedExerciseId} className="py-2 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-sm font-bold">
                    <span>{change.exerciseName || "Exercise"}</span>
                    <span className="flex items-center gap-1.5 tabular-nums">
                      <span className="text-secondary-text">
                        {formatWeight(change.oldLoadKg, units)}
                      </span>
                      <span className="sr-only">to</span>
                      <ArrowRightIcon aria-hidden="true" className="size-3" />
                      <span className="text-mint">
                        {formatWeight(change.newLoadKg, units)}
                      </span>
                    </span>
                  </div>
                  <p className="text-secondary-text mt-1 text-xs">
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
            variant="mint"
            className="h-14 rounded-xl text-base font-extrabold"
          >
            <Link
              to="/feedback/$id"
              params={{ id: workoutLogId }}
              search={{ step: "feedback" }}
            >
              {onDemandSummary
                ? "Continue to feedback"
                : "Log Feedback & Finish"}
              <ArrowRightIcon aria-hidden="true" />
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="border-edge-panel text-secondary-text hover:bg-elevated dark:border-edge-panel dark:hover:bg-elevated h-11 rounded-xl bg-transparent hover:text-white dark:bg-transparent"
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
