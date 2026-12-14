import { formatWorkoutTime } from "./SessionHeader"
import "./workoutExecution.css"

interface RestTimerProps {
  secondsRemaining: number
  secondsTotal: number
  onAdjust: (delta: number) => void
  onSkip: () => void
}

export function RestTimer({
  secondsRemaining,
  secondsTotal,
  onAdjust,
  onSkip,
}: RestTimerProps) {
  const progress =
    secondsTotal > 0 ? Math.min(1, secondsRemaining / secondsTotal) : 0

  return (
    <div className="workout-execution flex flex-col items-center gap-3">
      <div className="relative grid size-44 place-items-center">
        <svg
          viewBox="0 0 176 176"
          className="absolute inset-0 size-full -rotate-90"
          aria-hidden="true"
        >
          <circle
            cx="88"
            cy="88"
            r="78"
            fill="none"
            stroke="var(--workout-line)"
            strokeWidth="5"
          />
          <circle
            cx="88"
            cy="88"
            r="78"
            fill="none"
            stroke="var(--workout-mint)"
            strokeWidth="5"
            strokeLinecap="round"
            pathLength="1"
            strokeDasharray="1"
            strokeDashoffset={1 - progress}
            className="drop-shadow-[0_0_6px_#00e5be66] motion-safe:transition-[stroke-dashoffset] motion-safe:duration-1000 motion-safe:ease-linear"
          />
        </svg>
        <div className="text-center">
          <p
            role="timer"
            aria-label="Rest time remaining"
            className="font-mono text-4xl font-bold tracking-tight tabular-nums"
          >
            {formatWorkoutTime(secondsRemaining).padStart(5, "0")}
          </p>
          <p className="workout-label">Resting</p>
        </div>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={() => onAdjust(-30)}
          className="workout-control min-h-12 min-w-14 px-3 text-sm"
        >
          -30s
        </button>
        <button
          type="button"
          onClick={() => onAdjust(30)}
          className="workout-control min-h-12 min-w-14 px-3 text-sm"
        >
          +30s
        </button>
        <button
          type="button"
          onClick={onSkip}
          className="workout-control min-h-12 min-w-14 px-3 text-sm"
        >
          Skip
        </button>
      </div>
    </div>
  )
}
