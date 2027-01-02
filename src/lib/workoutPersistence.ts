import { isBand } from "../../lib/onDemandEquipment"
import { saveFeedbackFn } from "../functions/saveFeedback"
import type {
  SessionRun,
  PrescriptionRef,
  WorkoutSwapInput,
  SessionExercise,
} from "../types/session"
import { setKey } from "../types/session"
import type {
  OnDemandWorkoutPreview,
  OnDemandWorkoutLibraryPage,
  StartWorkoutInput,
  GenerateOnDemandWorkoutInput,
  GenerationResult,
} from "../types/on-demand-workout"
import {
  idbRequest,
  repositoryAll,
  repositoryGet,
  repositoryPut,
  repositoryTransaction,
} from "./offline/workoutRepository"
import { getWorkoutRunFn } from "../functions/getWorkoutRun"
import { getOnDemandWorkoutFn } from "../functions/getOnDemandWorkout"
import { listOnDemandWorkoutsFn } from "../functions/listOnDemandWorkouts"
import { getFeedbackDataFn } from "../functions/getFeedbackData"
import type { GetFeedbackDataResult } from "../functions/getFeedbackData"
import { suggestLoad } from "../../lib/loadSuggestions"
import { prescriptionId } from "../types/session"
import { summarizeOnDemandWorkout, summarizeWorkout } from "./workoutTelemetry"
import { getRunSequence, sessionStepKey } from "../../lib/workoutSequence"
import { MAX_HOLD_DURATION_SECONDS } from "../types/workout-blocks"
import { applyWorkoutSwap, getWorkoutSwapOptions } from "../../lib/workoutSwaps"
import type { SavedHoldTimer } from "./holdTimer"

export interface SetCommit {
  prescriptionRef: PrescriptionRef
  expectedExerciseId?: string
  setNumber: number
  weightKg: number
  reps: number
  rirActual: number
  durationSeconds?: number | null
  loggedAt: Date
}
type LocalHoldTimer = SavedHoldTimer & { editVersion?: number }

export interface LocalRun {
  run: Omit<SessionRun, "startedAt" | "persistedSets"> & { startedAt: string }
  completedAt: string | null
  acknowledged: boolean
  completionAcknowledged: boolean
  restDeadline: number | null
  restSeconds: number
  swapEditVersion?: number
  pendingSwaps?: number
  holdTimer?: LocalHoldTimer | null
  returnTo: "/" | "/on-demand-workouts"
}
export interface LocalSet extends Omit<SetCommit, "loggedAt"> {
  workoutLogId: string
  loggedAt: string
  setLogId: string
  acknowledged: boolean
}
export type OutboxCommand =
  | { kind: "start"; data: StartWorkoutInput }
  | { kind: "swap"; data: WorkoutSwapInput }
  | { kind: "set"; data: Omit<LocalSet, "setLogId" | "acknowledged"> }
  | { kind: "complete"; data: { workoutLogId: string; completedAt: string } }
  | {
      kind: "feedback"
      data: {
        workoutLogId: string
        fatigueRating: number
        notes: string | null
      }
    }
  | { kind: "delete"; data: { onDemandWorkoutId: string } }
export interface OutboxEntry {
  key: string
  command: OutboxCommand
  createdAt: number
  sequenceIndex?: number
  attempts: number
  retryAt: number
  conflict: string | null
}
export interface CachedDefinition {
  preview: OnDemandWorkoutPreview
  tombstone: boolean
  cachedAt: number
}

function queueCommand(
  tx: IDBTransaction,
  key: string,
  command: OutboxCommand,
  sequenceIndex?: number
) {
  tx.objectStore("outbox").put(
    {
      key,
      command,
      createdAt: Date.now(),
      sequenceIndex,
      attempts: 0,
      retryAt: 0,
      conflict: null,
    } satisfies OutboxEntry,
    key
  )
}
function notifySync() {
  window.dispatchEvent(new Event("strength-workout-change"))
}

