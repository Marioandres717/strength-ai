import { useId, useState } from "react"
import type { FormEvent } from "react"
import { useNavigate } from "@tanstack/react-router"
import {
  ArrowRightIcon,
  DumbbellIcon,
  NotebookPenIcon,
  TriangleAlertIcon,
  XIcon,
  ZapIcon,
} from "lucide-react"
import type { GetFeedbackDataResult } from "../../functions/getFeedbackData"
import { saveWorkoutFeedback } from "../../lib/workoutPersistence"
import { Alert, AlertDescription, AlertTitle } from "../ui/alert"
import { Button } from "../ui/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "../ui/field"
import { Slider } from "../ui/slider"
import { Textarea } from "../ui/textarea"
import { WorkoutMetrics } from "./WorkoutMetrics"
import sessionContext from "./session-context.jpg"
import "./workoutCloseout.css"

const fatigueOptions = [
  { value: 1, label: "Fresh & Energized" },
  { value: 2, label: "Light Fatigue" },
  { value: 3, label: "Moderate Strain" },
  { value: 4, label: "Heavy Fatigue" },
  { value: 5, label: "Exhausted" },
]
const notesLimit = 2000

interface FeedbackPageProps extends Omit<
  GetFeedbackDataResult,
  "progressionChanges"
> {
  onSave?: typeof saveWorkoutFeedback
}

