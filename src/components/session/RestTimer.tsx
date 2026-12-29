import { FastForward } from "lucide-react"
import type { ReactNode } from "react"
import { formatWorkoutTime } from "./SessionHeader"
import "./workoutExecution.css"

interface RestTimerProps {
  secondsRemaining: number
  secondsTotal: number
  onAdjust: (delta: number) => void
  onSkip?: () => void
  adjustBy?: number
  label?: string
}

export function CountdownDial({
  progress,
  children,
}: {
  progress: number
  children: ReactNode
}) {
  return (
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
          stroke="var(--color-execution-edge)"
          strokeWidth="7"
        />
        <circle
          cx="88"
          cy="88"
          r="78"
          fill="none"
          stroke="var(--color-mint)"
          strokeWidth="7"
          strokeLinecap="round"
          pathLength="1"
          strokeDasharray="1"
          strokeDashoffset={1 - progress}
          className="drop-shadow-[0_0_6px_#00e5be66] motion-safe:transition-[stroke-dashoffset] motion-safe:duration-1000 motion-safe:ease-linear"
        />
      </svg>
      <div className="text-center">{children}</div>
    </div>
  )
}

export function RestTimer({
  secondsRemaining,
  secondsTotal,
  onAdjust,
  onSkip,
  adjustBy = 30,
  label = "Resting",
}: RestTimerProps) {
  const progress =
    secondsTotal > 0 ? Math.min(1, secondsRemaining / secondsTotal) : 0

  return (
    <div className="workout-execution flex flex-col items-center gap-2">
      <CountdownDial progress={progress}>
        <p className="workout-label text-mint flex items-center justify-center gap-1.5">
          <span
            className="size-1.5 rounded-full bg-current"
            aria-hidden="true"
          />
          {label}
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
      </CountdownDial>
      <div className="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={() => onAdjust(-adjustBy)}
          className="workout-control min-h-12 min-w-14 px-3 text-sm"
        >
          -{adjustBy}s
        </button>
        {onSkip && (
          <button
            type="button"
            onClick={onSkip}
            className="workout-control min-h-12 min-w-20 gap-1.5 px-3 text-sm font-bold"
          >
            <FastForward className="text-mint size-4" aria-hidden="true" />
            Skip
          </button>
        )}
        <button
          type="button"
          onClick={() => onAdjust(adjustBy)}
          className="workout-control min-h-12 min-w-14 px-3 text-sm"
        >
          +{adjustBy}s
        </button>
      </div>
    </div>
  )
}
