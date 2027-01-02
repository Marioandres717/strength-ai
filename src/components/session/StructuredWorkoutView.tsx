import { isBand } from "../../../lib/onDemandEquipment"
import {
  ArrowRight,
  Check,
  ChevronLeft,
  Clock,
  FastForward,
  Zap,
} from "lucide-react"
import type { ReactNode } from "react"
import type { WorkoutStep } from "../../../lib/workoutSequence"
import type { LoggedSet } from "../../stores/sessionStore"
import type { SessionExercise } from "../../types/session"
import { setKey } from "../../types/session"
import { cn } from "../../lib/utils"
import { formatWeight } from "../../lib/weightUnits"
import type { WeightUnit } from "../../lib/weightUnits"
import { RestTimer } from "./RestTimer"
import { SpinnerInput } from "./SpinnerInput"
import "./workoutExecution.css"

export interface StructuredStepProps {
  exercises: SessionExercise[]
  step: WorkoutStep
  next?: WorkoutStep
  loggedSets: LoggedSet[]
  units: WeightUnit
  errorMessage?: string | null
}

export function stationLabel(step: WorkoutStep): string {
  return step.blockIndex === undefined
    ? ""
    : `${String.fromCharCode(65 + step.blockIndex)}${step.stationNumber}`
}

function isBodyweight(exercise: SessionExercise): boolean {
  return (
    exercise.prescription.loadBasis === "bodyweight" ||
    (exercise.exercise.equipment.length === 0 &&
      exercise.prescription.loadKg === 0)
  )
}

function targetText(exercise: SessionExercise): string {
  const { target, repRange } = exercise.prescription
  if (target?.kind === "duration")
    return `${target.minSeconds}–${target.maxSeconds}s${exercise.exercise.unilateral ? " per side" : ""}`
  return `${target?.kind === "reps" ? `${target.min}–${target.max}` : repRange} reps${exercise.exercise.unilateral ? " per side" : ""}`
}

function loadText(exercise: SessionExercise, units: WeightUnit): string {
  if (isBand(exercise.exercise.equipment)) return "Band"
  return isBodyweight(exercise)
    ? "Bodyweight"
    : formatWeight(exercise.prescription.loadKg, units)
}

export function WorkoutFormCue({ children }: { children: ReactNode }) {
  return (
    <aside className="workout-cue">
      <Zap className="text-mint size-4 shrink-0" aria-hidden="true" />
      <div>
        <p className="workout-label text-mint">Coach tip</p>
        <p className="mt-1 text-sm text-zinc-200">{children}</p>
      </div>
    </aside>
  )
}

function BlockHeading({
  step,
  children,
}: {
  step: WorkoutStep
  children?: ReactNode
}) {
  const { block } = step
  if (!block) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span
        className={cn(
          "workout-label",
          block.purpose === "finisher" && "text-amber-300"
        )}
      >
        {stationLabel(step).charAt(0)} · {block.title}
      </span>
      {children ??
        (block.format !== "straight" && (
          <span className="workout-tile workout-label px-2 py-1">
            Round {step.round}/{block.rounds}
            {block.format === "circuit"
              ? ` · Station ${step.stationNumber}/${block.exerciseIds.length}`
              : ` · ${block.recoverySeconds}s rest`}
          </span>
        ))}
    </div>
  )
}

function StepSummary({
  exercise,
  step,
  units,
  badge,
}: {
  exercise: SessionExercise
  step: WorkoutStep
  units: WeightUnit
  badge?: string
}) {
  return (
    <div className="workout-card flex items-center gap-3 p-3">
      {stationLabel(step) && (
        <span className="workout-tile workout-label text-mint px-2.5 py-2.5">
          {stationLabel(step)}
        </span>
      )}
      <div className="min-w-0 flex-1">
        {badge && <p className="workout-label">{badge}</p>}
        <p className="font-bold">{exercise.exercise.name}</p>
        <p className="mt-0.5 text-xs text-zinc-400">
          {targetText(exercise)} · {loadText(exercise, units)}
        </p>
      </div>
    </div>
  )
}

