import { useRef, useState } from "react"
import type { FormEvent, ReactNode } from "react"
import {
  ArrowRight,
  Bed,
  Bolt,
  Check,
  ChevronDown,
  Dumbbell,
  Plus,
  Sparkles,
  Target,
  X,
} from "lucide-react"
import { exercises } from "../../../data/exercises"
import { inferWorkoutEffort } from "../../../lib/workoutEffort"
import type { getOnDemandWorkoutDefaultsFn } from "../../functions/getOnDemandWorkoutDefaults"
import { parseOnDemandWorkoutPrompt } from "../../types/on-demand-workout"
import type { GenerateOnDemandWorkoutInput } from "../../types/on-demand-workout"
import type { WorkoutEffort } from "../../types/workout-blocks"
import { Button } from "../ui/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "../ui/field"
import { Input } from "../ui/input"
import { Textarea } from "../ui/textarea"
import { WorkoutEditorHeader } from "./WorkoutEditorHeader"
import { effortOptions } from "./workoutEffortOptions"
import "./onDemandWorkoutGenerator.css"

const equipmentKeys = [
  ...new Set(exercises.flatMap((exercise) => exercise.equipment)),
].sort()
const equipmentPresets = [
  { label: "Full gym", items: equipmentKeys, icon: Dumbbell },
  { label: "Home dumbbells", items: ["dumbbell", "bench"], icon: Bolt },
  { label: "Bodyweight", items: ["bodyweight"], icon: Bed },
]
const durations = [30, 45, 60, 90]
const focuses = [
  { value: "mixed", label: "Mixed" },
  { value: "strength", label: "Strength" },
  { value: "hypertrophy", label: "Hypertrophy" },
] as const
const experiences = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
] as const
const presets = [
  {
    label: "40 min DB Upper & Arms",
    icon: Bolt,
    prompt: "40 min, dumbbells only, upper body with an arms finisher",
  },
  {
    label: "30 min Hotel Core & Legs",
    icon: Bed,
    prompt: "30 min, hotel room bodyweight core and legs",
    equipment: ["bodyweight"],
  },
  {
    label: "Barbell Bench & Back",
    icon: Dumbbell,
    prompt: "Heavy barbell bench with paused reps and an upper-back pull",
    equipment: ["barbell", "bench", "rack"],
  },
]

type WorkoutRequest = Omit<GenerateOnDemandWorkoutInput, "requestId">

