import "./workoutExecution.css"
import type { WorkoutStep } from "../../../lib/workoutSequence"

interface SessionHeaderProps {
  title: string
  currentExerciseIndex: number
  totalExercises: number
  elapsedSeconds: number
  totalVolumeKg: number
  units: "kg" | "lbs"
  step?: WorkoutStep
  timed?: boolean
}

export function formatWorkoutTime(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return `${minutes}:${String(remainder).padStart(2, "0")}`
}

export function SessionHeader({
  title,
  currentExerciseIndex,
  totalExercises,
  elapsedSeconds,
  totalVolumeKg,
  units,
  step,
  timed,
}: SessionHeaderProps) {
  const block = step?.block
  const isCircuit = block?.format === "circuit"
  const isPaired = block && block.format !== "straight"
  const station = step && (isCircuit || timed)
  return (
    <header className="workout-execution border-execution-edge border-b pb-3">
      <div className="mb-3 flex min-h-9 items-center gap-2.5">
        <span
          className="bg-mint size-2 shrink-0 rounded-full"
          aria-hidden="true"
        />
        <h1 className="text-xs font-extrabold tracking-wider uppercase">
          {title}
        </h1>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-sm font-bold tabular-nums">
        <div className="workout-tile px-2.5 py-2 sm:px-3">
          <dt className="workout-label">
            {station ? "Station" : isPaired ? "Round" : "Progress"}
          </dt>
          <dd>
            {station
              ? step.stationNumber
              : isPaired
                ? step?.round
                : currentExerciseIndex + 1}
            <span className="font-medium text-zinc-400">
              /
              {station
                ? (block?.exerciseIds.length ?? 1)
                : isPaired
                  ? block.rounds
                  : `${totalExercises} Ex`}
            </span>
          </dd>
        </div>
        <div className="workout-tile px-2.5 py-2 sm:px-3">
          <dt className="workout-label">
            {station ? (isPaired ? "Round" : "Set") : "Volume"}
          </dt>
          <dd>
            {station ? (
              <>
                {step.round}
                {isPaired && (
                  <span className="font-medium text-zinc-400">
                    /{block.rounds}
                  </span>
                )}
              </>
            ) : (
              <>
                {totalVolumeKg.toLocaleString()}{" "}
                <span className="text-[11px] text-zinc-400 uppercase">
                  {units}
                </span>
              </>
            )}
          </dd>
        </div>
        <div className="workout-tile px-2.5 py-2 sm:px-3">
          <dt className="workout-label">Elapsed</dt>
          <dd className="text-mint font-mono">
            {formatWorkoutTime(elapsedSeconds).padStart(5, "0")}
          </dd>
        </div>
      </dl>
    </header>
  )
}
