import { isBand } from "../../../lib/onDemandEquipment"
import { prescriptionId, setKey } from "../../types/session"
import type {
  PrescriptionRef,
  SessionExercise,
  SessionRun,
} from "../../types/session"
import { plannedSessionAdapter } from "../../lib/plannedSessionAdapter"
import { useEffect, useRef, useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import {
  cacheRun,
  commitWorkoutSet,
  completeWorkoutLocally,
  saveRestDeadline,
  loadRun,
  getLocalRun,
  saveHoldTimer,
  swapWorkoutExerciseLocally,
} from "../../lib/workoutPersistence"
import type { SetCommit } from "../../lib/workoutPersistence"
import type { GetSessionDataResult } from "../../functions/getSessionData"

import { useSessionStore } from "../../stores/sessionStore"
import { displayWeight, toKg } from "../../lib/weightUnits"
import { ExecutionView } from "./ExecutionView"
import { SessionHeader } from "./SessionHeader"
import { SetDetailView } from "./SetDetailView"
import {
  StructuredRecoveryView,
  StructuredSetView,
} from "./StructuredWorkoutView"
import { TimedHoldView } from "./TimedHoldView"
import { sessionStepKey } from "../../../lib/workoutSequence"
import type { HoldTimer, SavedHoldTimer } from "../../lib/holdTimer"
import type { SessionInitPayload } from "../../stores/sessionStore"
import { getWorkoutSwapOptions } from "../../../lib/workoutSwaps"
import { WorkoutSwapPicker } from "./WorkoutSwapPicker"

export interface SessionPersistence {
  updateRest?: typeof saveRestDeadline
  updateHold?: (id: string, holdTimer: SavedHoldTimer) => Promise<void>
  swap?: typeof swapWorkoutExerciseLocally
  prepare: (run: SessionRun) => Promise<SessionInitPayload>
  commit: (id: string, entry: SetCommit) => Promise<string>
  complete: (id: string) => Promise<{ workoutLogId: string }>
}
const localPersistence: SessionPersistence = {
  prepare: async (run) => {
    if (!(await getLocalRun(run.workoutLogId))) await cacheRun(run)
    return loadRun(run.workoutLogId, false)
  },
  commit: commitWorkoutSet,
  complete: completeWorkoutLocally,
  updateRest: saveRestDeadline,
  updateHold: saveHoldTimer,
  swap: swapWorkoutExerciseLocally,
}

interface SessionPageProps {
  persistence?: SessionPersistence
  loaderData: GetSessionDataResult | SessionRun
}

export function SessionPage({
  loaderData,
  persistence = localPersistence,
}: SessionPageProps) {
  const navigate = useNavigate()
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [completionError, setCompletionError] = useState<string | null>(null)
  const [timerError, setTimerError] = useState<string | null>(null)
  const [swapRef, setSwapRef] = useState<PrescriptionRef | null>(null)
  const [swapPending, setSwapPending] = useState(false)
  const [swapError, setSwapError] = useState<string | null>(null)
  const isCompletingRef = useRef(false)
  const [holdDraft, setHoldDraft] = useState<SavedHoldTimer | null>(null)

  const {
    initSession,
    replaceExercise,
    reset,
    phase,
    exercises,
    source,
    blocks,
    swapOptions,
    swapTimeLimitSeconds,
    sequence,
    currentStepIndex,
    initialHoldTimer,
    currentExerciseIndex,
    currentSetNumber,
    inputWeight,
    inputReps,
    inputRir,
    restSecondsRemaining,
    restSecondsTotal,
    loggedSets,
    isSubmitting,
    workoutLogId,
    programName,
    title,
    startedAt,
    setSyncError,
    commitSet,
    retryUnsyncedSets,
    adjustTimer,
    skipRest,
    setInputWeight,
    setInputReps,
    setInputRir,
  } = useSessionStore()

  const allSetsSaved =
    loggedSets.length > 0 &&
    loggedSets.every((entry) => entry.syncStatus === "saved")
  const hasPendingSets = loggedSets.some(
    (entry) => entry.syncStatus === "pending"
  )
  const hasFailedSets = loggedSets.some(
    (entry) => entry.syncStatus === "failed"
  )
  const sessionCompleteStatusText =
    completionError ??
    (allSetsSaved
      ? "Saving workout on this device..."
      : hasPendingSets
        ? "Saving committed sets on this device..."
        : "Some sets could not be saved. Retry before finishing.")

  const persistSet = (entry: SetCommit) =>
    persistence.commit(workoutLogId, entry)

  useEffect(() => {
    let active = true
    const run =
      "source" in loaderData ? loaderData : plannedSessionAdapter(loaderData)
    void persistence
      .prepare(run)
      .then((prepared) => {
        if (active) initSession(prepared)
      })
      .catch(() =>
        setCompletionError(
          "Device storage is unavailable. Reload to retry before logging sets."
        )
      )
    const visibility = () => useSessionStore.getState().tickTimer()
    document.addEventListener("visibilitychange", visibility)
    return () => {
      active = false
      document.removeEventListener("visibilitychange", visibility)
      reset()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const startMs =
      startedAt instanceof Date
        ? startedAt.getTime()
        : new Date(startedAt).getTime()
    const tick = () => {
      setElapsedSeconds(Math.floor((Date.now() - startMs) / 1000))
    }
    tick()
    const intervalId = setInterval(tick, 1000)
    return () => clearInterval(intervalId)
  }, [startedAt])

  const retryCompletion = async () => {
    if (isCompletingRef.current || !allSetsSaved) return

    isCompletingRef.current = true
    setCompletionError(null)

    try {
      const result = await persistence.complete(workoutLogId)

      void navigate({
        to: "/feedback/$id",
        params: { id: result.workoutLogId },
      })
    } catch (error) {
      console.error("Failed to complete session:", error)
      setCompletionError("Failed to complete workout. Retry to continue.")
      isCompletingRef.current = false
    }
  }

  useEffect(() => {
    if (phase !== "session_complete" || completionError !== null) return
    if (!allSetsSaved || isCompletingRef.current) return

    isCompletingRef.current = true

    void persistence
      .complete(workoutLogId)
      .then((result) => {
        void navigate({
          to: "/feedback/$id",
          params: { id: result.workoutLogId },
        })
      })
      .catch((error) => {
        console.error("Failed to complete session:", error)
        setCompletionError("Failed to complete workout. Retry to continue.")
        isCompletingRef.current = false
      })
  }, [
    allSetsSaved,
    completionError,
    navigate,
    phase,
    persistence,
    workoutLogId,
  ])

  const totalVolumeKg = loggedSets.reduce(
    (sum: number, set) =>
      sum + (set.durationSeconds == null ? set.weightKg * set.reps : 0),
    0
  )
  const units = loaderData.units

  const handleCommitSet = () => {
    setCompletionError(null)

    void commitSet({
      weightKg: isBand(currentExercise.exercise.equipment) ? 0 : inputWeight,
      reps: inputReps,
      rirActual: inputRir,
      onPersist: persistSet,
    })
  }

  const handleCommitHold = (seconds: number) => {
    setCompletionError(null)
    void commitSet({
      weightKg: 0,
      reps: 0,
      rirActual: 0,
      durationSeconds: seconds,
      onPersist: persistSet,
    })
  }

  const handleBack = () => {
    void navigate({
      to:
        "source" in loaderData && loaderData.source.kind === "on_demand_workout"
          ? "/on-demand-workouts"
          : "/",
    })
  }

  const handleAdjustRest = (delta: number) => {
    adjustTimer(delta)
    const state = useSessionStore.getState()
    void persistence
      .updateRest?.(workoutLogId, state.restDeadline, state.restSecondsTotal)
      .catch(() => setTimerError("Could not save the timer adjustment."))
  }

  const handleSkipRest = () => {
    skipRest()
    void persistence
      .updateRest?.(workoutLogId, null, 0)
      .catch(() => setTimerError("Could not save the timer adjustment."))
  }

  const step = sequence[currentStepIndex]
  if (exercises.length === 0 || !step) {
    return (
      <main className="workout-execution workout-shell grid place-items-center px-4 text-center">
        <p
          role={completionError ? "alert" : "status"}
          className="workout-card p-4 text-sm text-zinc-300"
        >
          {completionError ?? "Loading session..."}
        </p>
      </main>
    )
  }

  const currentExercise = exercises[currentExerciseIndex]
  const activeKey = sessionStepKey(exercises, step)
  const activeViewKey = `${activeKey}:${currentExercise.exercise.id}`
  const savedHold =
    holdDraft?.setKey === activeKey &&
    holdDraft.exerciseId === currentExercise.exercise.id
      ? holdDraft
      : initialHoldTimer
  const next = sequence[currentStepIndex + 1]

  function optionsFor(entry: SessionExercise): SessionExercise[] {
    const ref = entry.prescription.ref
    if (
      !persistence.swap ||
      isSubmitting ||
      loggedSets.some(
        (set) =>
          set.syncStatus !== "failed" &&
          set.prescriptionRef.kind === ref.kind &&
          prescriptionId(set.prescriptionRef) === prescriptionId(ref)
      )
    )
      return []
    return getWorkoutSwapOptions(
      { source, exercises, blocks, swapOptions, swapTimeLimitSeconds },
      ref
    )
  }

  const swapExercise =
    swapRef &&
    exercises.find(
      ({ prescription }) =>
        prescription.ref.kind === swapRef.kind &&
        prescriptionId(prescription.ref) === prescriptionId(swapRef)
    )

  function openSwap(ref: PrescriptionRef) {
    setSwapError(null)
    setSwapRef(ref)
  }

  async function handleSwap(exerciseId: string) {
    if (!swapRef || !swapExercise || !persistence.swap || swapPending) return
    setSwapPending(true)
    setSwapError(null)
    try {
      const replacement = await persistence.swap({
        workoutLogId,
        prescriptionRef: swapRef,
        expectedExerciseId: swapExercise.exercise.id,
        replacementExerciseId: exerciseId,
      })
      if (useSessionStore.getState().workoutLogId !== workoutLogId) return
      replaceExercise(swapRef, replacement)
      if (holdDraft?.setKey === setKey(swapRef, 1)) setHoldDraft(null)
      setSwapRef(null)
    } catch (error) {
      setSwapError(
        error instanceof Error
          ? error.message
          : "Could not save the replacement."
      )
    } finally {
      setSwapPending(false)
    }
  }

  const timedTarget =
    currentExercise.prescription.target?.kind === "duration"
      ? currentExercise.prescription.target
      : undefined
  const setControls = {
    inputWeight: displayWeight(inputWeight, units),
    inputReps,
    inputRir,
    isSubmitting,
    errorMessage: setSyncError ?? timerError,
    onBack: handleBack,
    onWeightChange: (weight: number) => setInputWeight(toKg(weight, units)),
    onRepsChange: setInputReps,
    onRirChange: setInputRir,
    onComplete: handleCommitSet,
  }

  function handleHoldUpdate(timer: HoldTimer) {
    const draft = {
      setKey: activeKey,
      exerciseId: currentExercise.exercise.id,
      timer,
    }
    setHoldDraft(draft)
    void persistence
      .updateHold?.(workoutLogId, draft)
      .then(() => setTimerError(null))
      .catch(() =>
        setTimerError("Could not save the hold timer on this device.")
      )
  }

  if (phase === "session_complete") {
    return (
      <main className="workout-execution workout-shell grid place-items-center px-4 py-8 text-center">
        <div className="workout-card flex w-full max-w-md flex-col items-center gap-4 p-6">
          <div className="bg-mint/15 flex size-16 items-center justify-center rounded-full">
            <svg
              className="text-mint size-8"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M5 13l4 4L19 7"
              />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-white">Session Complete!</h1>
          <p
            role={completionError || hasFailedSets ? "alert" : "status"}
            className="text-sm text-zinc-300"
          >
            {sessionCompleteStatusText}
          </p>
          {!allSetsSaved && hasFailedSets && (
            <button
              type="button"
              onClick={() => {
                void retryUnsyncedSets({ onPersist: persistSet })
              }}
              disabled={isSubmitting}
              className="workout-primary"
            >
              {isSubmitting ? "Retrying set sync..." : "Retry set sync"}
            </button>
          )}
          {completionError && (
            <button
              type="button"
              onClick={() => void retryCompletion()}
              className="workout-primary"
            >
              Retry completion
            </button>
          )}
        </div>
      </main>
    )
  }

  return (
    <div className="workout-execution workout-shell flex flex-col">
      <div className="workout-frame mx-auto flex flex-1 flex-col">
        <SessionHeader
          title={programName ?? title}
          currentExerciseIndex={currentExerciseIndex}
          totalExercises={exercises.length}
          elapsedSeconds={elapsedSeconds}
          totalVolumeKg={Math.round(displayWeight(totalVolumeKg, units))}
          units={units}
          step={step.block ? step : undefined}
          timed={timedTarget !== undefined}
        />

        {phase === "active_set" &&
          !swapExercise &&
          optionsFor(currentExercise).length > 0 && (
            <button
              type="button"
              className="workout-control mt-3 min-h-11 self-start px-3 text-sm"
              onClick={() => openSwap(currentExercise.prescription.ref)}
            >
              Swap exercise
            </button>
          )}

        {swapExercise ? (
          <WorkoutSwapPicker
            current={swapExercise}
            options={optionsFor(swapExercise)}
            pending={swapPending}
            error={swapError}
            onSwap={(id) => void handleSwap(id)}
            onBack={() => setSwapRef(null)}
          />
        ) : phase === "active_set" ? (
          timedTarget ? (
            <TimedHoldView
              key={activeViewKey}
              step={step}
              next={next}
              exercises={exercises}
              exercise={currentExercise}
              units={units}
              target={timedTarget}
              initialTimer={
                savedHold?.setKey === activeKey &&
                (!savedHold.exerciseId ||
                  savedHold.exerciseId === currentExercise.exercise.id)
                  ? savedHold.timer
                  : undefined
              }
              isSubmitting={isSubmitting}
              errorMessage={setSyncError ?? timerError}
              onBack={handleBack}
              onUpdate={handleHoldUpdate}
              onCommit={handleCommitHold}
            />
          ) : step.block ? (
            <StructuredSetView
              key={activeViewKey}
              step={step}
              next={next}
              exercises={exercises}
              loggedSets={loggedSets}
              units={units}
              {...setControls}
            />
          ) : (
            <SetDetailView
              key={activeViewKey}
              exercise={currentExercise}
              setNumber={currentSetNumber}
              totalSets={currentExercise.prescription.sets}
              exerciseIndex={currentExerciseIndex}
              totalExercises={exercises.length}
              units={units}
              {...setControls}
            />
          )
        ) : step.block || timedTarget ? (
          <StructuredRecoveryView
            step={step}
            next={next}
            following={sequence[currentStepIndex + 2]}
            exercises={exercises}
            units={units}
            loggedSets={loggedSets}
            secondsRemaining={restSecondsRemaining}
            secondsTotal={restSecondsTotal}
            errorMessage={timerError}
            onAdjust={handleAdjustRest}
            onSkip={handleSkipRest}
          />
        ) : (
          <ExecutionView
            units={units}
            exercises={exercises}
            currentExerciseIndex={currentExerciseIndex}
            currentSetNumber={currentSetNumber}
            restSecondsRemaining={restSecondsRemaining}
            restSecondsTotal={restSecondsTotal}
            loggedSets={loggedSets}
            errorMessage={timerError}
            onLogSet={handleSkipRest}
            onAdjustTimer={handleAdjustRest}
            onSkipRest={handleSkipRest}
          />
        )}
      </div>
    </div>
  )
}
