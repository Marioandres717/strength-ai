import { Check, Circle, Clock3, Dumbbell, Minus } from "lucide-react"
import type { SessionWithExercises } from "../../functions/getDashboardData"
import { FOCUS_LABELS } from "./NextSessionCard"
import "./program.css"

interface WeekGridProps {
  sessions: SessionWithExercises[]
  nextSession: SessionWithExercises | null
  sessionLengthMin?: number
}

type SessionStatus = "completed" | "next" | "skipped" | "upcoming"

function getStatus(
  session: SessionWithExercises,
  index: number,
  nextIndex: number
): SessionStatus {
  if (session.workoutLog?.completedAt != null) return "completed"
  if (index === nextIndex) return "next"
  if (nextIndex > index) return "skipped"
  return "upcoming"
}

const STATUS = {
  completed: { label: "Completed", icon: Check },
  next: { label: "Next", icon: Circle },
  skipped: { label: "Missed", icon: Minus },
  upcoming: { label: "Upcoming", icon: Circle },
} as const

export function WeekGrid({
  sessions,
  nextSession,
  sessionLengthMin,
}: WeekGridProps) {
  const nextIndex = sessions.findIndex(
    (session) => session.template.id === nextSession?.template.id
  )

  return (
    <ul aria-label="Sessions this week" className="grid gap-3">
      {sessions.map((session, index) => {
        const status = getStatus(session, index, nextIndex)
        const { label, icon: Icon } = STATUS[status]
        const exercises = session.exercises.slice(0, 2)
        return (
          <li
            key={session.template.id}
            data-testid={`week-grid-cell-${status}`}
            data-status={status}
            className="program-card group min-w-0 p-3.5 data-[status=next]:border-(--program-accent)/60 data-[status=next]:shadow-[0_0_16px_#00e5be18]"
          >
            <div className="flex items-start gap-2">
              <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-(--program-raised) text-(--program-muted) group-data-[status=completed]:bg-(--program-active) group-data-[status=completed]:text-(--program-accent) group-data-[status=next]:text-(--program-accent)">
                <Icon
                  aria-hidden="true"
                  className="size-3 group-data-[status=next]:fill-current"
                />
              </span>
              <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                <h3 className="text-sm font-extrabold">
                  {session.template.dayLabel}
                </h3>
                <p className="text-xs text-(--program-muted)">
                  {FOCUS_LABELS[session.template.focus] ??
                    session.template.focus}
                </p>
              </div>
              <span className="program-label rounded border border-(--program-line) bg-(--program-surface) px-1.5 py-0.5 group-data-[status=completed]:bg-(--program-active) group-data-[status=completed]:text-(--program-accent) group-data-[status=next]:bg-(--program-active) group-data-[status=next]:text-(--program-accent)">
                {label}
              </span>
            </div>
            {exercises.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-start justify-between gap-x-3 gap-y-1 border-t border-(--program-line) pt-2.5 text-xs text-(--program-muted)">
                <span className="flex min-w-0 items-start gap-1.5">
                  <Dumbbell aria-hidden="true" className="size-3.5 shrink-0" />
                  {exercises.map(({ exercise }) => exercise.name).join(" & ")}
                </span>
                {status !== "completed" && sessionLengthMin && (
                  <span className="inline-flex shrink-0 items-center gap-1">
                    <Clock3 aria-hidden="true" className="size-3.5" />~
                    {sessionLengthMin} min
                  </span>
                )}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