export async function cacheDefinition(preview: OnDemandWorkoutPreview) {
  await repositoryTransaction(["definitions", "revisions"], async (tx) => {
    const existing = (await idbRequest(
      tx.objectStore("definitions").get(preview.id)
    )) as CachedDefinition | undefined
    if (existing?.tombstone) return
    tx.objectStore("definitions").put(
      {
        preview,
        tombstone: false,
        cachedAt: Date.now(),
      } satisfies CachedDefinition,
      preview.id
    )
    tx.objectStore("revisions").put(preview, preview.revisionId)
  })
}
export async function loadDefinition(id: string) {
  if ((await repositoryGet<CachedDefinition>("definitions", id))?.tombstone)
    throw new Error("This workout has been deleted.")
  let preview: OnDemandWorkoutPreview | null
  try {
    preview = await getOnDemandWorkoutFn({
      data: { onDemandWorkoutId: id },
    })
  } catch (error) {
    const cached = await repositoryGet<CachedDefinition>("definitions", id)
    if (cached && !cached.tombstone) return refreshLocalLoads(cached.preview)
    throw error
  }
  if (!preview) {
    await repositoryTransaction(["definitions"], async (tx) => {
      const store = tx.objectStore("definitions")
      const cached = (await idbRequest(store.get(id))) as
        | CachedDefinition
        | undefined
      if (cached) store.put({ ...cached, tombstone: true }, id)
    })
    throw new Error("This workout has been deleted or is unavailable.")
  }
  await cacheDefinition(preview)
  return refreshLocalLoads(preview)
}
async function refreshLocalLoads(
  preview: OnDemandWorkoutPreview
): Promise<OnDemandWorkoutPreview> {
  const runs = await repositoryAll<LocalRun>("runs"),
    sets = await repositoryAll<LocalSet>("sets")
  const exercises = preview.exercises.map((entry) => {
    if (
      entry.prescription.target?.kind === "duration" ||
      isBand(entry.exercise.equipment)
    )
      return entry
    const exId = entry.exercise.id
    const local = runs
      .filter(
        (r) =>
          r.completedAt && r.run.exercises.some((e) => e.exercise.id === exId)
      )
      .sort(
        (a, b) => Date.parse(b.completedAt!) - Date.parse(a.completedAt!)
      )[0]
    if (
      !local ||
      (entry.prescription.loadHistoryAt &&
        Date.parse(entry.prescription.loadHistoryAt) >=
          Date.parse(local.completedAt!))
    )
      return entry
    const refs = new Set(
      local.run.exercises
        .filter((e) => e.exercise.id === exId)
        .map((e) => prescriptionId(e.prescription.ref))
    )
    const historySets = sets.filter(
      (s) =>
        s.workoutLogId === local.run.workoutLogId &&
        s.durationSeconds == null &&
        refs.has(prescriptionId(s.prescriptionRef))
    )
    const load = suggestLoad({
      baselineKg: entry.prescription.loadKg,
      units: preview.units,
      repRange: entry.prescription.repRange,
      rirTarget: entry.prescription.rirTarget,
      history: {
        workoutLogId: local.run.workoutLogId,
        completedAt: local.completedAt!,
        sets: historySets,
      },
    })
    return { ...entry, prescription: { ...entry.prescription, ...load } }
  })
  return {
    ...preview,
    exercises,
    snapshot: {
      ...preview.snapshot,
      exercises: preview.snapshot.exercises.map((e) => {
        const p = exercises.find(
          (x) =>
            prescriptionId(x.prescription.ref) === e.onDemandWorkoutExerciseId
        )!.prescription
        return {
          ...e,
          loadKg: p.loadKg,
          loadBasis: p.loadBasis!,
          loadHistoryAt: p.loadHistoryAt ?? null,
        }
      }),
    },
  }
}

