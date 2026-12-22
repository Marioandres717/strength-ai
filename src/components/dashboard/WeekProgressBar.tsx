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
        <p className="text-secondary-text">
          {done} of {total} {total === 1 ? "session" : "sessions"} completed
        </p>
        <p className="text-mint font-mono font-bold tabular-nums">
          {Math.round(pct)}%
        </p>
      </div>
      <div
        aria-hidden="true"
        className="bg-overlay h-1.5 overflow-hidden rounded-full"
      >
        <div
          data-testid="week-progress-fill"
          className="bg-mint h-full rounded-full motion-safe:transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}
