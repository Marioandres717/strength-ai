import { useId, useState } from "react"
import {
  Building2,
  Check,
  ChevronDown,
  DoorOpen,
  Dumbbell,
  Plus,
} from "lucide-react"
import { exercises } from "../../../data/exercises"
import { Button } from "../ui/button"
import { FieldSet } from "../ui/field"

const equipmentKeys = [
  ...new Set(exercises.flatMap(({ equipment }) => equipment)),
]
  .filter((key) => key !== "bodyweight")
  .sort()

const presets = [
  {
    label: "Full Gym",
    description: `All ${equipmentKeys.length} items`,
    keys: equipmentKeys,
    icon: Building2,
  },
  {
    label: "Home DBs",
    description: "DBs + Bench",
    keys: ["dumbbell", "bench"],
    icon: Dumbbell,
  },
  {
    label: "Minimal",
    description: "Pull-up bar + bodyweight",
    keys: ["pull-up bar"],
    icon: DoorOpen,
  },
]

export function WorkoutEquipmentSelector({
  equipment,
  onChange,
}: {
  equipment: string[]
  onChange: (equipment: string[]) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const listId = useId()
  const headingId = useId()
  const selected = equipment.filter((key) => key !== "bodyweight")

  return (
    <FieldSet className="gap-3" aria-labelledby={headingId}>
      <div className="flex items-center justify-between gap-2">
        <span id={headingId} className="section-label">
          Available equipment
        </span>
        <Button
          type="button"
          variant="ghost"
          className="generator-mint min-h-11 px-2 text-xs"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded(!expanded)}
        >
          Customize ({selected.length})
          <ChevronDown
            className={expanded ? "rotate-180" : undefined}
            aria-hidden="true"
          />
        </Button>
      </div>
      <div
        role="group"
        aria-label="Equipment presets"
        className="grid grid-cols-3 gap-2"
      >
        {presets.map(({ label, description, keys, icon: Icon }) => (
          <Button
            key={label}
            type="button"
            variant="ghost"
            aria-label={label}
            aria-pressed={
              keys.length === selected.length &&
              keys.every((key) => selected.includes(key))
            }
            onClick={() => onChange(keys)}
            className="generator-option h-auto min-h-18 flex-col items-start justify-start gap-1 px-2 py-2.5 text-left text-xs whitespace-normal"
          >
            <Icon aria-hidden="true" />
            <span className="font-bold">{label}</span>
            <span className="generator-muted text-[11px] leading-tight">
              {description}
            </span>
          </Button>
        ))}
      </div>
      <div
        id={listId}
        hidden={!expanded}
        className="border-edge-strong border-t pt-2"
      >
        {expanded && (
          <div className="flex flex-wrap gap-1.5">
            {equipmentKeys.map((key) => {
              const checked = selected.includes(key)
              const Icon = checked ? Check : Plus
              return (
                <label
                  key={key}
                  className="generator-choice min-h-11 gap-1.5 text-xs"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(event) =>
                      onChange(
                        event.target.checked
                          ? [...selected, key]
                          : selected.filter((item) => item !== key)
                      )
                    }
                  />
                  <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="capitalize">
                    {key === "dumbbell" ? "dumbbells" : key}
                  </span>
                </label>
              )
            })}
            {selected.length === 0 && (
              <p className="generator-muted w-full text-xs">Bodyweight only</p>
            )}
          </div>
        )}
      </div>
    </FieldSet>
  )
}
