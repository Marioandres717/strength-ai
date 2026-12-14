import { useId, useState } from "react"
import "./workoutExecution.css"

interface SpinnerInputProps {
  label: string
  value: number
  step: number
  min: number
  max: number
  unit: string
  hint?: string
  onChange: (v: number) => void
}

export function SpinnerInput({
  label,
  value,
  step,
  min,
  max,
  unit,
  hint,
  onChange,
}: SpinnerInputProps) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const isWeight = unit === "kg" || unit === "lbs"

  const adjust = (delta: number) => {
    setDraft(null)
    onChange(Math.max(min, Math.min(max, value + delta)))
  }

  return (
    <div className="workout-execution workout-tile workout-stepper grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-1 p-2">
      <div className="pl-1 min-[360px]:pl-2">
        <label
          htmlFor={id}
          className="block text-xs font-extrabold tracking-wider uppercase"
        >
          {label}
        </label>
        {hint && (
          <p
            id={`${id}-hint`}
            className="mt-0.5 text-[11px] font-medium text-zinc-400"
          >
            {hint}
          </p>
        )}
      </div>
      <div className="flex items-center gap-1 min-[360px]:gap-3">
        <button
          type="button"
          onClick={() => adjust(-step)}
          disabled={draft === null && value <= min}
          aria-label={`Decrease ${label}`}
          className="workout-control size-12 text-xl font-bold"
        >
          −
        </button>
        <div className="relative h-12 w-14 text-center min-[360px]:w-16">
          <input
            id={id}
            type="number"
            required
            min={min}
            max={max}
            step={isWeight ? "any" : 1}
            inputMode={isWeight ? "decimal" : "numeric"}
            aria-describedby={hint ? `${id}-unit ${id}-hint` : `${id}-unit`}
            value={draft ?? value}
            onChange={(event) => {
              const input = event.currentTarget
              setDraft(input.value)
              if (input.validity.valid) onChange(input.valueAsNumber)
            }}
            onBlur={(event) => {
              if (event.currentTarget.validity.valid) setDraft(null)
            }}
            className="workout-number h-full w-full rounded-lg bg-transparent pb-3 text-center font-mono text-xl font-bold tracking-tight text-white tabular-nums min-[360px]:text-2xl"
          />
          <span
            id={`${id}-unit`}
            className="pointer-events-none absolute inset-x-0 bottom-0.5 text-[9px] font-bold tracking-widest text-zinc-400 uppercase"
          >
            {unit}
          </span>
        </div>
        <button
          type="button"
          onClick={() => adjust(step)}
          disabled={draft === null && value >= max}
          aria-label={`Increase ${label}`}
          className="workout-control size-12 text-xl font-bold"
        >
          +
        </button>
      </div>
    </div>
  )
}
