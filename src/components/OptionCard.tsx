import { Circle, CircleCheck } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import "./onboarding.css"

export interface OptionCardProps {
  icon: LucideIcon
  label: string
  sublabel?: string
  detail?: string
  selected: boolean
  onSelect: () => void
}

export function OptionCard({
  icon: Icon,
  label,
  sublabel,
  detail,
  selected,
  onSelect,
}: OptionCardProps) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className="onboarding-choice flex w-full items-center gap-4 p-4 text-left max-[359px]:gap-3 max-[359px]:p-3"
    >
      <span className="onboarding-choice-icon grid size-12 shrink-0 place-items-center rounded-xl border max-[359px]:size-10">
        <Icon aria-hidden="true" className="size-[22px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="text-[22px]/7 font-bold tracking-[-0.01em] max-[359px]:text-lg">
            {label}
          </span>
          {detail && (
            <span className="onboarding-detail rounded-full border px-2 py-0.5 text-[11px]/4 font-semibold">
              {detail}
            </span>
          )}
        </span>
        {sublabel && (
          <span className="mt-0.5 block text-xs/4 text-(--onboarding-muted)">
            {sublabel}
          </span>
        )}
      </span>
      {selected ? (
        <CircleCheck
          aria-hidden="true"
          className="size-5 shrink-0 text-(--onboarding-accent)"
        />
      ) : (
        <Circle
          aria-hidden="true"
          className="size-5 shrink-0 text-(--onboarding-border-strong)"
        />
      )}
    </button>
  )
}
