import { isBand } from "../../../lib/onDemandEquipment"
import { useState } from "react"
import type { ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import {
  ArrowRight,
  ArrowRightLeft,
  BatteryMedium,
  Bolt,
  Clock3,
  CloudDownload,
  Dumbbell,
  Layers,
  ListChecks,
  MoreHorizontal,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  Timer,
} from "lucide-react"
import { Button } from "../ui/button"
import { Alert, AlertTitle, AlertDescription } from "../ui/alert"
import type { OnDemandWorkoutPreview } from "../../types/on-demand-workout"
import type { SessionExercise } from "../../types/session"
import type { WorkoutBlock } from "../../types/workout-blocks"
import { prescriptionId } from "../../types/session"
import { formatWeight } from "../../lib/weightUnits"
import { WorkoutEditorHeader } from "./WorkoutEditorHeader"
import { effortLabel } from "./workoutEffortOptions"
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
  const { constraints, exercises, snapshot } = preview
  const structuredSnapshot = snapshot.version === 2 ? snapshot : undefined
  const blocks = preview.blocks ?? structuredSnapshot?.blocks
  const effort = constraints.effort ?? structuredSnapshot?.effort
  const count = exercises.length
  const workingSets = exercises.reduce(
    (total, { prescription }) => total + prescription.sets,
    0
  )
  const blockCount = blocks?.length ?? 1
  const adjusted =
    effort !== undefined &&
    constraints.energy !== null &&
    constraints.energy <= 2
  const actionState = { canEdit: online && !busy, canRemove: count > 1, onEdit }

  return (
    <div className="workout-preview">
      <WorkoutEditorHeader screen="preview" title="Workout Preview" />

      <main className="workout-preview-width flex flex-1 flex-col gap-4 pb-5">
        <div className="preview-availability flex items-center gap-2 rounded-lg px-3 py-2">
          <CloudDownload aria-hidden="true" className="size-4 shrink-0" />
          {offlineAvailability}
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {effort && (
              <span
                className="preview-effort section-label"
                data-effort={effort}
              >
                {effortLabel(effort)}
              </span>
            )}
            <p className="preview-muted flex items-center gap-1 text-xs font-semibold">
              <Bolt aria-hidden="true" className="preview-accent size-3.5" />
              {focusLabels[preview.focus]}
            </p>
            {adjusted && (
              <span className="preview-muted text-xs">
                Energy {constraints.energy}/5
              </span>
            )}
          </div>
          <h1 className="preview-title">{preview.title}</h1>
          <ul className="flex flex-wrap gap-1.5" aria-label="Workout overview">
            <li className="preview-chip">
              <Timer aria-hidden="true" />
              {Math.ceil(preview.estimatedDurationSeconds / 60)} min estimate
            </li>
            <li className="preview-chip">
              <Dumbbell aria-hidden="true" />
              {count} {count === 1 ? "exercise" : "exercises"}
            </li>
            <li className="preview-chip">
              <Layers aria-hidden="true" />
              {workingSets} {workingSets === 1 ? "set" : "sets"}
            </li>
          </ul>
        </div>

        <section
          className="preview-rationale flex items-start gap-3 rounded-xl p-4"
          data-adjusted={adjusted}
        >
          <span className="preview-rationale-icon flex size-9 shrink-0 items-center justify-center rounded-lg">
            <Sparkles aria-hidden="true" className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="section-label preview-accent leading-3.5">
                {adjusted ? "Coach note" : "AI rationale & programming"}
              </h2>
              {adjusted && (
                <span className="preview-adjusted section-label">Adjusted</span>
              )}
            </div>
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
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2">
            <h2
              id="preview-movements"
              className="text-[22px] font-bold tracking-tight"
            >
              Planned Movements
            </h2>
            <p className="preview-muted text-xs font-semibold">
              {blockCount} {blockCount === 1 ? "block" : "blocks"}
              {!blocks?.length && " · Straight sets"}
            </p>
          </div>
          {blocks?.length ? (
            <StructuredMovements
              preview={preview}
              blocks={blocks}
              {...actionState}
            />
          ) : (
            <ol className="flex flex-col gap-2">
              {exercises.map((entry, index) => (
                <li key={prescriptionId(entry.prescription.ref)}>
                  <LegacyPreviewMovement
                    entry={entry}
                    number={index + 1}
                    preview={preview}
                    {...actionState}
                  />
                </li>
              ))}
            </ol>
          )}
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
            <Button
              asChild
              variant="mint"
              className="hover:bg-mint-bright min-h-14 rounded-2xl text-base font-extrabold"
            >
              <Link to="/workout/$id" params={{ id: resume }} disabled={busy}>
                Resume workout{" "}
                <ArrowRight aria-hidden="true" data-icon="inline-end" />
              </Link>
            </Button>
          )}
          <Button
            type="button"
            variant={resume ? "secondary" : "mint"}
            className={
              resume
                ? "preview-secondary min-h-11"
                : "hover:bg-mint-bright min-h-14 rounded-2xl text-base font-extrabold"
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
      <dt className="section-label flex items-center justify-between gap-1 leading-3.5">
        {label}
        <Icon aria-hidden="true" className="size-4 shrink-0" />
      </dt>
      <dd className="text-sm font-bold wrap-anywhere">{children}</dd>
    </div>
  )
}

