import { isBand } from "../../../lib/onDemandEquipment"
import { ArrowRight, ChevronLeft, Clock, History, Zap } from "lucide-react"
import type { SessionExercise } from "../../types/session"
import { SpinnerInput } from "./SpinnerInput"
import { formatWorkoutTime } from "./SessionHeader"
import { displayWeight } from "../../lib/weightUnits"
import type { WeightUnit } from "../../lib/weightUnits"
import "./workoutExecution.css"

interface SetDetailViewProps {
  exercise: SessionExercise
  setNumber: number
  totalSets: number
  exerciseIndex: number
  totalExercises: number
  inputWeight: number
  units: WeightUnit
  inputReps: number
  inputRir: number
  isSubmitting: boolean
  errorMessage: string | null
  onBack: () => void
  onWeightChange: (v: number) => void
  onRepsChange: (v: number) => void
  onRirChange: (v: number) => void
  onComplete: () => void
}

export function SetDetailView({
  exercise,
  setNumber,
  totalSets,
  exerciseIndex,
  totalExercises,
  inputWeight,
  units,
  inputReps,
  inputRir,
  isSubmitting,
  errorMessage,
  onBack,
  onWeightChange,
  onRepsChange,
  onRirChange,
  onComplete,
}: SetDetailViewProps) {
  const { prescription: planned, priorPerformance } = exercise
  const band = isBand(exercise.exercise.equipment)
  const isLastSet =
    setNumber >= totalSets && exerciseIndex === totalExercises - 1

  return (
    <main className="workout-execution flex flex-1 flex-col pt-3">
      <form
        className="flex flex-1 flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          onComplete()
        }}
      >
        <div className="workout-grid">
          <section aria-label="Current exercise" className="min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onBack}
                  aria-label="Go back"
                  className="workout-control size-12"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </button>
                <p className="workout-label">
                  Exercise {exerciseIndex + 1} of {totalExercises}
                </p>
              </div>
              <span className="workout-label border-execution-edge bg-execution-control rounded-full border px-2 py-0.5">
                {exercise.exercise.movement}
              </span>
            </div>
            <h2 className="mt-1 text-[1.625rem] leading-tight font-extrabold tracking-tight wrap-break-word">
              {exercise.exercise.name}
            </h2>
          </section>

          <div className="workout-context flex min-w-0 flex-col gap-4">
            {priorPerformance && (
              <section className="workout-card p-3.5">
                <h3 className="workout-label mb-1.5 flex items-center gap-1.5">
                  <History className="size-3.5 shrink-0" aria-hidden="true" />
                  Last Session Performance
                </h3>
                <p className="flex flex-wrap items-baseline gap-x-2 text-xl font-extrabold tracking-tight tabular-nums">
                  {!band && (
                    <>
                      <span>
                        {displayWeight(priorPerformance.weightKg, units)}
                      </span>
                      <span className="text-xs font-semibold text-zinc-400">
                        {units}
                      </span>
                      <span className="text-sm font-normal text-zinc-400">
                        ×
                      </span>
                    </>
                  )}
                  <span>{priorPerformance.reps}</span>
                  <span className="text-xs font-semibold text-zinc-400">
                    reps
                  </span>
                  {priorPerformance.rirActual !== null && (
                    <>
                      <span className="text-sm font-normal text-zinc-400">
                        @
                      </span>
                      <span>{priorPerformance.rirActual}</span>
                      <span className="text-xs font-semibold text-zinc-400">
                        RIR
                      </span>
                    </>
                  )}
                </p>
              </section>
            )}

            {planned.coachNote && (
              <section className="workout-cue">
                <span className="border-mint/30 bg-mint/10 flex size-6 shrink-0 items-center justify-center rounded-lg border">
                  <Zap className="text-mint size-3.5" aria-hidden="true" />
                </span>
                <div>
                  <h3 className="workout-label text-mint">
                    Adaptive Adjustment
                  </h3>
                  <p className="mt-0.5 text-xs leading-relaxed font-medium text-zinc-200">
                    {planned.coachNote}
                  </p>
                </div>
              </section>
            )}
            {planned.loadBasis === "conservative_estimate" && (
              <p className="workout-card p-3.5 text-xs text-zinc-300">
                Conservative starting estimate. Adjust the load to meet your
                target RIR.
              </p>
            )}
          </div>

          <section
            className="workout-form workout-card flex min-w-0 flex-col gap-3 p-3 min-[360px]:gap-3.5 min-[360px]:p-4"
            aria-labelledby="active-set-title"
          >
            <div className="border-execution-edge flex items-center justify-between gap-2 border-b pb-2.5">
              <h3
                id="active-set-title"
                className="text-lg font-extrabold tracking-tight"
              >
                Set {setNumber}{" "}
                <span className="text-xs font-semibold text-zinc-400">
                  of {totalSets}
                </span>
              </h3>
              <span className="workout-label rounded-full border border-amber-300/30 bg-amber-300/10 px-2.5 py-1 text-amber-300">
                Working Set
              </span>
            </div>
            {!band && (
              <SpinnerInput
                label="Weight"
                value={inputWeight}
                step={units === "lbs" ? 5 : 2.5}
                min={0}
                max={units === "lbs" ? 1100 : 500}
                unit={units}
                hint={`${displayWeight(planned.loadKg, units)} ${units} target`}
                onChange={onWeightChange}
              />
            )}
            <SpinnerInput
              label="Reps"
              value={inputReps}
              step={1}
              min={1}
              max={100}
              unit="reps"
              hint={`${planned.repRange} range`}
              onChange={onRepsChange}
            />
            <SpinnerInput
              label="RIR"
              value={inputRir}
              step={1}
              min={0}
              max={10}
              unit="RIR"
              hint={`${planned.rirTarget} target`}
              onChange={onRirChange}
            />
            {!isLastSet && (
              <p className="flex items-center justify-center gap-2 pt-1 text-xs text-zinc-400">
                <Clock className="size-4 shrink-0" aria-hidden="true" />
                <span>
                  Next up:{" "}
                  <b className="font-mono text-zinc-200">
                    {formatWorkoutTime(planned.restSeconds)}
                  </b>{" "}
                  Rest timer
                </span>
              </p>
            )}
            {errorMessage && (
              <p
                role="alert"
                className="rounded-xl border border-red-400/30 bg-red-400/10 p-3 text-sm text-red-200"
              >
                {errorMessage}
              </p>
            )}
          </section>
        </div>
        <footer className="workout-footer workout-footer-in-flow">
          <button
            type="submit"
            disabled={isSubmitting}
            className="workout-primary"
          >
            {isSubmitting
              ? "Saving set…"
              : isLastSet
                ? "Complete Workout"
                : "Complete Set & Rest"}
            {!isSubmitting && (
              <ArrowRight className="size-5" aria-hidden="true" />
            )}
          </button>
        </footer>
      </form>
    </main>
  )
}
