import { FastForward } from "lucide-react"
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
    <div className="workout-execution flex flex-col items-center gap-2">
      <div className="relative grid size-40 place-items-center sm:size-48">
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
            strokeWidth="7"
          />
          <circle
            cx="88"
            cy="88"
            r="78"
            fill="none"
            stroke="var(--workout-mint)"
            strokeWidth="7"
            strokeLinecap="round"
            pathLength="1"
            strokeDasharray="1"
            strokeDashoffset={1 - progress}
            className="drop-shadow-[0_0_6px_#00e5be66] motion-safe:transition-[stroke-dashoffset] motion-safe:duration-1000 motion-safe:ease-linear"
          />
        </svg>
        <div className="text-center">
          <p className="workout-label flex items-center justify-center gap-1.5 text-(--workout-mint)">
            <span
              className="size-1.5 rounded-full bg-current"
              aria-hidden="true"
            />
            Resting
          </p>
          <p
            role="timer"
            aria-label="Rest time remaining"
            className="font-mono text-4xl leading-tight font-bold tracking-tight tabular-nums"
          >
            {formatWorkoutTime(secondsRemaining).padStart(5, "0")}
          </p>
          <p className="text-xs text-zinc-400">
            of {formatWorkoutTime(secondsTotal).padStart(5, "0")} target
          </p>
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
          onClick={onSkip}
          className="workout-control min-h-12 min-w-20 gap-1.5 px-3 text-sm font-bold"
        >
          <FastForward
            className="size-4 text-(--workout-mint)"
            aria-hidden="true"
          />
          Skip
        </button>
        <button
          type="button"
          onClick={() => onAdjust(30)}
          className="workout-control min-h-12 min-w-14 px-3 text-sm"
        >
          +30s
        </button>
      </div>
    </div>
  )
}