export async function loadLibrary(cursor?: {
  createdAt: string
  id: string
}): Promise<OnDemandWorkoutLibraryPage> {
  try {
    const page = await listOnDemandWorkoutsFn({ data: { cursor } })
    const previous = await repositoryGet<OnDemandWorkoutLibraryPage>(
      "context",
      "library"
    )
    await repositoryPut("context", "library", {
      ...page,
      items: [
        ...(previous?.items ?? []).filter(
          (item) =>
            !page.items.some((next) => next.id === item.id) &&
            !page.tombstoneIds.includes(item.id)
        ),
        ...page.items,
      ],
    })
    for (const id of page.tombstoneIds)
      await repositoryTransaction(["definitions"], async (tx) => {
        const store = tx.objectStore("definitions"),
          row = (await idbRequest(store.get(id))) as
            | CachedDefinition
            | undefined
        if (row) store.put({ ...row, tombstone: true }, id)
      })
    // Full definitions, not list titles, make a workout runnable offline.
    await Promise.allSettled(
      page.items.map(async (item) => {
        const preview = await getOnDemandWorkoutFn({
          data: { onDemandWorkoutId: item.id },
        })
        if (preview) await cacheDefinition(preview)
      })
    )
    return mergeLocalCounts(page)
  } catch (error) {
    const cached = await repositoryAll<CachedDefinition>("definitions")
    if (!cached.length) throw error
    const page = {
      items: cached
        .filter((d) => !d.tombstone)
        .map(({ preview: p }) => ({
          id: p.id,
          revisionId: p.revisionId,
          title: p.title,
          promptExcerpt: p.prompt.slice(0, 120),
          focus: p.focus,
          effort: p.constraints.effort,
          blocks:
            p.blocks ??
            (p.snapshot.version === 2 ? p.snapshot.blocks : undefined),
          estimatedDurationSeconds: p.estimatedDurationSeconds,
          createdAt: p.createdAt,
          timesCompleted: 0,
          completedRunIds: [] as string[],
        }))
        .sort(
          (a, b) =>
            b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)
        ),
      tombstoneIds: cached.filter((d) => d.tombstone).map((d) => d.preview.id),
      nextCursor: null,
    }
    const previous = await repositoryGet<OnDemandWorkoutLibraryPage>(
      "context",
      "library"
    )
    for (const item of page.items) {
      const prior = previous?.items.find((i) => i.id === item.id)
      item.timesCompleted = prior?.timesCompleted ?? 0
      item.completedRunIds = prior?.completedRunIds ?? []
    }
    return mergeLocalCounts(page)
  }
}
async function mergeLocalCounts(page: OnDemandWorkoutLibraryPage) {
  const runs = await repositoryAll<LocalRun>("runs")
  const tombstones = new Set(
    (await repositoryAll<CachedDefinition>("definitions"))
      .filter((d) => d.tombstone)
      .map((d) => d.preview.id)
  )
  return {
    ...page,
    items: page.items
      .filter((item) => !tombstones.has(item.id))
      .map((item) => ({
        ...item,
        timesCompleted: new Set([
          ...(item.completedRunIds ?? []),
          ...runs
            .filter(
              (r) =>
                r.completedAt &&
                r.run.source.kind === "on_demand_workout" &&
                r.run.source.onDemandWorkoutId === item.id
            )
            .map((r) => r.run.workoutLogId),
        ]).size,
      })),
  }
}
export async function cacheRun(
  run: SessionRun,
  refresh?: { swapEditVersion: number }
) {
  const {
    persistedSets: _persisted,
    startedAt,
    completedAt,
    ...staticRun
  } = run
  await repositoryTransaction(["runs", "sets"], async (tx) => {
    const existing = (await idbRequest(
      tx.objectStore("runs").get(run.workoutLogId)
    )) as LocalRun | undefined
    const row: LocalRun = existing ?? {
      run: { ...staticRun, startedAt: new Date(startedAt).toISOString() },
      completedAt: null,
      acknowledged: true,
      completionAcknowledged: false,
      restDeadline: null,
      restSeconds: 0,
      returnTo: run.source.kind === "planned" ? "/" : "/on-demand-workouts",
    }
    if (
      refresh &&
      !row.pendingSwaps &&
      (row.swapEditVersion ?? 0) === refresh.swapEditVersion
    )
      row.run = { ...staticRun, startedAt: new Date(startedAt).toISOString() }
    row.acknowledged = true
    if (completedAt) {
      row.completedAt = new Date(completedAt).toISOString()
      row.completionAcknowledged = true
      row.restDeadline = null
    }
    for (const s of run.persistedSets) {
      const key = `${run.workoutLogId}:${setKey(s.prescriptionRef, s.setNumber)}`
      const prior = (await idbRequest(tx.objectStore("sets").get(key))) as
        | LocalSet
        | undefined
      // A pending local write owns its values until the outbox is acknowledged.
      if (!prior || prior.acknowledged)
        tx.objectStore("sets").put(
          {
            ...s,
            workoutLogId: run.workoutLogId,
            loggedAt: new Date(s.loggedAt).toISOString(),
            acknowledged: true,
          } satisfies LocalSet,
          key
        )
      if (!prior && existing) row.restDeadline = null
      if (row.holdTimer?.setKey === setKey(s.prescriptionRef, s.setNumber))
        row.holdTimer = null
    }
    tx.objectStore("runs").put(row, run.workoutLogId)
  })
}
export async function startLocalWorkout(
  preview: OnDemandWorkoutPreview
): Promise<string> {
  // Check authoritative availability before starting from a previously open preview.
  // A transport failure still permits a durable offline start.
  if (navigator.onLine) await loadDefinition(preview.id)
  const cached = await repositoryGet<CachedDefinition>(
    "definitions",
    preview.id
  )
  if (cached?.tombstone) throw new Error("This workout has been deleted.")
  const id = crypto.randomUUID(),
    startedAt = new Date().toISOString()
  const run: LocalRun = {
    run: {
      workoutLogId: id,
      source: {
        kind: "on_demand_workout",
        onDemandWorkoutId: preview.id,
        onDemandWorkoutRevisionId: preview.revisionId,
      },
      title: preview.title,
      programName: null,
      units: preview.units,
      startedAt,
      exercises: preview.exercises,
      swapOptions:
        preview.swapOptions ??
        (cached?.preview.revisionId === preview.revisionId
          ? cached.preview.swapOptions
          : undefined),
      snapshot: preview.snapshot,
      blocks: preview.blocks,
      swapTimeLimitSeconds: preview.constraints.timeMinutes * 60,
      effort: preview.constraints.effort,
    },
    completedAt: null,
    acknowledged: false,
    completionAcknowledged: false,
    restDeadline: null,
    restSeconds: 0,
    returnTo: "/on-demand-workouts",
  }
  await repositoryTransaction(["runs", "outbox"], (tx) => {
    tx.objectStore("runs").put(run, id)
    queueCommand(tx, `${id}:start`, {
      kind: "start",
      data: {
        workoutLogId: id,
        source: run.run.source,
        startedAt,
        intent: "offline_replay",
        onDemandWorkoutRunSnapshot: preview.snapshot,
      },
    })
  })
  void navigator.storage?.persist?.().catch(() => false)
  notifySync()
  return id
}
export async function unfinishedRun(definitionId: string) {
  return (await repositoryAll<LocalRun>("runs"))
    .filter(
      (r) =>
        !r.completedAt &&
        r.run.source.kind === "on_demand_workout" &&
        r.run.source.onDemandWorkoutId === definitionId
    )
    .sort(
      (a, b) => Date.parse(b.run.startedAt) - Date.parse(a.run.startedAt)
    )[0]?.run.workoutLogId
}
function holdDraftKey(id: string) {
  return `strength-ai-hold-draft:${id}`
}

