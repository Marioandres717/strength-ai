import { useEffect, useId, useState } from "react"
import {
  Check,
  ChevronLeft,
  Pencil,
  Play,
  RotateCcw,
  Plus,
  Minus,
  Timer,
} from "lucide-react"
import type { SessionExercise } from "../../types/session"
import type { ExerciseTarget } from "../../types/workout-blocks"
import { MAX_HOLD_DURATION_SECONDS } from "../../types/workout-blocks"
import {
  getHoldElapsed,
  getHoldTimerAt,
  readHoldClock,
} from "../../lib/holdTimer"
import type { HoldTimer } from "../../lib/holdTimer"
import { CountdownDial } from "./RestTimer"
import { formatWorkoutTime } from "./SessionHeader"
import {
  NextMovement,
  stationLabel,
  WorkoutFormCue,
} from "./StructuredWorkoutView"
import type { StructuredStepProps } from "./StructuredWorkoutView"
import "./workoutExecution.css"

interface TimedHoldViewProps extends Omit<StructuredStepProps, "loggedSets"> {
  exercise: SessionExercise
  target: Extract<ExerciseTarget, { kind: "duration" }>
  initialTimer?: HoldTimer
  isSubmitting: boolean
  onBack: () => void
  onUpdate: (timer: HoldTimer) => void
  onCommit: (seconds: number) => void
}

