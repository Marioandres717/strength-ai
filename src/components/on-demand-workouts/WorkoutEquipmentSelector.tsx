import { useId, useState } from "react"
import {
  Building2,
  BicepsFlexed,
  PersonStanding,
  Weight,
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

const freeWeights = ["barbell", "dumbbell", "kettlebell", "trap bar", "ez bar"]
const groups = [
  {
    label: "Free weights",
    items: equipmentKeys.filter((key) => freeWeights.includes(key)),
  },
  {
    label: "Machines",
    items: equipmentKeys.filter((key) => key.endsWith(" machine")),
  },
  {
    label: "Accessories",
    items: equipmentKeys.filter(
      (key) => !freeWeights.includes(key) && !key.endsWith(" machine")
    ),
  },
]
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
  {
    label: "Kettlebells",
    description: "Single bell",
    keys: ["kettlebell"],
    icon: Weight,
  },
  {
    label: "Resistance bands",
    description: "Adjust tension",
    keys: ["resistance band"],
    icon: BicepsFlexed,
  },
  {
    label: "Bodyweight",
    description: "No equipment",
    keys: [],
    icon: PersonStanding,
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
        className="grid grid-cols-2 gap-2 min-[375px]:grid-cols-3"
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
          <div className="grid gap-3">
            {groups.map(({ label, items }) => (
              <fieldset key={label} className="min-w-0">
                <legend className="section-label mb-1">{label}</legend>
                <div className="flex flex-wrap gap-1.5">
                  {items.map((key) => {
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
                        <Icon
                          className="size-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="capitalize">
                          {key === "dumbbell" ? "dumbbells" : key}
                        </span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>
            ))}
            <div>
              <h3 className="section-label mb-1">Bodyweight</h3>
              <p className="generator-muted text-xs">
                {selected.length
                  ? "Bodyweight exercises are available unless excluded in your request."
                  : "Bodyweight only"}
              </p>
            </div>
          </div>
        )}
      </div>
    </FieldSet>
  )
}