function readHoldDraft(id: string) {
  try {
    const serialized = sessionStorage.getItem(holdDraftKey(id))
    if (!serialized) return null
    const { holdTimer } = JSON.parse(serialized) as {
      holdTimer: LocalHoldTimer
    }
    return holdTimer?.setKey && holdTimer.timer
      ? { serialized, holdTimer }
      : null
  } catch {
    return null
  }
}

function clearHoldDraft(id: string, serialized: string) {
  try {
    const key = holdDraftKey(id)
    if (sessionStorage.getItem(key) === serialized)
      sessionStorage.removeItem(key)
  } catch {
    // IndexedDB still holds the durable timer when session storage is unavailable.
  }
}

async function recoverHoldDraft(id: string, run: LocalRun) {
  const draft = readHoldDraft(id)
  if (!draft) return run.holdTimer
  try {
    const current = await persistHoldTimer(id, draft.holdTimer)
    clearHoldDraft(id, draft.serialized)
    return current
  } catch {
    // Keep the draft available for recovery on the next reload.
    return run.holdTimer
  }
}

export async function loadRun(
  id: string,
  refresh = true
): Promise<SessionRun & { holdTimer?: SavedHoldTimer | null }> {
  let local = await repositoryGet<LocalRun>("runs", id)
  if (
    !local ||
    (refresh && local.acknowledged && !local.pendingSwaps && navigator.onLine)
  ) {
    try {
      const remote = await getWorkoutRunFn({ data: { workoutLogId: id } })
      await cacheRun(remote, { swapEditVersion: local?.swapEditVersion ?? 0 })
    } catch (error) {
      if (!local) throw error
      // Cached runs and pending commands remain usable without a connection.
    }
    local = await repositoryGet<LocalRun>("runs", id)
  }
  if (!local)
    throw new Error("This workout has not been downloaded on this device.")
  const sets = (await repositoryAll<LocalSet>("sets")).filter(
    (s) => s.workoutLogId === id
  )
  return {
    ...local.run,
    restDeadline: local.restDeadline,
    restSeconds: local.restSeconds,
    holdTimer: await recoverHoldDraft(id, local),
    startedAt: new Date(local.run.startedAt),
    completedAt: local.completedAt ? new Date(local.completedAt) : null,
    persistedSets: sets.map((s) => ({ ...s, loggedAt: new Date(s.loggedAt) })),
  }
}
export async function swapWorkoutExerciseLocally(
  input: WorkoutSwapInput
): Promise<SessionExercise> {
  const { workoutLogId: id, prescriptionRef: ref } = input
  const slotId = prescriptionId(ref)
  const holdKey = setKey(ref, 1)
  const draft = readHoldDraft(id)
  const replacement = await repositoryTransaction(
    ["runs", "sets", "outbox"],
    async (tx) => {
      const runs = tx.objectStore("runs")
      const row = (await idbRequest(runs.get(id))) as LocalRun | undefined
      if (!row || row.completedAt)
        throw new Error("This workout cannot be changed.")
      const slot = row.run.exercises.find(
        ({ prescription }) =>
          prescription.ref.kind === ref.kind &&
          prescriptionId(prescription.ref) === slotId
      )
      if (slot?.exercise.id !== input.expectedExerciseId)
        throw new Error(
          "This exercise changed. Reload the workout and try again."
        )
      const setPrefix = `${id}:${holdKey.slice(0, -1)}`
      const savedSet = await idbRequest(
        tx
          .objectStore("sets")
          .getKey(IDBKeyRange.bound(setPrefix, `${setPrefix}\uffff`))
      )
      if (savedSet !== undefined)
        throw new Error("This exercise already has a committed set.")
      const option = getWorkoutSwapOptions(row.run, ref).find(
        ({ exercise }) => exercise.id === input.replacementExerciseId
      )
      if (!option) throw new Error("This replacement is unavailable.")
      const version = (row.swapEditVersion ?? 0) + 1
      runs.put(
        {
          ...row,
          run: applyWorkoutSwap(row.run, ref, option),
          swapEditVersion: version,
          pendingSwaps: (row.pendingSwaps ?? 0) + 1,
          holdTimer: row.holdTimer?.setKey === holdKey ? null : row.holdTimer,
        } satisfies LocalRun,
        id
      )
      queueCommand(
        tx,
        `${id}:swap:${version}`,
        { kind: "swap", data: input },
        version
      )
      return option
    }
  )
  if (draft?.holdTimer.setKey === holdKey) clearHoldDraft(id, draft.serialized)
  notifySync()
  return replacement
}

