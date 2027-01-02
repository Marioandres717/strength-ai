import { isBand } from "../../../lib/onDemandEquipment"
import { ArrowRight, CircleCheck, Clock, Zap } from "lucide-react"
import { prescriptionId } from "../../types/session"
import type { LoggedSet, SessionExercise } from "../../stores/sessionStore"
import { ExerciseRow } from "./ExerciseRow"
import { RestTimer } from "./RestTimer"
import { formatWeight } from "../../lib/weightUnits"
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
  const currentPrescriptionId = prescriptionId(prescription.ref)
  const currentSet = loggedSets.find(
    (set) =>
      set.setNumber === currentSetNumber &&
      prescriptionId(set.prescriptionRef) === currentPrescriptionId
  )
  const hasPendingSets = loggedSets.some((set) => set.syncStatus === "pending")
  const hasFailedSets = loggedSets.some((set) => set.syncStatus === "failed")

  return (
    <main className="workout-execution flex flex-1 flex-col pt-4">
      <div className="workout-grid workout-rest-grid">
        <section aria-label="Current exercise" className="grid gap-1">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <p className="workout-label">
              Exercise {currentExerciseIndex + 1} of {exercises.length}
              <span className="text-mint ml-2">
                {currentExercise.exercise.movement}
              </span>
            </p>
            <p className="bg-execution-control flex items-center gap-1 rounded-full px-2 py-1 font-mono text-xs">
              <Clock className="text-mint size-3" aria-hidden="true" />
              Set {currentSetNumber} of {prescription.sets}
            </p>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 className="min-w-0 text-[1.625rem] font-extrabold tracking-tight wrap-break-word">
              {currentExercise.exercise.name}
            </h2>
            <p className="workout-label text-mint">Resting Phase</p>
          </div>
          {prescription.coachNote && (
            <div className="workout-cue workout-rest-cue mt-1">
              <Zap className="text-mint size-4 shrink-0" aria-hidden="true" />
              <p className="min-w-0 text-xs leading-snug font-medium text-zinc-200">
                <span className="workout-label text-mint block">
                  Form Focus
                </span>
                {prescription.coachNote}
              </p>
            </div>
          )}
        </section>
        <section
          className="workout-form workout-card flex min-w-0 flex-col gap-2 px-3 py-2.5 sm:gap-4 sm:p-4"
          aria-label="Rest timer"
        >
          {nextExercise && (
            <dl
              aria-label="Next set targets"
              className="grid grid-cols-3 gap-2"
            >
              <div className="workout-tile workout-stepper flex min-w-0 flex-col-reverse items-center justify-center p-2 text-center">
                <dt className="workout-label">Target Load</dt>
                <dd className="text-lg font-bold tabular-nums">
                  {isBand(nextExercise.exercise.equipment)
                    ? "Band"
                    : formatWeight(nextExercise.prescription.loadKg, units)}
                </dd>
              </div>
              <div className="workout-tile workout-stepper flex min-w-0 flex-col-reverse items-center justify-center p-2 text-center">
                <dt className="workout-label">Target Reps</dt>
                <dd className="text-lg font-bold tabular-nums">
                  {nextExercise.prescription.repRange}
                </dd>
              </div>
              <div className="workout-tile workout-stepper flex min-w-0 flex-col-reverse items-center justify-center p-2 text-center">
                <dt className="workout-label">Target RIR</dt>
                <dd className="text-mint text-lg font-bold tabular-nums">
                  {nextExercise.prescription.rirTarget}
                </dd>
              </div>
            </dl>
          )}
          <RestTimer
            secondsRemaining={restSecondsRemaining}
            secondsTotal={restSecondsTotal}
            onAdjust={onAdjustTimer}
            onSkip={onSkipRest}
          />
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
        <div className="workout-context flex min-w-0 flex-col gap-2 sm:gap-3">
          {currentSet && (
            <section className="workout-card flex items-start gap-2 px-3 py-2">
              <CircleCheck
                className="text-mint mt-0.5 size-5 shrink-0"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <h3 className="workout-label">Set {currentSetNumber} Logged</h3>
                <p className="text-sm font-bold tabular-nums">
                  {currentSet.reps} reps @{" "}
                  {formatWeight(currentSet.weightKg, units)} ·{" "}
                  {currentSet.rirActual} RIR
                </p>
              </div>
              <dl className="shrink-0 text-right">
                <dt className="workout-label">Load Volume</dt>
                <dd className="text-mint font-mono text-sm font-bold">
                  {formatWeight(currentSet.weightKg * currentSet.reps, units)}
                </dd>
              </dl>
            </section>
          )}
          {nextExercise && (
            <section className="workout-card border-l-2 border-l-(--color-mint) px-3 py-2.5">
              <h3 className="workout-label">Upcoming Set {nextSetNumber}</h3>
              <p className="text-xs text-zinc-300">
                <strong>{nextExercise.exercise.name}</strong> ·{" "}
                {isBand(nextExercise.exercise.equipment)
                  ? "Band"
                  : formatWeight(nextExercise.prescription.loadKg, units)}{" "}
                · {nextExercise.prescription.repRange} reps
              </p>
            </section>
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
