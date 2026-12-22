import { ArrowRight, Clock3, Dumbbell } from "lucide-react"
import type { SessionWithExercises } from "../../functions/getDashboardData"
import { Button } from "../ui/button"
import "./program.css"

interface NextSessionCardProps {
  session: SessionWithExercises
  sessionLengthMin: number
}

export const FOCUS_LABELS: Record<string, string> = {
  strength: "Strength",
  hypertrophy: "Hypertrophy",
  mixed: "Mixed",
}

export function NextSessionCard({
  session,
  sessionLengthMin,
}: NextSessionCardProps) {
  const { template, exercises } = session
  const [leadExercise, ...otherPreviews] = exercises.slice(0, 3)
  const additionalExercises = exercises.length - 3

  return (
    <section aria-labelledby="next-session-heading">
      <h2 id="next-session-heading" className="section-label mb-3">
        Next Session
      </h2>
      <div className="program-card relative grid gap-4 overflow-hidden p-4 sm:p-5">
        <div
          aria-hidden="true"
          className="via-mint/60 absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent to-transparent"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold tracking-wider uppercase">
            {template.dayLabel}
          </h3>
          <span className="border-mint/25 bg-selected text-mint rounded-full border px-2.5 py-1 text-xs font-bold">
            {FOCUS_LABELS[template.focus] ?? template.focus}
          </span>
        </div>
        {leadExercise && (
          <div className="border-edge-panel bg-panel flex items-center gap-2.5 rounded-lg border p-3">
            <span className="bg-overlay text-mint grid size-8 shrink-0 place-items-center rounded-lg">
              <Dumbbell aria-hidden="true" className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm leading-tight font-bold">
                {leadExercise.exercise.name}
              </p>
            </div>
            <span className="shrink-0 font-mono text-sm font-bold tabular-nums">
              {leadExercise.planned.sets}×{leadExercise.planned.repRange}
            </span>
          </div>
        )}
        {otherPreviews.length > 0 && (
          <ul
            aria-label="More planned exercises"
            className="text-secondary-text flex flex-wrap gap-2 text-xs"
          >
            {otherPreviews.map(({ exercise, planned }) => (
              <li
                key={planned.id}
                className="border-edge-panel bg-panel flex flex-wrap items-baseline gap-x-2 rounded-lg border px-2.5 py-1.5"
              >
                <span className="font-semibold">{exercise.name}</span>
                <span className="font-mono tabular-nums">
                  {planned.sets}×{planned.repRange}
                </span>
              </li>
            ))}
            {additionalExercises > 0 && (
              <li className="self-center">+{additionalExercises} more</li>
            )}
          </ul>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-secondary-text inline-flex items-center gap-1.5 text-sm">
            <Clock3 aria-hidden="true" className="size-4" />~{sessionLengthMin}{" "}
            min
          </span>
          <Button
            asChild
            variant="mint"
            className="min-h-11 rounded-lg px-4 font-extrabold"
          >
            <a href={`/session/${template.id}`}>
              Start Session{" "}
              <ArrowRight aria-hidden="true" data-icon="inline-end" />
            </a>
          </Button>
        </div>
      </div>
    </section>
  )
}
