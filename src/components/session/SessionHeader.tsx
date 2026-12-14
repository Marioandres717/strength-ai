import "./workoutExecution.css"

interface SessionHeaderProps {
  title: string
  currentExerciseIndex: number
  totalExercises: number
  elapsedSeconds: number
  totalVolumeKg: number
  units: "kg" | "lbs"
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
}: SessionHeaderProps) {
  return (
    <header className="workout-execution border-b border-(--workout-line) pb-3">
      <div className="mb-3 flex min-h-9 items-center gap-2.5">
        <span
          className="size-2 shrink-0 rounded-full bg-(--workout-mint)"
          aria-hidden="true"
        />
        <h1 className="text-xs font-extrabold tracking-wider uppercase">
          {title}
        </h1>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-sm font-bold tabular-nums">
        <div className="workout-tile px-2.5 py-2 sm:px-3">
          <dt className="workout-label">Progress</dt>
          <dd>
            {currentExerciseIndex + 1}
            <span className="font-medium text-zinc-400">
              /{totalExercises} Ex
            </span>
          </dd>
        </div>
        <div className="workout-tile px-2.5 py-2 sm:px-3">
          <dt className="workout-label">Volume</dt>
          <dd>
            {totalVolumeKg.toLocaleString()}{" "}
            <span className="text-[11px] text-zinc-400 uppercase">{units}</span>
          </dd>
        </div>
        <div className="workout-tile px-2.5 py-2 sm:px-3">
          <dt className="workout-label">Elapsed</dt>
          <dd className="font-mono text-(--workout-mint)">
            {formatWorkoutTime(elapsedSeconds).padStart(5, "0")}
          </dd>
        </div>
      </dl>
    </header>
  )
}