export async function commitWorkoutSet(
  id: string,
  entry: SetCommit
): Promise<string> {
  const key = `${id}:${setKey(entry.prescriptionRef, entry.setNumber)}`
  await repositoryTransaction(["runs", "sets", "outbox"], async (tx) => {
    const run = (await idbRequest(tx.objectStore("runs").get(id))) as
      | LocalRun
      | undefined
    if (!run || run.completedAt)
      throw new Error("Workout cannot accept new sets.")
    const existing = (await idbRequest(tx.objectStore("sets").get(key))) as
      | LocalSet
      | undefined
    if (existing) {
      if (
        existing.weightKg !== entry.weightKg ||
        existing.reps !== entry.reps ||
        existing.rirActual !== entry.rirActual ||
        (existing.durationSeconds ?? null) !== (entry.durationSeconds ?? null)
      )
        throw new Error("Committed set cannot be changed.")
      return
    }
    const sequence = getRunSequence(run.run)
    const targetKey = setKey(entry.prescriptionRef, entry.setNumber)
    const sequenceIndex = sequence.findIndex(
      (candidate) => sessionStepKey(run.run.exercises, candidate) === targetKey
    )
    const step = sequence[sequenceIndex]
    if (!step) throw new Error("Invalid prescribed set.")
    const active = run.run.exercises[step.exerciseIndex]
    if (
      entry.expectedExerciseId !== undefined &&
      entry.expectedExerciseId !== active.exercise.id
    )
      throw new Error(
        "Exercise changed. Reload the workout before logging this set."
      )
    const target = active.prescription.target
    const duration = entry.durationSeconds
    if (target?.kind === "duration") {
      if (
        duration == null ||
        !Number.isInteger(duration) ||
        duration < 1 ||
        duration > MAX_HOLD_DURATION_SECONDS ||
        entry.weightKg !== 0 ||
        entry.reps !== 0 ||
        entry.rirActual !== 0
      )
        throw new Error("Enter a valid hold duration.")
    } else if (duration != null) {
      throw new Error("Rep sets do not accept a hold duration.")
    }
    const set = {
      ...entry,
      expectedExerciseId: active.exercise.id,
      workoutLogId: id,
      loggedAt: entry.loggedAt.toISOString(),
      setLogId: key,
      acknowledged: false,
    }
    tx.objectStore("sets").put(set, key)
    const { setLogId: _setId, acknowledged: _ack, ...data } = set
    queueCommand(
      tx,
      key,
      { kind: "set", data },
      run.run.source.kind === "on_demand_workout" ? sequenceIndex : undefined
    )
    const restSeconds = step.recovery?.seconds ?? 0
    tx.objectStore("runs").put(
      {
        ...run,
        restDeadline: restSeconds > 0 ? Date.now() + restSeconds * 1000 : null,
        restSeconds,
        holdTimer: null,
      },
      id
    )
  })
  notifySync()
  return key
}
let lastHoldEditVersion = 0

