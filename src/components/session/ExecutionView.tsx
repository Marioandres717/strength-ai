import { ArrowRight, Zap } from "lucide-react"
import { prescriptionId } from "../../types/session"
import type { LoggedSet, SessionExercise } from "../../stores/sessionStore"
import { ExerciseRow } from "./ExerciseRow"
import { RestTimer } from "./RestTimer"
import { displayWeight } from "../../lib/weightUnits"
import type { WeightUnit } from "../../lib/weightUnits"
import "./workoutExecution.css"

interface ExecutionViewProps {
  units: WeightUnit
  exercises: SessionExercise[]
  currentExerciseIndex: number
  currentSetNumber: number
  restSecondsRemaining: number
  restSecondsTotal: number
  loggedSets: LoggedSet[]
  errorMessage?: string | null
  onLogSet: () => void
  onAdjustTimer: (delta: number) => void
  onSkipRest: () => void
}

export function ExecutionView({
  units,
  exercises,
  currentExerciseIndex,
  currentSetNumber,
  restSecondsRemaining,
  restSecondsTotal,
  loggedSets,
  errorMessage,
  onLogSet,
  onAdjustTimer,
  onSkipRest,
}: ExecutionViewProps) {
  const currentExercise = exercises[currentExerciseIndex]
  const { prescription } = currentExercise
  const completedExercises = exercises.slice(0, currentExerciseIndex)
  const upcomingExercises = exercises.slice(currentExerciseIndex + 1)
  const nextExercise =
    currentSetNumber === prescription.sets
      ? upcomingExercises[0]
      : currentExercise
  const nextSetNumber =
    nextExercise === currentExercise ? currentSetNumber + 1 : 1
  const hasPendingSets = loggedSets.some((set) => set.syncStatus === "pending")
  const hasFailedSets = loggedSets.some((set) => set.syncStatus === "failed")

  return (
    <main className="workout-execution flex flex-1 flex-col gap-4 pt-4">
      <div className="workout-grid">
        <section aria-label="Current exercise">
          <p className="workout-label">
            Exercise {currentExerciseIndex + 1} of {exercises.length}
          </p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight">
            {currentExercise.exercise.name}
          </h2>
        </section>
        <section
          className="workout-form workout-card space-y-4 p-4"
          aria-label="Rest timer"
        >
          <p className="workout-label">
            Set {currentSetNumber} of {prescription.sets} logged
          </p>
          <RestTimer
            secondsRemaining={restSecondsRemaining}
            secondsTotal={restSecondsTotal}
            onAdjust={onAdjustTimer}
            onSkip={onSkipRest}
          />
          {nextExercise && (
            <p className="border-t border-(--workout-line) pt-3 text-center text-xs text-zinc-300">
              Next up: {nextExercise.exercise.name} · Set {nextSetNumber}
            </p>
          )}
          {(hasPendingSets || hasFailedSets) && (
            <p
              role="status"
              className="rounded-xl bg-amber-300/10 p-3 text-xs text-amber-300"
            >
              {hasFailedSets
                ? "Some sets need to sync before workout completion."
                : "Some sets are still syncing…"}
            </p>
          )}
          {errorMessage && (
            <p role="alert" className="text-sm text-red-200">
              {errorMessage}
            </p>
          )}
        </section>
        <div className="workout-context flex min-w-0 flex-col gap-4">
          {nextExercise && (
            <dl
              aria-label="Next set targets"
              className="workout-card grid grid-cols-3 divide-x divide-(--workout-line) py-2 text-center"
            >
              <div className="px-1">
                <dt className="workout-label">Load</dt>
                <dd className="text-sm font-bold tabular-nums">
                  {displayWeight(nextExercise.prescription.loadKg, units)}{" "}
                  {units}
                </dd>
              </div>
              <div className="px-1">
                <dt className="workout-label">Reps</dt>
                <dd className="text-sm font-bold tabular-nums">
                  {nextExercise.prescription.repRange}
                </dd>
              </div>
              <div className="px-1">
                <dt className="workout-label">RIR</dt>
                <dd className="text-sm font-bold tabular-nums">
                  {nextExercise.prescription.rirTarget}
                </dd>
              </div>
            </dl>
          )}
          {prescription.coachNote && (
            <div className="workout-cue">
              <Zap
                className="size-4 shrink-0 text-(--workout-mint)"
                aria-hidden="true"
              />
              <p className="text-xs leading-relaxed font-medium text-zinc-200">
                {prescription.coachNote}
              </p>
            </div>
          )}
          {upcomingExercises.length > 0 && (
            <section className="workout-card px-4 py-3">
              <h3 className="workout-label">Upcoming</h3>
              {upcomingExercises.map((exercise, index) => (
                <ExerciseRow
                  key={prescriptionId(exercise.prescription.ref)}
                  sessionExercise={exercise}
                  status="upcoming"
                  index={currentExerciseIndex + 1 + index}
                />
              ))}
            </section>
          )}
          {completedExercises.length > 0 && (
            <section className="workout-card px-4 py-3">
              <h3 className="workout-label">Completed</h3>
              {completedExercises.map((exercise, index) => (
                <ExerciseRow
                  key={prescriptionId(exercise.prescription.ref)}
                  sessionExercise={exercise}
                  status="completed"
                  index={index}
                />
              ))}
            </section>
          )}
        </div>
      </div>
      <footer className="workout-footer">
        <button type="button" onClick={onLogSet} className="workout-primary">
          Log Set {nextSetNumber}
          <ArrowRight className="size-5" aria-hidden="true" />
        </button>
      </footer>
    </main>
  )
}
