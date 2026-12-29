import { Clock3, Dumbbell, Layers, ListOrdered, Timer } from "lucide-react"
import type {
  OnDemandWorkoutSummary,
  WorkoutTelemetry,
} from "../../lib/workoutTelemetry"
import { displayWeight } from "../../lib/weightUnits"
import type { WeightUnit } from "../../lib/weightUnits"
import { cn } from "../../lib/utils"

export function WorkoutMetrics({
  telemetry,
  units,
  compact = false,
  onDemandSummary,
}: {
  telemetry: WorkoutTelemetry
  units: WeightUnit
  compact?: boolean
  onDemandSummary?: OnDemandWorkoutSummary
}) {
  const minutes = Math.floor(telemetry.elapsedSeconds / 60)
  const seconds = String(telemetry.elapsedSeconds % 60).padStart(2, "0")
  const metrics: {
    label: string
    value: string
    unit?: string
    icon?: typeof Timer
    prominent?: boolean
  }[] = [
    {
      label: compact ? "Volume" : "Total Volume",
      value: displayWeight(telemetry.volumeKg, units).toLocaleString(),
      unit: units,
    },
    {
      label: compact ? "Sets" : "Sets Logged",
      value: telemetry.setsLogged.toLocaleString(),
    },
    {
      label: "Duration",
      value: `${minutes}:${seconds}`,
    },
    {
      label: "Avg RIR",
      value: telemetry.averageRir?.toFixed(1) ?? "—",
    },
  ]
  if (onDemandSummary && !compact) {
    const { blocks, exerciseCount, totalHoldSeconds } = onDemandSummary
    const completedBlocks = blocks.filter((block) => block.completed).length
    const holdMinutes = Math.floor(totalHoldSeconds / 60)
    const holdSeconds = totalHoldSeconds % 60
    metrics.splice(
      0,
      metrics.length,
      { label: "Duration", value: `${minutes}:${seconds}`, icon: Clock3 },
      {
        label: "Working sets",
        value: telemetry.setsLogged.toLocaleString(),
        icon: Dumbbell,
      },
      {
        label: "Blocks completed",
        value: String(completedBlocks),
        icon: Layers,
      },
      { label: "Exercises", value: String(exerciseCount), icon: ListOrdered },
      {
        label: "Total hold duration",
        value: holdMinutes
          ? `${holdMinutes}m ${holdSeconds}s`
          : `${holdSeconds}s`,
        icon: Timer,
        prominent: true,
      },
      metrics[0],
      metrics[3]
    )
  }

  return (
    <dl
      className={cn(
        "grid",
        compact
          ? "bg-elevated grid-cols-4 divide-x divide-(--color-edge-panel) rounded-xl py-3"
          : "grid-cols-2 gap-2.5"
      )}
    >
      {metrics.map(({ label, value, unit, icon: Icon, prominent }) => (
        <div
          key={label}
          className={cn(
            "min-w-0",
            prominent &&
              "col-span-2 flex flex-wrap items-center justify-between gap-2",
            compact
              ? "px-1 text-center"
              : "closeout-card bg-elevated px-3.5 py-3"
          )}
        >
          <dt
            className={cn(
              "section-label flex items-center gap-1.5",
              compact && "block tracking-normal"
            )}
          >
            {Icon && (
              <Icon className="text-mint size-4 shrink-0" aria-hidden="true" />
            )}
            {label}
          </dt>
          <dd
            className={cn(
              "mt-1 font-extrabold tracking-tight break-words tabular-nums",
              compact ? "text-sm" : prominent ? "mt-0 text-base" : "text-[22px]"
            )}
          >
            {value}
            {unit && " "}
            {unit && (
              <span className="text-secondary-text ml-1 text-[10px] font-bold uppercase">
                {unit}
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}