export async function saveHoldTimer(id: string, holdTimer: SavedHoldTimer) {
  // Compare timestamps across documents and keep edits ordered within a clock tick.
  const editMicros = Math.floor(
    (performance.timeOrigin + performance.now()) * 1000
  )
  lastHoldEditVersion = Math.max(editMicros, lastHoldEditVersion + 1)
  const edit = { ...holdTimer, editVersion: lastHoldEditVersion }
  // A reload can interrupt IndexedDB before it commits. Keep the latest edit in this tab.
  const serialized = JSON.stringify({ holdTimer: edit })
  try {
    sessionStorage.setItem(holdDraftKey(id), serialized)
  } catch {
    // Use IndexedDB alone when session storage is unavailable.
  }
  await persistHoldTimer(id, edit)
  clearHoldDraft(id, serialized)
}

async function persistHoldTimer(id: string, holdTimer: LocalHoldTimer) {
  return repositoryTransaction(["runs", "sets"], async (tx) => {
    const runs = tx.objectStore("runs")
    const run = (await idbRequest(runs.get(id))) as LocalRun | undefined
    if (!run || run.completedAt) return null
    if (
      holdTimer.exerciseId &&
      !run.run.exercises.some(
        ({ exercise, prescription }) =>
          exercise.id === holdTimer.exerciseId &&
          Array.from({ length: prescription.sets }, (_, index) =>
            setKey(prescription.ref, index + 1)
          ).includes(holdTimer.setKey)
      )
    )
      return run.holdTimer
    const alreadyCommitted = await idbRequest(
      tx.objectStore("sets").getKey(`${id}:${holdTimer.setKey}`)
    )
    if (alreadyCommitted !== undefined) return run.holdTimer
    const stored = run.holdTimer
    // Older records have no version. On a tie, keep the durable edit.
    if (stored && (stored.editVersion ?? 0) >= (holdTimer.editVersion ?? 0))
      return stored
    runs.put({ ...run, holdTimer }, id)
    return holdTimer
  })
}

