import { create } from "zustand"
import type {
  SessionExercise,
  SessionRun,
  PrescriptionRef,
  PersistedSet,
  WorkoutSwapOptions,
} from "../types/session"
import { prescriptionId, setKey } from "../types/session"
import { parseRepRangeLower } from "../../lib/rules"
import { getRunSequence, sessionStepKey } from "../../lib/workoutSequence"
import type { WorkoutStep } from "../../lib/workoutSequence"
import type { SavedHoldTimer } from "../lib/holdTimer"
import { applyWorkoutSwap } from "../../lib/workoutSwaps"
export type { SessionExercise } from "../types/session"
export type SessionPhase = "active_set" | "resting" | "session_complete"
export type LoggedSetSyncStatus = "pending" | "saved" | "failed"
export interface LoggedSet {
  prescriptionRef: PrescriptionRef
  expectedExerciseId?: string
  setNumber: number
  weightKg: number
  reps: number
  rirActual: number
  durationSeconds?: number | null
  loggedAt: Date
  serverSetLogId: string | null
  syncStatus: LoggedSetSyncStatus
}
export type PersistedLoggedSet = PersistedSet
export type SessionInitPayload = SessionRun & {
  holdTimer?: SavedHoldTimer | null
}
type SetValues = Omit<LoggedSet, "serverSetLogId" | "syncStatus">

// ---------------------------------------------------------------------------
// Store interface
// ---------------------------------------------------------------------------

interface SessionState {
  // Identity
  workoutLogId: string
  source: SessionRun["source"]
  title: string
  programName: string | null

  // Exercises and run-specific replacements
  exercises: SessionExercise[]
  blocks: SessionRun["blocks"]
  swapOptions: WorkoutSwapOptions | undefined
  swapTimeLimitSeconds: number | undefined
  sequence: WorkoutStep[]
  currentStepIndex: number
  initialHoldTimer: SavedHoldTimer | null

  // Progress pointers
  currentExerciseIndex: number
  currentSetNumber: number // 1-based

  // Active-set inputs (reset on each set)
  inputWeight: number
  inputReps: number
  inputRir: number

  // Phase / timer
  phase: SessionPhase
  restDeadline: number | null
  restSecondsRemaining: number
  restSecondsTotal: number
  restIntervalId: ReturnType<typeof setInterval> | null

  // Committed sets (optimistic)
  loggedSets: LoggedSet[]

  // Session timing
  startedAt: Date

  // Loading guard
  isSubmitting: boolean
  setSyncError: string | null

  // ── Actions ──────────────────────────────────────────────────────────────

  initSession: (payload: SessionInitPayload) => void
  replaceExercise: (ref: PrescriptionRef, replacement: SessionExercise) => void

  commitSet: (params: {
    weightKg: number
    reps: number
    rirActual: number
    durationSeconds?: number
    onPersist: (entry: SetValues) => Promise<string>
  }) => Promise<void>
  retryUnsyncedSets: (params: {
    onPersist: (entry: SetValues) => Promise<string>
  }) => Promise<boolean>

  tickTimer: () => void
  adjustTimer: (deltaSeconds: number) => void
  skipRest: () => void

  setInputWeight: (v: number) => void
  setInputReps: (v: number) => void
  setInputRir: (v: number) => void