export function TimedHoldView({
  exercise,
  target,
  initialTimer,
  step,
  next,
  exercises,
  units,
  isSubmitting,
  errorMessage,
  onBack,
  onUpdate,
  onCommit,
}: TimedHoldViewProps) {
  const [timer, setTimer] = useState<HoldTimer>(
    initialTimer ?? {
      phase: "ready",
      seconds: target.minSeconds,
    }
  )
  const [now, setNow] = useState(readHoldClock)
  const inputId = useId()
  const current = getHoldTimerAt(timer, now)
  const running = current.phase === "running"
  const completed = current.phase === "completed"
  const holdSeconds =
    current.phase === "running"
      ? Math.max(0, Math.ceil((current.deadline - now) / 1000))
      : current.seconds
  const elapsed = current.phase === "running" ? getHoldElapsed(current, now) : 0

  useEffect(() => {
    if (!running) return
    const tick = () => setNow(readHoldClock())
    const interval = setInterval(tick, 200)
    document.addEventListener("visibilitychange", tick)
    return () => {
      clearInterval(interval)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [running])

  function update(nextTimer: HoldTimer) {
    setNow(readHoldClock())
    setTimer(nextTimer)
    onUpdate(nextTimer)
  }

  function start() {
    if (current.phase === "running") return
    const seconds =
      current.phase === "ready" ? current.seconds : target.minSeconds
    const startedAt = readHoldClock()
    update({
      phase: "running",
      startedAt,
      deadline: startedAt + seconds * 1000,
    })
  }

  function stop() {
    if (current.phase !== "running") return
    update({
      phase: "completed",
      seconds: getHoldElapsed(current, readHoldClock()),
    })
  }

  function extend() {
    if (current.phase !== "running" || readHoldClock() >= current.deadline) {
      setNow(readHoldClock())
      return
    }
    update({
      ...current,
      deadline: Math.min(
        current.deadline + 15_000,
        current.startedAt + MAX_HOLD_DURATION_SECONDS * 1000
      ),
    })
  }

  function adjust(delta: number) {
    if (current.phase === "running") return
    const value = current.seconds ?? 0
    const max =
      current.phase === "ready" ? target.maxSeconds : MAX_HOLD_DURATION_SECONDS
    update({ ...current, seconds: Math.min(max, Math.max(1, value + delta)) })
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (completed && holdSeconds !== null && holdSeconds > 0)
      onCommit(holdSeconds)
  }

  const plannedSeconds =
    current.phase === "running"
      ? (current.deadline - current.startedAt) / 1000
      : (holdSeconds ?? 0)
  const position = stationLabel(step)
  const cue = exercise.prescription.coachNote
  return (
    <main className="flex flex-1 flex-col pt-4">
      <form className="flex flex-1 flex-col" onSubmit={submit}>
        <div className="workout-grid">
          <section className="grid gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="workout-control size-12"
                aria-label="Return to workout library"
                onClick={onBack}
              >
                <ChevronLeft className="size-5" aria-hidden="true" />
              </button>
              <p className="workout-label">
                {step.block ? `${step.block.title} · ` : ""}
                {step.block && step.block.format !== "straight"
                  ? `Round ${step.round} of ${step.block.rounds}`
                  : `Set ${step.setNumber} of ${exercise.prescription.sets}`}
              </p>
            </div>
            {cue && <WorkoutFormCue>{cue}</WorkoutFormCue>}
          </section>
          <section
            className="workout-form workout-card grid min-w-0 gap-4 px-3 py-4 sm:p-5"
            aria-labelledby="timed-exercise-title"
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="workout-tile workout-label px-2 py-1">
                  {position ? `${position} · ` : ""}Timed hold
                </span>
                <span className="text-mint flex items-center gap-1 text-xs font-bold">
                  <Timer className="size-4" aria-hidden="true" />
                  Target {target.minSeconds}–{target.maxSeconds}s
                </span>
              </div>
              <h2
                id="timed-exercise-title"
                className="mt-2 text-2xl font-extrabold tracking-tight"
              >
                {exercise.exercise.name}
              </h2>
              {exercise.exercise.unilateral && (
                <p className="mt-1 text-xs text-zinc-400">
                  Hold on each side. Log your hold duration per side.
                </p>
              )}
            </div>

            {completed ? (
              <div className="workout-tile workout-stepper grid justify-items-center gap-3 p-3">
                <p className="workout-label text-mint flex items-center gap-1.5">
                  {holdSeconds ? (
                    <>
                      <Check className="size-4" aria-hidden="true" /> Hold
                      complete
                    </>
                  ) : holdSeconds === 0 ? (
                    "Timer stopped"
                  ) : (
                    "Enter hold time"
                  )}
                </p>
                <div className="flex max-w-full items-center gap-2">
                  <button
                    type="button"
                    className="workout-control size-12 shrink-0"
                    aria-label="Decrease hold duration by 5 seconds"
                    onClick={() => adjust(-5)}
                    disabled={
                      isSubmitting || holdSeconds === null || holdSeconds <= 1
                    }
                  >
                    <Minus className="size-4" aria-hidden="true" />
                  </button>
                  <div className="flex min-w-0 items-baseline gap-1 px-1">
                    <input
                      id={inputId}
                      type="number"
                      required
                      inputMode="numeric"
                      min={1}
                      max={MAX_HOLD_DURATION_SECONDS}
                      value={holdSeconds ?? ""}
                      disabled={isSubmitting}
                      className="workout-number h-14 w-20 max-w-full rounded-lg bg-transparent text-center font-mono text-4xl font-extrabold tabular-nums"
                      onChange={(event) => {
                        const input = event.currentTarget
                        const value = input.valueAsNumber
                        update({
                          phase: "completed",
                          seconds: Number.isNaN(value) ? null : value,
                        })
                      }}
                    />
                    <span className="text-zinc-400" aria-hidden="true">
                      s
                    </span>
                  </div>
                  <button
                    type="button"
                    className="workout-control size-12 shrink-0"
                    aria-label="Increase hold duration by 5 seconds"
                    onClick={() => adjust(5)}
                    disabled={
                      isSubmitting ||
                      (holdSeconds ?? 0) >= MAX_HOLD_DURATION_SECONDS
                    }
                  >
                    <Plus className="size-4" aria-hidden="true" />
                  </button>
                </div>
                <label htmlFor={inputId} className="text-xs text-zinc-400">
                  Hold duration in seconds
                </label>
              </div>
            ) : (
              <div className="grid justify-items-center gap-3">
                <CountdownDial
                  progress={
                    running && plannedSeconds
                      ? (holdSeconds ?? 0) / plannedSeconds
                      : 1
                  }
                >
                  <p
                    role={running ? "timer" : undefined}
                    aria-label={running ? "Hold time remaining" : undefined}
                    className="font-mono text-4xl font-extrabold tabular-nums"
                  >
                    {formatWorkoutTime(holdSeconds ?? 0).padStart(5, "0")}
                  </p>
                  <p className="workout-label">
                    {running ? "Remaining" : "Hold time"}
                  </p>
                </CountdownDial>
                {running ? (
                  <div className="flex items-center gap-3">
                    <p className="workout-label">
                      <span className="font-mono">{elapsed}s</span> elapsed
                    </p>
                    <button
                      className="workout-control min-h-12 px-3 text-sm font-bold"
                      type="button"
                      onClick={extend}
                      disabled={plannedSeconds >= MAX_HOLD_DURATION_SECONDS}
                      aria-label="Extend hold by 15 seconds"
                    >
                      +15s
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      className="workout-control min-h-12 min-w-16 text-xs font-bold"
                      onClick={() => adjust(-10)}
                      disabled={(holdSeconds ?? 0) <= 1}
                    >
                      −10s
                    </button>
                    <button
                      type="button"
                      className="workout-control min-h-12 min-w-16 text-xs font-bold"
                      onClick={() => adjust(10)}
                      disabled={(holdSeconds ?? 0) >= target.maxSeconds}
                    >
                      +10s
                    </button>
                  </div>
                )}
              </div>
            )}
            {errorMessage && (
              <p role="alert" className="text-sm text-red-200">
                {errorMessage}
              </p>
            )}
          </section>
          <aside
            className="workout-context grid gap-2.5"
            aria-label="Upcoming movement"
          >
            <NextMovement
              exercises={exercises}
              step={step}
              next={next}
              units={units}
              includeRest
            />
          </aside>
        </div>
        <footer className="workout-footer grid gap-2">
          {completed ? (
            <>
              <button
                type="submit"
                className="workout-primary"
                disabled={isSubmitting || !holdSeconds}
              >
                <Check className="size-5" aria-hidden="true" />
                {isSubmitting ? "Saving hold…" : "Log hold"}
              </button>
              <button
                type="button"
                className={
                  holdSeconds === 0
                    ? "workout-primary"
                    : "workout-control min-h-12 w-full gap-2 text-sm font-bold"
                }
                disabled={isSubmitting}
                onClick={start}
              >
                <RotateCcw className="size-5" aria-hidden="true" /> Restart
                timer
              </button>
            </>
          ) : running ? (
            <button type="button" className="workout-primary" onClick={stop}>
              Stop timer
            </button>
          ) : (
            <>
              <button type="button" className="workout-primary" onClick={start}>
                <Play className="size-5" aria-hidden="true" /> Start timer
              </button>
              <button
                type="button"
                className="workout-control min-h-12 w-full gap-2 text-sm font-bold"
                onClick={() => update({ phase: "completed", seconds: null })}
              >
                <Pencil className="size-4" aria-hidden="true" /> Enter time
                manually
              </button>
            </>
          )}
        </footer>
      </form>
    </main>
  )
}
