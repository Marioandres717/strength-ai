import { ArrowLeft, ArrowRight } from "lucide-react"
import type { SessionExercise } from "../../types/session"

function focusHeading(element: HTMLHeadingElement | null) {
  element?.focus()
}

export function WorkoutSwapPicker({
  current,
  options,
  pending,
  error,
  onSwap,
  onBack,
}: {
  current: SessionExercise
  options: SessionExercise[]
  pending: boolean
  error: string | null
  onSwap: (exerciseId: string) => void
  onBack: () => void
}) {
  return (
    <main className="flex flex-1 flex-col gap-4 pt-4">
      <div>
        <h2
          ref={focusHeading}
          tabIndex={-1}
          className="text-2xl font-extrabold"
        >
          Swap exercise
        </h2>
        <p className="text-sm text-zinc-300">Replace {current.exercise.name}</p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-200">
          {error}
        </p>
      )}
      {pending && (
        <p role="status" className="text-sm">
          Saving replacement…
        </p>
      )}
      <ul className="grid gap-2">
        {options.map(({ exercise }) => (
          <li key={exercise.id}>
            <button
              type="button"
              className="workout-card flex min-h-14 w-full items-center justify-between gap-3 p-3 text-left disabled:opacity-50"
              disabled={pending}
              onClick={() => onSwap(exercise.id)}
            >
              <span>
                <span className="block font-semibold">{exercise.name}</span>
                <span className="block text-xs text-zinc-300 capitalize">
                  {exercise.equipment.join(", ") || "Bodyweight"}
                </span>
              </span>
              <ArrowRight
                className="text-mint size-4 shrink-0"
                aria-hidden="true"
              />
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="workout-control min-h-11 gap-2 self-start px-3 text-sm"
        disabled={pending}
        onClick={onBack}
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Back
      </button>
    </main>
  )
}