  reset: () => void
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function seedInputs(
  exercise: SessionExercise,
  setNumber: number,
  loggedSets: LoggedSet[]
) {
  const { target } = exercise.prescription
  const lowerReps = (() => {
    if (target) return target.kind === "reps" ? target.min : 0
    try {
      return parseRepRangeLower(exercise.prescription.repRange)
    } catch {
      return 8
    }
  })()
  const previous =
    target?.kind === "duration"
      ? undefined
      : loggedSets.reduce<LoggedSet | undefined>((latest, entry) => {
          const ref = exercise.prescription.ref
          return entry.syncStatus === "saved" &&
            entry.durationSeconds == null &&
            entry.prescriptionRef.kind === ref.kind &&
            prescriptionId(entry.prescriptionRef) === prescriptionId(ref) &&
            entry.setNumber < setNumber &&
            entry.setNumber > (latest?.setNumber ?? 0)
            ? entry
            : latest
        }, undefined)
  return {
    inputWeight: previous?.weightKg ?? exercise.prescription.loadKg,
    inputReps: previous?.reps ?? lowerReps,
    inputRir: exercise.prescription.rirTarget,
  }
}

function updateLoggedSet(
  loggedSets: LoggedSet[],
  target: Pick<LoggedSet, "prescriptionRef" | "setNumber">,
  updater: (entry: LoggedSet) => LoggedSet
) {
  return loggedSets.map((entry) =>
    setKey(entry.prescriptionRef, entry.setNumber) ===
    setKey(target.prescriptionRef, target.setNumber)
      ? updater(entry)
      : entry
  )
}

function upsertLoggedSet(loggedSets: LoggedSet[], nextEntry: LoggedSet) {
  const existingIndex = loggedSets.findIndex(
    (entry) =>
      setKey(entry.prescriptionRef, entry.setNumber) ===
      setKey(nextEntry.prescriptionRef, nextEntry.setNumber)
  )

  if (existingIndex === -1) {
    return [...loggedSets, nextEntry]
  }

  const nextLoggedSets = [...loggedSets]
  nextLoggedSets[existingIndex] = nextEntry
  return nextLoggedSets
}

function dedupePersistedSets(persistedSets: PersistedLoggedSet[]) {
  const deduped = new Map<string, PersistedLoggedSet>()

  for (const entry of persistedSets) {
    const key = setKey(entry.prescriptionRef, entry.setNumber)
    const existing = deduped.get(key)
    if (!existing || entry.loggedAt.getTime() >= existing.loggedAt.getTime()) {
      deduped.set(key, entry)
    }
  }

  return [...deduped.values()]
}

function findNextUnloggedSet(
  sequence: WorkoutStep[],
  exercises: SessionExercise[],
  loggedSets: LoggedSet[]
): number {
  const savedKeys = new Set(
    loggedSets
      .filter((entry) => entry.syncStatus === "saved")
      .map((entry) => setKey(entry.prescriptionRef, entry.setNumber))
  )
  return sequence.findIndex(
    (step) => !savedKeys.has(sessionStepKey(exercises, step))
  )
}

function advanceToNextSet(state: SessionState): Partial<SessionState> {
  const index = findNextUnloggedSet(
    state.sequence,
    state.exercises,
    state.loggedSets
  )
  const step = state.sequence[index]
  if (!step) return { phase: "session_complete" }
  return {
    phase: "active_set",
    currentStepIndex: index,
    currentExerciseIndex: step.exerciseIndex,
    currentSetNumber: step.setNumber,
    ...seedInputs(
      state.exercises[step.exerciseIndex],
      step.setNumber,
      state.loggedSets
    ),
  }
}

const EMPTY_STATE = {
  workoutLogId: "",
  source: {
    kind: "planned",
    sessionTemplateId: "",
    programId: "",
  } as SessionRun["source"],
  title: "",
  programName: "",
  exercises: [] as SessionExercise[],
  blocks: undefined,
  swapOptions: undefined,
  swapTimeLimitSeconds: undefined,
  sequence: [] as WorkoutStep[],
  currentStepIndex: 0,
  initialHoldTimer: null as SavedHoldTimer | null,
  currentExerciseIndex: 0,
  currentSetNumber: 1,
  inputWeight: 0,
  inputReps: 8,
  inputRir: 2,
  phase: "active_set" as SessionPhase,
  restDeadline: null as number | null,
  restSecondsRemaining: 0,
  restSecondsTotal: 0,
  restIntervalId: null as ReturnType<typeof setInterval> | null,
  loggedSets: [] as LoggedSet[],
  startedAt: new Date(),
  isSubmitting: false,
  setSyncError: null,
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const useSessionStore = create<SessionState>()((set, get) => ({
  ...EMPTY_STATE,

  initSession: (payload) => {
    const interval = get().restIntervalId
    if (interval !== null) clearInterval(interval)
    const sequence = getRunSequence(payload)
    const loggedSets = dedupePersistedSets(payload.persistedSets).map(
      (entry) => ({
        prescriptionRef: entry.prescriptionRef,
        setNumber: entry.setNumber,
        weightKg: entry.weightKg,
        reps: entry.reps,
        rirActual: entry.rirActual,
        durationSeconds: entry.durationSeconds,
        loggedAt: entry.loggedAt,
        serverSetLogId: entry.setLogId,
        syncStatus: "saved" as const,
      })
    )
    const nextIndex = findNextUnloggedSet(
      sequence,
      payload.exercises,
      loggedSets
    )
    const rest =
      payload.restDeadline && payload.restDeadline > Date.now() && nextIndex > 0
        ? payload.restDeadline
        : null
    const index = rest ? nextIndex - 1 : Math.max(0, nextIndex)
    const current = sequence[index]
    const activeExercise = current
      ? payload.exercises[current.exerciseIndex]
      : undefined
    set({
      ...EMPTY_STATE,
      workoutLogId: payload.workoutLogId,
      source: payload.source,
      title: payload.title,
      programName: payload.programName,
      exercises: payload.exercises,
      blocks:
        payload.blocks ??
        (payload.snapshot?.version === 2 ? payload.snapshot.blocks : undefined),
      swapOptions: payload.swapOptions,
      swapTimeLimitSeconds: payload.swapTimeLimitSeconds,
      sequence,
      currentStepIndex: index,
      initialHoldTimer: payload.holdTimer ?? null,
      startedAt: payload.startedAt,
      loggedSets,
      phase: rest
        ? "resting"
        : nextIndex < 0
          ? "session_complete"
          : "active_set",
      restDeadline: rest,
      restSecondsTotal: payload.restSeconds ?? 0,
      restSecondsRemaining: rest ? Math.ceil((rest - Date.now()) / 1000) : 0,
      restIntervalId: rest ? setInterval(() => get().tickTimer(), 1000) : null,
      currentExerciseIndex: current?.exerciseIndex ?? 0,
      currentSetNumber: current?.setNumber ?? 1,
      ...(activeExercise && current
        ? seedInputs(activeExercise, current.setNumber, loggedSets)
        : {}),
    })
  },

  replaceExercise: (ref, replacement) => {
    set((state) => {
      const run = applyWorkoutSwap(state, ref, replacement)
      const active = state.exercises[state.currentExerciseIndex]
      const replacedActive =
        active?.prescription.ref.kind === ref.kind &&
        prescriptionId(active.prescription.ref) === prescriptionId(ref)
      return {
        exercises: run.exercises,
        blocks: run.blocks,
        sequence: getRunSequence(run),
        ...(state.phase === "active_set" && replacedActive
          ? {
              ...seedInputs(
                replacement,
                state.currentSetNumber,
                state.loggedSets
              ),
              initialHoldTimer: null,
            }
          : {}),
      }
    })
  },

  commitSet: async ({
    weightKg,
    reps,
    rirActual,
    durationSeconds,
    onPersist,
  }) => {
    const state = get()
    const currentStep = state.sequence[state.currentStepIndex]
    if (state.isSubmitting || state.phase !== "active_set" || !currentStep)
      return

    const currentExercise = state.exercises[state.currentExerciseIndex]
    const recoverySeconds = currentStep.recovery?.seconds ?? 0
    const isSessionComplete = !state.sequence[state.currentStepIndex + 1]

    const newEntry: LoggedSet = {
      prescriptionRef: currentExercise.prescription.ref,
      expectedExerciseId: currentExercise.exercise.id,
      loggedAt:
        state.loggedSets.find(
          (entry) =>
            setKey(entry.prescriptionRef, entry.setNumber) ===
            sessionStepKey(state.exercises, currentStep)
        )?.loggedAt ?? new Date(),
      setNumber: state.currentSetNumber,
      weightKg,
      reps,
      rirActual,
      durationSeconds,
      serverSetLogId: null,
      syncStatus: "pending",
    }
    const existingEntry = state.loggedSets.find(
      (entry) =>
        setKey(entry.prescriptionRef, entry.setNumber) ===
        setKey(newEntry.prescriptionRef, newEntry.setNumber)
    )

    if (existingEntry?.syncStatus === "saved") return

    set({
      isSubmitting: true,
      loggedSets: upsertLoggedSet(state.loggedSets, newEntry),
      setSyncError: null,
    })

    try {
      const setLogId = await onPersist({
        prescriptionRef: newEntry.prescriptionRef,
        expectedExerciseId: newEntry.expectedExerciseId,
        setNumber: newEntry.setNumber,
        weightKg: newEntry.weightKg,
        reps: newEntry.reps,
        rirActual: newEntry.rirActual,
        durationSeconds: newEntry.durationSeconds,
        loggedAt: newEntry.loggedAt,
      })
      if (get().workoutLogId !== state.workoutLogId) return

      // Fill in the server-assigned ID
      set((s) => {
        const loggedSets = updateLoggedSet(s.loggedSets, newEntry, (entry) => ({
          ...entry,
          serverSetLogId: setLogId,
          syncStatus: "saved",
        }))

        const deadline =
          recoverySeconds > 0 ? Date.now() + recoverySeconds * 1000 : null
        return {
          loggedSets,
          ...(deadline
            ? { phase: "resting" as const }
            : advanceToNextSet({ ...s, loggedSets })),
          restDeadline: deadline,
          restSecondsRemaining: recoverySeconds,
          restSecondsTotal: recoverySeconds,
          restIntervalId: deadline
            ? setInterval(() => get().tickTimer(), 1000)
            : null,
          initialHoldTimer: null,
          isSubmitting: false,
          setSyncError: null,
        }
      })
    } catch {
      if (get().workoutLogId !== state.workoutLogId) return
      set((s) => ({
        loggedSets: updateLoggedSet(s.loggedSets, newEntry, (entry) => ({
          ...entry,
          syncStatus: "failed",
        })),
        isSubmitting: false,
        setSyncError: isSessionComplete
          ? "Failed to save your final set. Retry to finish the workout."
          : "Failed to save set on this device. Retry before continuing.",
      }))
    }
  },

  retryUnsyncedSets: async ({ onPersist }) => {
    const state = get()
    if (state.isSubmitting) return false

    const unsyncedSets = state.loggedSets.filter(
      (entry) => entry.syncStatus !== "saved"
    )

    if (unsyncedSets.length === 0) {
      return true
    }

    set({ isSubmitting: true, setSyncError: null })

    let allSucceeded = true

    for (const entry of unsyncedSets) {
      set((currentState) => ({
        loggedSets: updateLoggedSet(
          currentState.loggedSets,
          entry,
          (current) => ({
            ...current,
            syncStatus: "pending",
          })
        ),
      }))

      try {
        const setLogId = await onPersist({
          prescriptionRef: entry.prescriptionRef,
          expectedExerciseId: entry.expectedExerciseId,
          setNumber: entry.setNumber,
          weightKg: entry.weightKg,
          reps: entry.reps,
          rirActual: entry.rirActual,
          durationSeconds: entry.durationSeconds,
          loggedAt: entry.loggedAt,
        })

        set((currentState) => ({
          loggedSets: updateLoggedSet(
            currentState.loggedSets,
            entry,
            (current) => ({
              ...current,
              serverSetLogId: setLogId,
              syncStatus: "saved",
            })
          ),
        }))
      } catch {
        allSucceeded = false
        set((currentState) => ({
          loggedSets: updateLoggedSet(
            currentState.loggedSets,
            entry,
            (current) => ({
              ...current,
              syncStatus: "failed",
            })
          ),
        }))
      }
    }

    set({ isSubmitting: false })

    return allSucceeded
  },

  tickTimer: () => {
    const state = get()
    if (state.phase !== "resting") return

    const next = Math.ceil(
      ((state.restDeadline ?? Date.now()) - Date.now()) / 1000
    )
    if (next <= 0) {
      if (state.restIntervalId !== null) {
        clearInterval(state.restIntervalId)
      }
      set({
        restSecondsRemaining: 0,
        restIntervalId: null,
        restDeadline: null,
        ...advanceToNextSet(state),
      })
    } else {
      set({ restSecondsRemaining: next })
    }
  },

  adjustTimer: (deltaSeconds) => {
    const state = get()
    const next = state.restSecondsRemaining + deltaSeconds
    set({
      restDeadline:
        Date.now() +
        Math.max(0, Math.min(next, state.restSecondsTotal + 120)) * 1000,
      restSecondsRemaining: Math.max(
        0,
        Math.min(next, state.restSecondsTotal + 120)
      ),
    })
  },

  skipRest: () => {
    const state = get()
    if (state.phase !== "resting") return
    if (state.restIntervalId !== null) {
      clearInterval(state.restIntervalId)
    }
    set({
      restDeadline: null,
      restSecondsRemaining: 0,
      restIntervalId: null,
      ...advanceToNextSet(state),
    })
  },

  setInputWeight: (v) => set({ inputWeight: Math.max(0, v) }),
  setInputReps: (v) => set({ inputReps: Math.max(1, Math.min(v, 100)) }),
  setInputRir: (v) => set({ inputRir: Math.max(0, Math.min(v, 10)) }),

  reset: () => {
    const state = get()
    if (state.restIntervalId !== null) {
      clearInterval(state.restIntervalId)
    }
    set({ ...EMPTY_STATE })
  },
}))
