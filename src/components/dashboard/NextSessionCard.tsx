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
      <h2 id="next-session-heading" className="program-label mb-3">
        Next Session
      </h2>
      <div className="program-card relative grid gap-4 overflow-hidden p-4 sm:p-5">
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent via-(--program-accent)/60 to-transparent"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold tracking-wider uppercase">
            {template.dayLabel}
          </h3>
          <span className="rounded-full border border-(--program-accent)/25 bg-(--program-active) px-2.5 py-1 text-xs font-bold text-(--program-accent)">
            {FOCUS_LABELS[template.focus] ?? template.focus}
          </span>
        </div>
        {leadExercise && (
          <div className="flex items-center gap-2.5 rounded-lg border border-(--program-line) bg-(--program-surface) p-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-(--program-raised) text-(--program-accent)">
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
            className="flex flex-wrap gap-2 text-xs text-(--program-muted)"
          >
            {otherPreviews.map(({ exercise, planned }) => (
              <li
                key={planned.id}
                className="flex flex-wrap items-baseline gap-x-2 rounded-lg border border-(--program-line) bg-(--program-surface) px-2.5 py-1.5"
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
          <span className="inline-flex items-center gap-1.5 text-sm text-(--program-muted)">
            <Clock3 aria-hidden="true" className="size-4" />~{sessionLengthMin}{" "}
            min
          </span>
          <Button
            asChild
            className="program-primary min-h-11 rounded-lg px-4 font-extrabold"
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
