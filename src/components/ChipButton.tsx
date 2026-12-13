import "./onboarding.css"

export interface ChipButtonProps {
  label: string
  sublabel?: string
  badge?: string
  selected: boolean
  onSelect: () => void
}

export function ChipButton({
  label,
  sublabel,
  badge,
  selected,
  onSelect,
}: ChipButtonProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={sublabel ? `${label} ${sublabel}` : label}
      aria-pressed={selected}
      className="onboarding-choice relative flex min-h-16 flex-col items-center justify-center px-1 py-2 text-center data-[duration=true]:min-h-20"
      data-duration={sublabel === "min"}
    >
      {badge && (
        <span className="onboarding-popular absolute -top-2.5 rounded-full border px-2 py-0.5 text-[9px]/3 font-bold tracking-wider uppercase">
          {badge}
        </span>
      )}
      <span className="onboarding-chip-value text-[22px]/none font-bold tabular-nums">
        {label}
      </span>
      {sublabel && (
        <span className="onboarding-chip-unit mt-1 text-[10px]/3 font-bold tracking-widest uppercase">
          {sublabel}
        </span>
      )}
    </button>
  )
}