type PreviewActions = Pick<PreviewViewProps, "onEdit"> & {
  canEdit: boolean
  canRemove: boolean
}

type MovementProps = PreviewActions & {
  entry: SessionExercise
  preview: OnDemandWorkoutPreview
}

function StructuredMovements({
  preview,
  blocks,
  ...actions
}: PreviewActions & {
  preview: OnDemandWorkoutPreview
  blocks: WorkoutBlock[]
}) {
  const byId = new Map(
    preview.exercises.map((entry) => [entry.exercise.id, entry])
  )
  return (
    <ol className="flex flex-col gap-3">
      {[...blocks]
        .sort((a, b) => a.orderIndex - b.orderIndex)
        .map((block, index) => {
          const letter = String.fromCharCode(65 + index)
          const paired = block.format !== "straight"
          const format = block.format === "superset" ? "Superset" : "Circuit"
          return (
            <li
              className="preview-panel preview-block overflow-hidden rounded-xl"
              key={block.id}
              data-purpose={block.purpose}
            >
              <div className="flex flex-col gap-1 px-3 py-2.5">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="preview-movement-number section-label leading-3.5">
                    Block {letter}
                  </span>
                  <h3 className="min-w-0 text-sm font-extrabold wrap-anywhere">
                    {block.title}
                  </h3>
                  {block.purpose === "finisher" && (
                    <span className="preview-finisher section-label">
                      Finisher
                    </span>
                  )}
                </div>
                <p className="preview-muted text-xs">
                  {paired
                    ? `${format} · ${block.rounds} rounds · ${block.recoverySeconds}s round recovery`
                    : "Straight sets"}
                  {paired &&
                    block.transitionSeconds > 0 &&
                    ` · ${block.transitionSeconds}s transition`}
                </p>
              </div>
              <ol>
                {block.exerciseIds.map((id, station) => {
                  const entry = byId.get(id)
                  if (!entry) return null
                  return (
                    <li key={id} className="preview-block-row">
                      <StructuredMovement
                        entry={entry}
                        preview={preview}
                        station={
                          paired
                            ? `${letter}${station + 1}`
                            : String(station + 1)
                        }
                        rounds={paired ? block.rounds : undefined}
                        {...actions}
                      />
                    </li>
                  )
                })}
              </ol>
            </li>
          )
        })}
    </ol>
  )
}

function targetText({ exercise, prescription }: SessionExercise): string {
  const { target, repRange } = prescription
  if (target?.kind === "duration")
    return `${range(target.minSeconds, target.maxSeconds)}s hold`
  const reps =
    target?.kind === "reps" ? range(target.min, target.max) : repRange
  return `${reps} reps${exercise.unilateral ? " per side" : ""}`
}

function range(min: number, max: number): string {
  return min === max ? String(min) : `${min}–${max}`
}