export async function saveRestDeadline(
  id: string,
  deadline: number | null,
  seconds: number
) {
  await repositoryTransaction(["runs"], async (tx) => {
    const run = (await idbRequest(tx.objectStore("runs").get(id))) as
      | LocalRun
      | undefined
    if (run)
      tx.objectStore("runs").put(
        { ...run, restDeadline: deadline, restSeconds: seconds },
        id
      )
  })
}
export async function completeWorkoutLocally(id: string) {
  await repositoryTransaction(["runs", "sets", "outbox"], async (tx) => {
    const run = (await idbRequest(tx.objectStore("runs").get(id))) as
      | LocalRun
      | undefined
    if (!run) throw new Error("Workout is unavailable on this device.")
    if (run.completedAt) return
    const sets = (await idbRequest(
      tx.objectStore("sets").getAll()
    )) as LocalSet[]
    const committedKeys = new Set(
      sets
        .filter((entry) => entry.workoutLogId === id)
        .map((entry) => setKey(entry.prescriptionRef, entry.setNumber))
    )
    if (
      getRunSequence(run.run).some(
        (step) => !committedKeys.has(sessionStepKey(run.run.exercises, step))
      )
    )
      throw new Error("Commit every prescribed set first.")
    const completedAt = new Date().toISOString()
    tx.objectStore("runs").put(
      { ...run, completedAt, restDeadline: null, holdTimer: null },
      id
    )
    queueCommand(tx, `${id}:complete`, {
      kind: "complete",
      data: { workoutLogId: id, completedAt },
    })
  })
  notifySync()
  return { workoutLogId: id }
}
export async function loadWorkoutFeedback(
  id: string
): Promise<GetFeedbackDataResult> {
  const local = await repositoryGet<LocalRun>("runs", id)
  if (local?.completedAt) {
    try {
      if (local.completionAcknowledged)
        return await getFeedbackDataFn({ data: { workoutLogId: id } })
    } catch {
      /* Cached completion remains available. */
    }
    const sets = (await repositoryAll<LocalSet>("sets")).filter(
      (set) => set.workoutLogId === id
    )
    return {
      workoutLogId: id,
      sessionName: local.run.title,
      units: local.run.units,
      progressionChanges: [],
      returnTo: local.returnTo,
      pendingSync: !local.completionAcknowledged,
      telemetry: summarizeWorkout(
        sets,
        new Date(local.run.startedAt),
        new Date(local.completedAt)
      ),
      onDemandSummary: summarizeOnDemandWorkout(
        local.run.snapshot,
        sets.map((set) => ({
          ...set,
          prescriptionId: prescriptionId(set.prescriptionRef),
        }))
      ),
    }
  }
  return getFeedbackDataFn({ data: { workoutLogId: id } })
}
export async function saveWorkoutFeedback(data: {
  workoutLogId: string
  fatigueRating: number
  notes: string | null
}) {
  if (!(await getLocalRun(data.workoutLogId))) {
    await saveFeedbackFn({ data })
    return
  }
  await repositoryTransaction(["runs", "feedback", "outbox"], async (tx) => {
    const run = (await idbRequest(
      tx.objectStore("runs").get(data.workoutLogId)
    )) as LocalRun | undefined
    if (!run?.completedAt) throw new Error("Complete this workout first.")
    const normalized = {
      ...data,
      notes: data.notes?.trim() ? data.notes.trim().slice(0, 2000) : null,
    }
    tx.objectStore("feedback").put(
      { ...normalized, acknowledged: false },
      data.workoutLogId
    )
    queueCommand(tx, `${data.workoutLogId}:feedback`, {
      kind: "feedback",
      data: normalized,
    })
  })
  notifySync()
}
export async function deleteWorkoutLocally(id: string) {
  await repositoryTransaction(["definitions", "outbox"], async (tx) => {
    const cached = (await idbRequest(tx.objectStore("definitions").get(id))) as
      | CachedDefinition
      | undefined
    if (cached)
      tx.objectStore("definitions").put({ ...cached, tombstone: true }, id)
    queueCommand(tx, `${id}:delete`, {
      kind: "delete",
      data: { onDemandWorkoutId: id },
    })
  })
  notifySync()
}
export async function retainGenerationRequest(
  input: GenerateOnDemandWorkoutInput,
  result?: GenerationResult
) {
  await repositoryPut("generationRequests", input.requestId, {
    input,
    result: result ?? null,
  })
}
export async function getLocalRun(id: string) {
  return repositoryGet<LocalRun>("runs", id)
}
