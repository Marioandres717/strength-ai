import "./program.css"

interface WeekProgressBarProps {
  done: number
  total: number
}

export function WeekProgressBar({ done, total }: WeekProgressBarProps) {
  const pct = total === 0 ? 0 : (done / total) * 100

  return (
    <div className="program-card p-3.5">
      <div className="mb-2 flex flex-wrap justify-between gap-x-3 text-xs font-semibold">
        <p className="text-(--program-muted)">
          {done} of {total} {total === 1 ? "session" : "sessions"} completed
        </p>
        <p className="font-mono font-bold text-(--program-accent) tabular-nums">
          {Math.round(pct)}%
        </p>
      </div>
      <div
        aria-hidden="true"
        className="h-1.5 overflow-hidden rounded-full bg-(--program-raised)"
      >
        <div
          data-testid="week-progress-fill"
          className="h-full rounded-full bg-(--program-accent) motion-safe:transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}