function StructuredMovement({
  station,
  rounds,
  ...props
}: MovementProps & { station: string; rounds?: number }) {
  const { entry, preview } = props
  const { exercise, prescription } = entry
  const timed = prescription.target?.kind === "duration"
  return (
    <div className="relative">
      <div className="flex min-h-14 items-center gap-2 py-2 pr-12 pl-3">
        <span className="preview-movement-number section-label shrink-0 tabular-nums">
          {station}
        </span>
        <div className="min-w-0 flex-1">
          <h4 className="text-sm leading-snug font-bold wrap-anywhere">
            {exercise.name}
          </h4>
          <p className="preview-muted text-xs leading-4 tabular-nums">
            {rounds === undefined
              ? `${prescription.sets} sets`
              : `${rounds} rounds`}
            {" · "}
            {targetText(entry)}
            {rounds === undefined && ` · ${prescription.restSeconds}s rest`}
            {!timed && ` · ${prescription.rirTarget} RIR`}
          </p>
        </div>
        <span className="preview-accent shrink-0 text-right text-xs font-bold tabular-nums">
          {!timed &&
            (isBand(exercise.equipment)
              ? "Band"
              : prescription.loadBasis === "bodyweight"
                ? "Bodyweight"
                : formatWeight(prescription.loadKg, preview.units))}
        </span>
      </div>
      <details>
        <summary
          className="preview-movement-options absolute top-0 right-0 grid size-12 cursor-pointer place-items-center rounded-lg"
          aria-label={`Options for ${exercise.name}`}
        >
          <MoreHorizontal aria-hidden="true" className="size-5" />
        </summary>
        <div className="flex flex-col gap-2 px-3 pb-2">
          <CoachCue note={prescription.coachNote} />
          <MovementActions {...props} />
        </div>
      </details>
    </div>
  )
}

function LegacyPreviewMovement({
  entry,
  number,
  ...actions
}: MovementProps & { number: number }) {
  const { exercise, prescription } = entry
  const timed = prescription.target?.kind === "duration"
  const weight = isBand(exercise.equipment)
    ? "Band"
    : formatWeight(prescription.loadKg, actions.preview.units)
  let loadSource = "Conservative starting estimate. Adjust as needed."
  if (isBand(exercise.equipment))
    loadSource = "Choose tension to match the target RIR."
  else if (prescription.loadBasis === "history") {
    loadSource = prescription.loadHistoryAt
      ? `History: ${new Date(prescription.loadHistoryAt).toLocaleDateString()}`
      : "Based on your workout history"
  } else if (prescription.loadBasis === "bodyweight") {
    loadSource = "Bodyweight / no additional load"
  }

  const metrics = [
    { label: "Sets", value: prescription.sets },
    {
      label: timed ? "Hold" : "Reps",
      value:
        timed || exercise.unilateral
          ? targetText(entry)
          : prescription.repRange,
    },
    ...(!timed ? [{ label: "Load", value: weight }] : []),
    { label: "Rest", value: `${prescription.restSeconds}s` },
  ]

  return (
    <div className="preview-panel flex flex-col gap-2.5 rounded-xl p-4">
      <div>
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <span className="preview-movement-number section-label leading-3.5">
            Movement {String(number).padStart(2, "0")}
          </span>
          <span className="section-label leading-3.5">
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
            <dt className="section-label leading-3.5">{label}</dt>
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
      {!timed && (
        <p className="preview-muted text-xs leading-4">
          {prescription.rirTarget} RIR · {loadSource}
        </p>
      )}
      <CoachCue note={prescription.coachNote} />
      <MovementActions entry={entry} {...actions} />
    </div>
  )
}

function CoachCue({ note }: { note: string | null | undefined }) {
  if (!note) return null
  return (
    <p className="preview-cue flex items-start gap-2 rounded-lg p-2 text-xs leading-4">
      <ListChecks
        aria-hidden="true"
        className="preview-accent size-4 shrink-0"
      />
      {note}
    </p>
  )
}

function MovementActions({
  entry: { exercise, prescription },
  preview,
  canEdit,
  canRemove,
  onEdit,
}: MovementProps) {
  const id = prescriptionId(prescription.ref)
  const measurement =
    prescription.target?.kind ?? exercise.measurement ?? "reps"
  const alternatives = (preview.alternatives[id] ?? []).filter(
    (alternative) => (alternative.measurement ?? "reps") === measurement
  )
  return (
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
              if (event.target.value) onEdit(id, event.target.value)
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
        onClick={() => onEdit(id)}
      >
        Remove
      </Button>
    </div>
  )
}