export function OnDemandWorkoutGenerator({
  defaults,
  initialPrompt,
  initialEffort,
  regenerateFromId,
  busy = false,
  checking = false,
  onGenerate,
  children,
}: {
  defaults?: Awaited<ReturnType<typeof getOnDemandWorkoutDefaultsFn>>
  initialPrompt?: string
  initialEffort?: WorkoutEffort
  regenerateFromId?: string
  busy?: boolean
  checking?: boolean
  onGenerate: (request: WorkoutRequest) => void
  children?: ReactNode
}) {
  const [prompt, setPrompt] = useState(initialPrompt ?? "")
  const [effortOverride, setEffortOverride] = useState<WorkoutEffort>()
  const [timeOverridden, setTimeOverridden] = useState(false)
  const [equipmentOverridden, setEquipmentOverridden] = useState(false)
  const [time, setTime] = useState(String(defaults?.timeMinutes ?? 30))
  const [equipment, setEquipment] = useState(
    defaults?.equipment ?? ["dumbbell"]
  )
  const [experience, setExperience] = useState(
    defaults?.experience ?? "beginner"
  )
  const [focus, setFocus] = useState(defaults?.focus ?? "mixed")
  const [units, setUnits] = useState(defaults?.units ?? "kg")
  const [energy, setEnergy] = useState("")
  const [soreness, setSoreness] = useState("")
  const [tweak, setTweak] = useState("")
  const promptRef = useRef<HTMLTextAreaElement>(null)
  const tweakEffort = effortOverride ? undefined : inferWorkoutEffort(tweak)
  const promptEffort =
    effortOverride || initialEffort ? undefined : inferWorkoutEffort(prompt)
  const effort =
    effortOverride ?? tweakEffort ?? initialEffort ?? promptEffort ?? "moderate"

  function updatePrompt(value: string, suggestedEquipment?: string[]) {
    setPrompt(value)
    const parsed = parseOnDemandWorkoutPrompt(value)
    if (!timeOverridden && parsed.timeMinutes)
      setTime(String(parsed.timeMinutes))
    const nextEquipment = parsed.equipment ?? suggestedEquipment
    if (!equipmentOverridden && nextEquipment) setEquipment(nextEquipment)
  }

  function clearPrompt() {
    updatePrompt("")
    promptRef.current?.focus()
  }

  function changeTime(value: string) {
    setTimeOverridden(true)
    setTime(value)
  }

  function toggleEquipment(key: string, selected: boolean) {
    setEquipmentOverridden(true)
    setEquipment((current) =>
      selected ? [...current, key] : current.filter((item) => item !== key)
    )
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || checking || !prompt.trim()) return
    onGenerate({
      prompt,
      timeMinutes: Number(time),
      equipment,
      experience,
      focus,
      units,
      ...(effortOverride ? { effort: effortOverride } : {}),
      ...(energy ? { energy: Number(energy) } : {}),
      ...(soreness ? { soreness } : {}),
      ...(regenerateFromId ? { regenerateFromId, tweak } : {}),
    })
  }

  return (
    <div className="workout-generator">
      <WorkoutEditorHeader
        screen="generator"
        title={regenerateFromId ? "Regenerate workout" : "AI Workout Generator"}
      />
      <main className="generator-width flex flex-col gap-5 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <form className="flex flex-col gap-5" onSubmit={submit}>
          <FieldGroup className="generator-panel gap-3">
            <Field className="gap-2">
              <FieldLabel
                htmlFor="workout-prompt"
                className="section-label leading-3.5"
              >
                <Target
                  className="generator-mint size-4 shrink-0"
                  aria-hidden="true"
                />
                What do you want to train?
              </FieldLabel>
              <div className="relative">
                <Textarea
                  ref={promptRef}
                  id="workout-prompt"
                  className="generator-input min-h-24 py-3 pr-14"
                  required
                  maxLength={2000}
                  rows={3}
                  aria-describedby="generator-overrides"
                  value={prompt}
                  onChange={(event) => updatePrompt(event.target.value)}
                  placeholder="40 min, dumbbells only, upper body"
                />
                {prompt && (
                  <Button
                    variant="ghost"
                    size="icon"
                    type="button"
                    className="generator-clear absolute right-1 bottom-1 size-11"
                    aria-label="Clear prompt"
                    onClick={clearPrompt}
                  >
                    <X aria-hidden="true" />
                  </Button>
                )}
              </div>
            </Field>
            <div
              role="group"
              aria-label="Quick presets"
              className="flex flex-col gap-1"
            >
              <p className="section-label leading-3.5">Quick presets</p>
              <div className="flex flex-wrap gap-1.5">
                {presets.map(
                  ({
                    label,
                    icon: Icon,
                    prompt: suggestion,
                    equipment: suggestedEquipment,
                  }) => (
                    <Button
                      key={label}
                      type="button"
                      variant="ghost"
                      className="generator-option min-h-11 rounded-full text-xs"
                      onClick={() =>
                        updatePrompt(suggestion, suggestedEquipment)
                      }
                    >
                      <Icon className="generator-mint" aria-hidden="true" />
                      {label}
                    </Button>
                  )
                )}
              </div>
            </div>
          </FieldGroup>
          <FieldSet className="generator-panel relative gap-2">
            <FieldLegend className="section-label mb-0 px-1 leading-3.5">
              Effort level
            </FieldLegend>
            <div className="grid grid-cols-2 gap-2">
              {effortOptions.map(({ value, label, description }, index) => (
                <label
                  key={value}
                  className="generator-choice generator-effort-card"
                >
                  <input
                    type="radio"
                    name="workout-effort"
                    value={value}
                    checked={effort === value}
                    aria-labelledby={`effort-label-${value}`}
                    aria-describedby={`effort-description-${value}`}
                    onChange={() => setEffortOverride(value)}
                    onClick={() => setEffortOverride(value)}
                  />
                  <span className="flex items-center justify-between gap-2">
                    <span className="generator-effort-meter" aria-hidden="true">
                      {[0, 1, 2, 3].map((bar) => (
                        <span key={bar} data-filled={bar <= index} />
                      ))}
                    </span>
                    <span className="generator-effort-check" aria-hidden="true">
                      <Check className="generator-mark size-3" />
                    </span>
                  </span>
                  <span>
                    <span
                      id={`effort-label-${value}`}
                      className="block text-sm font-extrabold"
                    >
                      {label}
                    </span>
                    <span
                      id={`effort-description-${value}`}
                      className="generator-effort-description block text-xs font-medium"
                    >
                      {description}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            <p
              className="generator-mint absolute -top-2 right-4 text-xs font-semibold"
              role="status"
            >
              {tweakEffort ? "From tweak" : promptEffort ? "From prompt" : ""}
            </p>
          </FieldSet>
          <p id="generator-overrides" className="generator-notice text-xs">
            Manual selections take priority over your prompt.
          </p>
          <FieldGroup className="generator-panel gap-5">
            <Field className="gap-2">
              <div className="flex items-center justify-between gap-3">
                <FieldLabel
                  htmlFor="workout-time"
                  className="section-label leading-3.5"
                >
                  Minutes available
                </FieldLabel>
                <Input
                  id="workout-time"
                  type="number"
                  min={10}
                  max={120}
                  required
                  className="generator-input generator-time w-24"
                  value={time}
                  onChange={(event) => changeTime(event.target.value)}
                />
              </div>
              <div
                className="grid grid-cols-4 gap-2"
                role="group"
                aria-label="Duration shortcuts"
              >
                {durations.map((duration) => (
                  <Button
                    key={duration}
                    type="button"
                    variant="ghost"
                    className="generator-option min-h-11 px-1 text-xs"
                    aria-pressed={Number(time) === duration}
                    onClick={() => changeTime(String(duration))}
                  >
                    {duration} min
                  </Button>
                ))}
              </div>
            </Field>
            <FieldSet className="gap-2">
              <FieldLegend className="section-label leading-3.5">
                Focus
              </FieldLegend>
              <div className="grid grid-cols-2 gap-2">
                {focuses.map(({ value, label }) => (
                  <label key={value} className="generator-choice">
                    <input
                      type="radio"
                      name="workout-focus"
                      value={value}
                      checked={focus === value}
                      onChange={() => setFocus(value)}
                    />
                    {label}
                    <Check
                      className="generator-mark size-4 shrink-0"
                      aria-hidden="true"
                    />
                  </label>
                ))}
              </div>
            </FieldSet>
            <FieldSet className="gap-2">
              <FieldLegend className="section-label leading-3.5">
                Experience
              </FieldLegend>
              <div className="generator-segment grid grid-cols-3 gap-1">
                {experiences.map(({ value, label }) => (
                  <label
                    key={value}
                    className="generator-choice justify-center px-1 text-center text-xs"
                  >
                    <input
                      type="radio"
                      name="workout-experience"
                      value={value}
                      checked={experience === value}
                      onChange={() => setExperience(value)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </FieldSet>
            <FieldSet
              className="gap-2"
              aria-describedby="generator-equipment-description"
            >
              <FieldLegend className="section-label leading-3.5">
                Available equipment
              </FieldLegend>
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-xs">
                <p
                  id="generator-equipment-description"
                  className="generator-muted"
                >
                  Select only what you have available.
                </p>
                <p className="generator-mint tabular-nums">
                  {equipment.length} selected
                </p>
              </div>
              <div
                role="group"
                aria-label="Equipment presets"
                className="grid grid-cols-3 gap-2"
              >
                {equipmentPresets.map(({ label, items, icon: Icon }) => (
                  <Button
                    key={label}
                    type="button"
                    variant="ghost"
                    className="generator-option min-h-12 flex-col gap-1 px-1 py-2 text-center text-xs whitespace-normal"
                    aria-pressed={
                      items.length === equipment.length &&
                      items.every((item) => equipment.includes(item))
                    }
                    onClick={() => {
                      setEquipmentOverridden(true)
                      setEquipment(items)
                    }}
                  >
                    <Icon aria-hidden="true" />
                    {label}
                  </Button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {equipmentKeys.map((key) => {
                  const selected = equipment.includes(key)
                  const Icon = selected ? Check : Plus
                  return (
                    <label
                      key={key}
                      className="generator-choice gap-1.5 text-xs"
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={(event) =>
                          toggleEquipment(key, event.target.checked)
                        }
                      />
                      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                      <span>{key}</span>
                    </label>
                  )
                })}
              </div>
            </FieldSet>
            <Field className="gap-2">
              <FieldLabel
                htmlFor="workout-units"
                className="section-label leading-3.5"
              >
                Display units
              </FieldLabel>
              <select
                id="workout-units"
                value={units}
                onChange={(event) =>
                  setUnits(event.target.value === "lbs" ? "lbs" : "kg")
                }
                className="generator-input rounded-lg border px-3"
              >
                <option value="kg">kg</option>
                <option value="lbs">lb</option>
              </select>
            </Field>
            <details className="generator-readiness">
              <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-2 text-sm font-bold">
                <span className="flex items-center gap-2">
                  <Bolt className="generator-mint size-4" aria-hidden="true" />
                  Readiness assessment
                </span>
                <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
              </summary>
              <FieldGroup className="gap-3 pb-2">
                <Field className="gap-2">
                  <FieldLabel
                    htmlFor="workout-energy"
                    className="section-label leading-3.5"
                  >
                    Energy (optional, 1–5)
                  </FieldLabel>
                  <Input
                    id="workout-energy"
                    type="number"
                    min={1}
                    max={5}
                    className="generator-input"
                    value={energy}
                    onChange={(event) => setEnergy(event.target.value)}
                    onInvalid={(event) => {
                      const readiness = event.currentTarget.closest("details")
                      if (readiness) readiness.open = true
                    }}
                  />
                </Field>
                <Field className="gap-2">
                  <FieldLabel
                    htmlFor="workout-soreness"
                    className="section-label leading-3.5"
                  >
                    Soreness / movements to avoid
                  </FieldLabel>
                  <Textarea
                    id="workout-soreness"
                    maxLength={500}
                    className="generator-input"
                    value={soreness}
                    onChange={(event) => setSoreness(event.target.value)}
                  />
                </Field>
              </FieldGroup>
            </details>
            {regenerateFromId && (
              <Field className="gap-2">
                <FieldLabel
                  htmlFor="workout-tweak"
                  className="section-label leading-3.5"
                >
                  What should change?
                </FieldLabel>
                <Textarea
                  id="workout-tweak"
                  maxLength={1000}
                  aria-describedby="generator-tweak-description"
                  className="generator-input"
                  value={tweak}
                  onChange={(event) => setTweak(event.target.value)}
                />
                <FieldDescription
                  id="generator-tweak-description"
                  className="generator-muted text-xs"
                >
                  The original workout remains saved in your library.
                </FieldDescription>
              </Field>
            )}
          </FieldGroup>
          <div className="flex flex-col gap-2">
            <Button
              type="submit"
              disabled={busy || checking || !prompt.trim()}
              variant="mint"
              className="generator-action hover:bg-mint-bright min-h-14 w-full rounded-xl text-lg font-extrabold"
            >
              <Sparkles aria-hidden="true" />
              {busy ? "Generating workout…" : "Generate workout"}
              <ArrowRight aria-hidden="true" />
            </Button>
            <p className="generator-muted text-center text-xs">
              Valid workouts save automatically. Each generation uses one daily
              attempt.
            </p>
          </div>
        </form>
        {children}
      </main>
    </div>
  )
}