export function FeedbackPage({
  workoutLogId,
  returnTo = "/",
  pendingSync = false,
  onSave = saveWorkoutFeedback,
  sessionName,
  telemetry,
  units,
}: FeedbackPageProps) {
  const navigate = useNavigate()
  const id = useId()
  const [fatigue, setFatigue] = useState(3)
  const [notes, setNotes] = useState("")
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const fatigueLabel = fatigueOptions.find(
    (option) => option.value === fatigue
  )?.label

  function exitFeedback() {
    void navigate({ to: returnTo })
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSaving) return
    setIsSaving(true)
    setSaveError(null)

    try {
      await onSave({ workoutLogId, fatigueRating: fatigue, notes })
      exitFeedback()
    } catch (error) {
      console.error("Failed to save feedback:", error)
      setSaveError("Failed to save feedback. Retry to finish the workout.")
      setIsSaving(false)
    }
  }

  return (
    <main className="workout-closeout">
      <div className="mx-auto flex w-full max-w-[480px] flex-1 flex-col px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
        <header className="grid min-h-16 grid-cols-[44px_1fr_44px] items-center gap-2 pb-2">
          <Button
            type="button"
            variant="secondary"
            size="icon"
            onClick={exitFeedback}
            disabled={isSaving}
            aria-label="Dismiss feedback"
            className="bg-elevated hover:bg-overlay size-11 rounded-xl text-white"
          >
            <XIcon aria-hidden="true" />
          </Button>
          <div className="text-center">
            <p className="section-label text-mint">Workout Logged</p>
            <h1 className="text-[22px] leading-tight font-extrabold tracking-tight">
              Session Feedback
            </h1>
          </div>
        </header>

        <div className="bg-panel relative isolate flex min-h-28 items-end overflow-hidden rounded-xl px-4 py-3">
          <img
            src={sessionContext}
            alt=""
            className="pointer-events-none absolute inset-0 -z-20 size-full object-cover opacity-35 grayscale"
          />
          <div
            aria-hidden="true"
            className="from-panel via-panel/70 pointer-events-none absolute inset-0 -z-10 bg-linear-to-t to-transparent"
          />
          <div className="flex w-full items-end justify-between gap-3">
            <p className="min-w-0 text-lg leading-tight font-extrabold wrap-break-word">
              {sessionName}
            </p>
            <DumbbellIcon
              aria-hidden="true"
              className="bg-overlay text-mint size-8 shrink-0 rounded-full p-2"
            />
          </div>
        </div>

        <div className="mt-4">
          <WorkoutMetrics telemetry={telemetry} units={units} compact />
        </div>
        {pendingSync && (
          <p role="status" className="text-secondary-text mt-4 text-xs">
            Saved on this device; sync pending. Program results will be
            available after sync.
          </p>
        )}

        <form
          onSubmit={(event) => void handleSave(event)}
          className="mt-4 flex flex-1 flex-col gap-4"
        >
          <FieldGroup className="gap-4">
            <FieldSet
              disabled={isSaving}
              className="closeout-card min-w-0 gap-3 p-4"
            >
              <FieldLegend className="sr-only">Perceived fatigue</FieldLegend>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p
                  className="section-label flex items-center gap-1.5"
                  aria-hidden="true"
                >
                  <ZapIcon className="text-mint size-4" />
                  Perceived Fatigue
                </p>
                <p className="bg-selected text-mint flex flex-wrap items-center gap-x-1.5 rounded-full px-2.5 py-1 text-xs font-bold">
                  <span className="tabular-nums">{fatigue} / 5</span>
                  <span aria-hidden="true">·</span>
                  <span>{fatigueLabel}</span>
                </p>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {fatigueOptions.map(({ value, label }) => (
                  <label
                    key={value}
                    className="bg-overlay text-secondary-text has-checked:border-mint/60 has-checked:bg-selected has-checked:text-mint has-focus-visible:outline-mint relative grid h-12 cursor-pointer content-center justify-items-center gap-1 rounded-lg border border-transparent text-xs font-bold tabular-nums has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
                  >
                    <input
                      type="radio"
                      name={`${id}-fatigue`}
                      value={value}
                      checked={fatigue === value}
                      onChange={() => setFatigue(value)}
                      aria-label={`${value} · ${label}`}
                      className="peer sr-only"
                    />
                    <span aria-hidden="true">{value}</span>
                    <span
                      aria-hidden="true"
                      className="size-1.5 rounded-full bg-current peer-checked:size-2"
                    />
                  </label>
                ))}
              </div>
              <div>
                <Slider
                  min={1}
                  max={5}
                  step={1}
                  value={[fatigue]}
                  onValueChange={([value]) => setFatigue(value ?? 3)}
                  disabled={isSaving}
                  aria-label="Perceived fatigue from 1 to 5"
                  className="**:data-[slot=slider-range]:bg-mint **:data-[slot=slider-thumb]:border-mint **:data-[slot=slider-thumb]:bg-mint **:data-[slot=slider-thumb]:focus-visible:ring-mint/45 **:data-[slot=slider-track]:bg-overlay h-7 **:data-[slot=slider-thumb]:size-[18px]"
                />
                <div className="text-secondary-text flex justify-between gap-2 text-xs">
                  <span>Fresh &amp; Ready</span>
                  <span>Max Exhaustion</span>
                </div>
              </div>
            </FieldSet>

            <Field className="closeout-card gap-2 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-col gap-1">
                  <FieldLabel
                    htmlFor={`${id}-notes`}
                    className="section-label text-[11px] font-extrabold"
                  >
                    Training Notes
                  </FieldLabel>
                  <FieldDescription
                    id={`${id}-notes-description`}
                    className="text-secondary-text text-xs"
                  >
                    Optional. Note anything worth carrying into your next
                    workout.
                  </FieldDescription>
                </div>
                <NotebookPenIcon
                  aria-hidden="true"
                  className="text-secondary-text size-5 shrink-0"
                />
              </div>
              <Textarea
                id={`${id}-notes`}
                aria-describedby={`${id}-notes-description ${id}-notes-count`}
                value={notes}
                onChange={(event) =>
                  setNotes(event.target.value.slice(0, notesLimit))
                }
                placeholder="How did the session feel?"
                rows={3}
                maxLength={notesLimit}
                disabled={isSaving}
                className="border-edge-panel bg-elevated placeholder:text-secondary-text dark:bg-elevated field-sizing-fixed rounded-lg p-3 text-base"
              />
              <p
                id={`${id}-notes-count`}
                className="text-secondary-text text-xs tabular-nums"
              >
                {notes.length.toLocaleString()} / {notesLimit.toLocaleString()}{" "}
                characters
              </p>
            </Field>
          </FieldGroup>

          <footer className="mt-auto flex flex-col gap-2 pt-1">
            {saveError && (
              <Alert
                variant="destructive"
                role="alert"
                className="bg-panel text-red-300 [&_[data-slot=alert-description]]:text-red-200"
              >
                <TriangleAlertIcon aria-hidden="true" />
                <AlertTitle>Save failed</AlertTitle>
                <AlertDescription>{saveError}</AlertDescription>
              </Alert>
            )}
            <Button
              type="submit"
              disabled={isSaving}
              variant="mint"
              className="h-14 rounded-xl text-base font-extrabold"
            >
              {isSaving ? "Saving..." : "Save & Finish"}
              {!isSaving && <ArrowRightIcon aria-hidden="true" />}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={exitFeedback}
              disabled={isSaving}
              className="text-secondary-text hover:bg-elevated h-11 rounded-xl hover:text-white"
            >
              Discard Feedback
            </Button>
          </footer>
        </form>
      </div>
    </main>
  )
}
