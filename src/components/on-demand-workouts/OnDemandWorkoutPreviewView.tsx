import { useState } from "react"
import type { ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  BatteryMedium,
  Bolt,
  Clock3,
  CloudDownload,
  Dumbbell,
  ListChecks,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  Timer,
} from "lucide-react"
import { Button } from "../ui/button"
import { Alert, AlertTitle, AlertDescription } from "../ui/alert"
import type { OnDemandWorkoutPreview } from "../../types/on-demand-workout"
import type { ExerciseInfo, SessionExercise } from "../../types/session"
import { prescriptionId } from "../../types/session"
import { formatWeight } from "../../lib/weightUnits"
import "./onDemandWorkoutPreview.css"

const focusLabels = {
  strength: "Strength",
  hypertrophy: "Hypertrophy",
  mixed: "Strength & Hypertrophy",
}

interface PreviewViewProps {
  preview: OnDemandWorkoutPreview
  online: boolean
  resume?: string
  busy?: boolean
  error?: string
  offlineAvailability: ReactNode
  onEdit: (id: string, replacement?: string) => void
  onStart: () => void
  onDelete: () => void
}

export function OnDemandWorkoutPreviewView({
  preview,
  online,
  resume,
  busy = false,
  error,
  offlineAvailability,
  onEdit,
  onStart,
  onDelete,
}: PreviewViewProps) {
  const [deleting, setDeleting] = useState(false)
  const { constraints, exercises } = preview
  const count = exercises.length

  return (
    <div className="workout-preview">
      <header className="workout-preview-header">
        <div className="workout-preview-width flex items-center gap-3">
          <Button
            asChild
            variant="secondary"
            className="preview-secondary size-11"
          >
            <Link to="/on-demand-workouts" aria-label="Workout Library">
              <ArrowLeft aria-hidden="true" />
            </Link>
          </Button>
          <div>
            <p className="preview-label">Strength AI</p>
            <p className="text-[22px] leading-tight font-bold tracking-tight">
              Workout Preview
            </p>
          </div>
        </div>
      </header>

      <main className="workout-preview-width flex flex-1 flex-col gap-4 pb-5">
        <div className="preview-availability flex items-center gap-2 rounded-lg px-3 py-2">
          <CloudDownload aria-hidden="true" className="size-4 shrink-0" />
          {offlineAvailability}
        </div>

        <div className="flex flex-col gap-2">
          <h1 className="preview-title">{preview.title}</h1>
          <ul className="flex flex-wrap gap-1.5" aria-label="Workout overview">
            <li className="preview-chip">
              <Timer aria-hidden="true" />
              {Math.ceil(preview.estimatedDurationSeconds / 60)} min estimate
            </li>
            <li className="preview-chip">
              <Bolt aria-hidden="true" />
              {focusLabels[preview.focus]}
            </li>
            <li className="preview-chip">
              <Dumbbell aria-hidden="true" />
              {count} {count === 1 ? "movement" : "movements"}
            </li>
          </ul>
        </div>

        <section className="preview-rationale flex items-start gap-3 rounded-xl p-4">
          <span className="preview-rationale-icon flex size-9 shrink-0 items-center justify-center rounded-lg">
            <Sparkles aria-hidden="true" className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="preview-label preview-accent">
              AI Rationale &amp; Programming
            </h2>
            <p className="text-sm leading-5">{preview.reasoning}</p>
            {preview.editKind === "preview_edit" && (
              <p className="preview-muted text-xs">
                You edited the exercise selection. The rationale above describes
                the original generation.
              </p>
            )}
          </div>
        </section>

        <dl className="grid grid-cols-2 gap-1.5">
          <PreviewParameter label="Time budget" icon={Clock3}>
            {constraints.timeMinutes} minutes
          </PreviewParameter>
          <PreviewParameter label="Equipment" icon={Dumbbell}>
            {constraints.equipment.join(", ") || "Bodyweight"}
          </PreviewParameter>
          <PreviewParameter label="Energy" icon={BatteryMedium}>
            {constraints.energy === null
              ? "Not specified"
              : `${constraints.energy} / 5`}
          </PreviewParameter>
          <PreviewParameter label="Soreness" icon={Target}>
            {constraints.soreness ?? "Not specified"}
          </PreviewParameter>
        </dl>

        <div className="preview-panel preview-muted flex items-center gap-2.5 rounded-xl p-3 text-xs leading-4">
          <ShieldCheck aria-hidden="true" className="size-5 shrink-0" />
          <p>
            Loads refresh from your latest available exact-exercise history.
            Conservative suggestions never automatically increase. Review before
            starting.
          </p>
        </div>

        {!online && (
          <p className="preview-panel preview-muted rounded-xl p-3 text-sm">
            Cached workout. Editing and generation require a connection. Loads
            use the latest history saved on this device.
          </p>
        )}

        <section aria-labelledby="preview-movements">
          <h2
            id="preview-movements"
            className="mb-2 text-[22px] font-bold tracking-tight"
          >
            Planned Movements
          </h2>
          <ol className="flex flex-col gap-2">
            {exercises.map((entry, index) => {
              const id = prescriptionId(entry.prescription.ref)
              return (
                <li key={id}>
                  <PreviewMovement
                    entry={entry}
                    number={index + 1}
                    units={preview.units}
                    alternatives={preview.alternatives[id] ?? []}
                    canEdit={online && !busy}
                    canRemove={count > 1}
                    onSwap={(replacement) => onEdit(id, replacement)}
                    onRemove={() => onEdit(id)}
                  />
                </li>
              )
            })}
          </ol>
        </section>

        {deleting ? (
          <div className="preview-panel flex flex-col items-start gap-3 rounded-xl p-4">
            <p className="text-sm">
              Remove this workout from the library? Existing workout logs are
              kept.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="destructive"
                className="min-h-11"
                disabled={busy}
                onClick={onDelete}
              >
                Delete workout
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="preview-secondary min-h-11"
                disabled={busy}
                onClick={() => setDeleting(false)}
              >
                Keep workout
              </Button>
            </div>
          </div>
        ) : (
          <Button
            type="button"
            variant="ghost"
            className="preview-quiet min-h-11 self-start"
            disabled={busy}
            onClick={() => setDeleting(true)}
          >
            Delete from library
          </Button>
        )}
      </main>

      <footer className="workout-preview-tray">
        <div className="workout-preview-width flex flex-col gap-2">
          {error && (
            <Alert variant="destructive" className="preview-error">
              <AlertTitle>Action needs attention</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {resume && (
            <Button asChild className="preview-primary min-h-14">
              <Link to="/workout/$id" params={{ id: resume }} disabled={busy}>
                Resume workout{" "}
                <ArrowRight aria-hidden="true" data-icon="inline-end" />
              </Link>
            </Button>
          )}
          <Button
            type="button"
            variant={resume ? "secondary" : "default"}
            className={
              resume ? "preview-secondary min-h-11" : "preview-primary min-h-14"
            }
            disabled={busy}
            onClick={onStart}
          >
            {resume ? "Run again" : "Start workout"}
            {!resume && (
              <ArrowRight aria-hidden="true" data-icon="inline-end" />
            )}
          </Button>
          <Button
            asChild
            variant="secondary"
            className="preview-secondary min-h-11"
          >
            <Link
              to="/on-demand-workouts/new"
              search={{ from: preview.id }}
              disabled={!online || busy}
              aria-describedby="preview-regeneration-note"
            >
              <SlidersHorizontal aria-hidden="true" data-icon="inline-start" />
              Regenerate with a tweak
            </Link>
          </Button>
          <p
            id="preview-regeneration-note"
            className="preview-muted text-center text-xs"
          >
            Regeneration creates another saved workout and uses one daily
            attempt.
          </p>
        </div>
      </footer>
    </div>
  )
}

function PreviewParameter({
  label,
  icon: Icon,
  children,
}: {
  label: string
  icon: typeof Clock3
  children: ReactNode
}) {
  return (
    <div className="preview-inset flex min-w-0 flex-col gap-1 rounded-xl p-2.5">
      <dt className="preview-label flex items-center justify-between gap-1">
        {label}
        <Icon aria-hidden="true" className="size-4 shrink-0" />
      </dt>
      <dd className="text-sm font-bold wrap-anywhere">{children}</dd>
    </div>
  )
}

function PreviewMovement({
  entry: { exercise, prescription },
  number,
  units,
  alternatives,
  canEdit,
  canRemove,
  onSwap,
  onRemove,
}: {
  entry: SessionExercise
  number: number
  units: OnDemandWorkoutPreview["units"]
  alternatives: ExerciseInfo[]
  canEdit: boolean
  canRemove: boolean
  onSwap: (replacement: string) => void
  onRemove: () => void
}) {
  const weight = formatWeight(prescription.loadKg, units)
  let loadSource = "Conservative starting estimate. Adjust as needed."
  if (prescription.loadBasis === "history") {
    loadSource = prescription.loadHistoryAt
      ? `History: ${new Date(prescription.loadHistoryAt).toLocaleDateString()}`
      : "Based on your workout history"
  } else if (prescription.loadBasis === "bodyweight") {
    loadSource = "Bodyweight / no additional load"
  }

  const metrics = [
    { label: "Sets", value: prescription.sets },
    { label: "Reps", value: prescription.repRange },
    { label: "Load", value: weight },
    { label: "Rest", value: `${prescription.restSeconds}s` },
  ]

  return (
    <div className="preview-panel flex flex-col gap-2.5 rounded-xl p-4">
      <div>
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <span className="preview-movement-number preview-label">
            Movement {String(number).padStart(2, "0")}
          </span>
          <span className="preview-label">
            {exercise.primaryMuscles.join(", ")}
          </span>
        </div>
        <h3 className="text-xl leading-tight font-bold wrap-anywhere">
          {exercise.name}
        </h3>
      </div>
      <dl className="preview-inset grid grid-cols-4 gap-1 rounded-lg px-1 py-2 text-center">
        {metrics.map(({ label, value }) => (
          <div key={label} className="min-w-0">
            <dt className="preview-label">{label}</dt>
            <dd
              className={
                label === "Load"
                  ? "preview-accent preview-metric"
                  : "preview-metric"
              }
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="preview-muted text-xs leading-4">
        {prescription.rirTarget} RIR · {loadSource}
      </p>
      {prescription.coachNote && (
        <p className="preview-cue flex items-start gap-2 rounded-lg p-2 text-xs leading-4">
          <ListChecks
            aria-hidden="true"
            className="preview-accent size-4 shrink-0"
          />
          {prescription.coachNote}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {alternatives.length > 0 && (
          <label className="preview-swap flex min-w-0 flex-wrap items-center gap-2 text-sm">
            <span className="flex items-center gap-1">
              <ArrowRightLeft aria-hidden="true" className="size-4" /> Swap
            </span>
            <select
              aria-label={`Replace ${exercise.name}`}
              disabled={!canEdit}
              value=""
              onChange={(event) => {
                if (event.target.value) onSwap(event.target.value)
              }}
              className="preview-select min-h-11 max-w-full rounded-lg px-2"
            >
              <option value="">Choose replacement</option>
              {alternatives.map((alternative) => (
                <option key={alternative.id} value={alternative.id}>
                  {alternative.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <Button
          type="button"
          variant="ghost"
          className="preview-quiet min-h-11"
          aria-label={`Remove ${exercise.name}`}
          disabled={!canEdit || !canRemove}
          onClick={onRemove}
        >
          Remove
        </Button>
      </div>
    </div>
  )
}