export function NextMovement({
  exercises,
  step,
  next,
  units,
  includeRest = false,
}: Pick<StructuredStepProps, "exercises" | "step" | "next" | "units"> & {
  includeRest?: boolean
}) {
  if (!next) return null
  const rest = step.recovery
  const badge =
    includeRest && rest && rest.seconds > 0
      ? `Up next · ${rest.seconds}s ${rest.kind === "transition" ? "transition" : "rest"}`
      : next.block?.format === "superset" &&
          next.block === step.block &&
          next.round === step.round
        ? "Next in superset"
        : "Up next"
  return (
    <StepSummary
      exercise={exercises[next.exerciseIndex]}
      step={next}
      units={units}
      badge={badge}
    />
  )
}

interface StructuredSetProps extends StructuredStepProps {
  inputWeight: number
  inputReps: number
  inputRir: number
  isSubmitting: boolean
  onBack: () => void
  onWeightChange: (value: number) => void
  onRepsChange: (value: number) => void
  onRirChange: (value: number) => void
  onComplete: () => void
}

export function StructuredSetView({
  exercises,
  step,
  next,
  loggedSets,
  units,
  errorMessage,
  inputWeight,
  inputReps,
  inputRir,
  isSubmitting,
  onBack,
  onWeightChange,
  onRepsChange,
  onRirChange,
  onComplete,
}: StructuredSetProps) {
  const exercise = exercises[step.exerciseIndex]
  const { block } = step
  const { prescription, priorPerformance } = exercise
  const isFinisher = block?.purpose === "finisher"
  const participants = (block?.exerciseIds ?? []).flatMap((id, index) => {
    const entry = exercises.find((item) => item.exercise.id === id)
    if (!entry) return []
    const key = setKey(entry.prescription.ref, step.round)
    const completed = loggedSets.find(
      (set) =>
        set.syncStatus === "saved" &&
        setKey(set.prescriptionRef, set.setNumber) === key
    )
    return [{ entry, station: index + 1, completed }]
  })
  const previousParticipant =
    block?.format === "superset"
      ? participants.find(({ completed }) => completed)
      : undefined

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onComplete()
  }

  return (
    <main className="flex flex-1 flex-col pt-3.5">
      <form className="flex flex-1 flex-col" onSubmit={submit}>
        <div className="workout-grid">
          <section
            aria-labelledby="structured-exercise-title"
            className="grid gap-2"
          >
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
              <button
                type="button"
                onClick={onBack}
                aria-label="Return to workout library"
                className="workout-control size-12"
              >
                <ChevronLeft className="size-5" aria-hidden="true" />
              </button>
              <BlockHeading step={step} />
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2.5">
              <span
                className={cn(
                  "rounded-md px-2 py-0.5 text-xs font-extrabold",
                  isFinisher ? "bg-amber-300 text-black" : "bg-mint text-black"
                )}
              >
                {stationLabel(step)}
              </span>
              <h2
                id="structured-exercise-title"
                className="text-2xl font-extrabold tracking-tight"
              >
                {exercise.exercise.name}
              </h2>
              <span className="ml-auto text-xs font-semibold text-zinc-300">
                {loadText(exercise, units)}
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Target {targetText(exercise)}
            </p>
            {prescription.coachNote && (
              <WorkoutFormCue>{prescription.coachNote}</WorkoutFormCue>
            )}
          </section>
          <section
            className="workout-form workout-card grid gap-3 p-3 sm:p-4"
            aria-labelledby="structured-set-title"
          >
            <div className="border-execution-edge flex flex-wrap items-center justify-between gap-1 border-b pb-2">
              <h3 id="structured-set-title" className="text-sm font-extrabold">
                {block?.format === "circuit"
                  ? "Active station"
                  : `Set ${step.setNumber} of ${prescription.sets}`}
              </h3>
              <span
                className={cn(
                  "workout-label",
                  isFinisher ? "text-amber-300" : "text-mint"
                )}
              >
                {isFinisher
                  ? "Finisher"
                  : block?.format === "superset"
                    ? "Superset"
                    : block?.format === "circuit"
                      ? "Circuit"
                      : "Working set"}{" "}
                {stationLabel(step)}
              </span>
            </div>
            {!isBodyweight(exercise) && (
              <SpinnerInput
                label="Weight"
                value={inputWeight}
                step={units === "lbs" ? 5 : 2.5}
                min={0}
                max={units === "lbs" ? 1100 : 500}
                unit={units}
                hint={`${loadText(exercise, units)} target`}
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
              hint={targetText(exercise)}
              onChange={onRepsChange}
            />
            <fieldset className="grid min-w-0 gap-2">
              <legend className="float-left flex w-full flex-wrap items-baseline justify-between gap-x-2 text-xs font-bold">
                Reps in reserve
                <span className="text-xs font-medium text-zinc-400">
                  Target {prescription.rirTarget} RIR
                </span>
              </legend>
              <div className="grid grid-cols-5 gap-1.5">
                {[0, 1, 2, 3, 4].map((rir) => (
                  <button
                    key={rir}
                    type="button"
                    aria-pressed={Math.min(inputRir, 4) === rir}
                    onClick={() => onRirChange(rir)}
                    className="workout-control aria-pressed:border-mint/60 aria-pressed:bg-mint/15 aria-pressed:text-mint h-12 text-sm font-bold"
                  >
                    {rir}
                    {rir === 4 ? "+" : ""}
                  </button>
                ))}
              </div>
              {inputRir >= 4 && (
                <SpinnerInput
                  label="RIR"
                  value={inputRir}
                  step={1}
                  min={0}
                  max={10}
                  unit="RIR"
                  onChange={onRirChange}
                />
              )}
            </fieldset>
            {errorMessage && (
              <p role="alert" className="text-sm text-red-200">
                {errorMessage}
              </p>
            )}
          </section>
          <aside
            className="workout-context grid gap-2.5"
            aria-label="Workout context"
          >
            {previousParticipant?.completed && (
              <div className="workout-cue px-3 py-2.5">
                <Check
                  className="text-mint size-4 shrink-0"
                  aria-hidden="true"
                />
                <p className="text-sm">
                  <strong>{previousParticipant.entry.exercise.name}</strong>
                  <span className="ml-2 text-zinc-400">
                    {previousParticipant.completed.durationSeconds != null
                      ? `${previousParticipant.completed.durationSeconds}s`
                      : `${previousParticipant.completed.reps} reps`}{" "}
                    logged
                  </span>
                </p>
              </div>
            )}
            {block?.format === "circuit" && (
              <section className="workout-card p-3">
                <h3 className="workout-label">
                  Circuit progress ·{" "}
                  {participants.filter(({ completed }) => completed).length}/
                  {participants.length} complete
                </h3>
                <ol className="mt-2 grid gap-1.5">
                  {participants.map(({ entry, station, completed }) => {
                    const isCurrent = station === step.stationNumber
                    return (
                      <li
                        key={entry.exercise.id}
                        aria-current={isCurrent ? "step" : undefined}
                        className={cn(
                          "workout-tile flex items-center gap-2 p-2 text-sm",
                          isCurrent && "border-mint/50 bg-mint/10"
                        )}
                      >
                        {completed ? (
                          <Check
                            className="text-mint size-4 shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <span className="w-4 shrink-0 text-center text-xs text-zinc-400">
                            {station}
                          </span>
                        )}
                        <strong className="flex-1">
                          {entry.exercise.name}
                        </strong>
                        <span className="text-xs text-zinc-300">
                          {completed
                            ? "Done"
                            : isCurrent
                              ? "Active"
                              : "Upcoming"}
                        </span>
                      </li>
                    )
                  })}
                </ol>
              </section>
            )}
            <NextMovement
              exercises={exercises}
              step={step}
              next={next}
              units={units}
            />
            {priorPerformance && (
              <p className="workout-card p-3 text-xs text-zinc-300">
                <strong>Last session</strong> ·{" "}
                {!isBand(exercise.exercise.equipment) &&
                  `${formatWeight(priorPerformance.weightKg, units)} × `}
                {priorPerformance.reps} reps
                {priorPerformance.rirActual != null &&
                  ` · ${priorPerformance.rirActual} RIR`}
              </p>
            )}
            {prescription.loadBasis === "conservative_estimate" && (
              <p className="text-xs text-zinc-400">
                Conservative starting estimate. Adjust the load to meet your
                target RIR.
              </p>
            )}
          </aside>
        </div>
        <footer className="workout-footer">
          <button
            className="workout-primary"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Saving set…" : "Log set"}
            <ArrowRight className="size-5" aria-hidden="true" />
          </button>
        </footer>
      </form>
    </main>
  )
}

export function StructuredRecoveryView({
  exercises,
  step,
  next,
  loggedSets,
  units,
  errorMessage,
  secondsRemaining,
  secondsTotal,
  onAdjust,
  onSkip,
  following,
}: StructuredStepProps & {
  following?: WorkoutStep
  secondsRemaining: number
  secondsTotal: number
  onAdjust: (delta: number) => void
  onSkip: () => void
}) {
  const isTransition = step.recovery?.kind === "transition"
  const isRound = step.recovery?.kind === "round"
  const title = isTransition
    ? "Station transition"
    : isRound
      ? "Round recovery"
      : "Rest interval"
  const exercise = exercises[step.exerciseIndex]
  const completeKey = setKey(exercise.prescription.ref, step.setNumber)
  const logged = loggedSets.find(
    (set) => setKey(set.prescriptionRef, set.setNumber) === completeKey
  )
  return (
    <main className="flex flex-1 flex-col pt-4">
      <div className="workout-grid">
        <section aria-labelledby="structured-rest-title">
          <BlockHeading step={step}>
            <span className="workout-label text-mint">
              {isTransition ? "Transition" : "Resting"}
            </span>
          </BlockHeading>
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="structured-rest-title"
              className="text-2xl font-extrabold tracking-tight"
            >
              {title}
            </h2>
            <span className="font-mono text-xs text-zinc-400">
              {secondsTotal}s {isTransition ? "transition" : "rest"}
            </span>
          </div>
        </section>
        <section className="workout-form workout-card p-4" aria-label={title}>
          <RestTimer
            secondsRemaining={secondsRemaining}
            secondsTotal={secondsTotal}
            onAdjust={onAdjust}
            adjustBy={isTransition ? 10 : 30}
            label="Remaining"
          />
        </section>
        <aside
          className="workout-context grid gap-2.5"
          aria-label="Upcoming movements"
        >
          {next && (
            <StepSummary
              exercise={exercises[next.exerciseIndex]}
              step={next}
              units={units}
              badge={`Up next · ${isRound ? `Round ${next.round}/${next.block?.rounds}` : isTransition ? `Station ${next.stationNumber}/${next.block?.exerciseIds.length}` : `Set ${next.setNumber}`}`}
            />
          )}
          {following &&
            next &&
            following.block === next.block &&
            following.exerciseIndex !== next.exerciseIndex &&
            following.round === next.round && (
              <StepSummary
                exercise={exercises[following.exerciseIndex]}
                step={following}
                units={units}
                badge="Followed by"
              />
            )}
          {logged && (
            <p className="workout-card flex items-center gap-2 p-3 text-sm">
              <Check className="text-mint size-4 shrink-0" aria-hidden="true" />
              <span>
                <strong>{exercise.exercise.name}</strong> ·{" "}
                {logged.durationSeconds != null
                  ? `${logged.durationSeconds}s logged`
                  : `${logged.reps} reps logged`}
              </span>
            </p>
          )}
          {isTransition && (
            <p className="text-xs text-zinc-400">
              <Clock className="mr-1 inline size-3" aria-hidden="true" />{" "}
              Prepare for the next movement.
            </p>
          )}
          {errorMessage && (
            <p role="alert" className="text-sm text-red-200">
              {errorMessage}
            </p>
          )}
        </aside>
      </div>
      <footer className="workout-footer">
        <button type="button" className="workout-primary" onClick={onSkip}>
          <FastForward className="size-5" aria-hidden="true" />
          {isTransition ? "Skip transition" : "Skip rest"}
        </button>
      </footer>
    </main>
  )
}
