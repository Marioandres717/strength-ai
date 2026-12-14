import type { WorkoutTelemetry } from "../../lib/workoutTelemetry"
import { displayWeight } from "../../lib/weightUnits"
import type { WeightUnit } from "../../lib/weightUnits"
import { cn } from "../../lib/utils"

export function WorkoutMetrics({
  telemetry,
  units,
  compact = false,
}: {
  telemetry: WorkoutTelemetry
  units: WeightUnit
  compact?: boolean
}) {
  const minutes = Math.floor(telemetry.elapsedSeconds / 60)
  const seconds = String(telemetry.elapsedSeconds % 60).padStart(2, "0")
  const metrics = [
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

  return (
    <dl
      className={cn(
        "grid",
        compact
          ? "grid-cols-4 divide-x divide-(--closeout-line) rounded-xl bg-(--closeout-elevated) py-3"
          : "grid-cols-2 gap-2.5"
      )}
    >
      {metrics.map(({ label, value, unit }) => (
        <div
          key={label}
          className={cn(
            "min-w-0",
            compact
              ? "px-1 text-center"
              : "closeout-card bg-(--closeout-elevated) px-3.5 py-3"
          )}
        >
          <dt className={cn("closeout-label", compact && "tracking-normal")}>
            {label}
          </dt>
          <dd
            className={cn(
              "mt-1 font-extrabold tracking-tight break-words tabular-nums",
              compact ? "text-sm" : "text-[22px]"
            )}
          >
            {value}
            {unit && " "}
            {unit && (
              <span className="ml-1 text-[10px] font-bold text-(--closeout-muted) uppercase">
                {unit}
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}
