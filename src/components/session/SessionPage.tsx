import type { SessionRun } from "../../types/session"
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
} from "../../lib/workoutPersistence"
import type { SetCommit } from "../../lib/workoutPersistence"
import type { GetSessionDataResult } from "../../functions/getSessionData"

import { useSessionStore } from "../../stores/sessionStore"
import { displayWeight, toKg } from "../../lib/weightUnits"
import { ExecutionView } from "./ExecutionView"
import { SessionHeader } from "./SessionHeader"
import { SetDetailView } from "./SetDetailView"

export interface SessionPersistence {
  updateRest?: typeof saveRestDeadline
  prepare: (run: SessionRun) => Promise<SessionRun>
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
  const isCompletingRef = useRef(false)

  const {
    initSession,
    reset,
    phase,
    exercises,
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
    (sum: number, set) => sum + set.weightKg * set.reps,
    0
  )
  const units = loaderData.units

  const handleCommitSet = () => {
    setCompletionError(null)

    void commitSet({
      weightKg: inputWeight,
      reps: inputReps,
      rirActual: inputRir,
      onPersist: persistSet,
    })
  }

  if (exercises.length === 0) {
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

  if (phase === "session_complete") {
    return (
      <main className="workout-execution workout-shell grid place-items-center px-4 py-8 text-center">
        <div className="workout-card flex w-full max-w-md flex-col items-center gap-4 p-6">
          <div className="flex size-16 items-center justify-center rounded-full bg-(--workout-mint)/15">
            <svg
              className="size-8 text-(--workout-mint)"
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
        />

        {phase === "active_set" ? (
          <SetDetailView
            exercise={currentExercise}
            setNumber={currentSetNumber}
            totalSets={currentExercise.prescription.sets}
            exerciseIndex={currentExerciseIndex}
            totalExercises={exercises.length}
            inputWeight={displayWeight(inputWeight, units)}
            units={units}
            inputReps={inputReps}
            inputRir={inputRir}
            isSubmitting={isSubmitting}
            errorMessage={setSyncError ?? timerError}
            onBack={() => {
              void navigate({
                to:
                  "source" in loaderData &&
                  loaderData.source.kind === "on_demand_workout"
                    ? "/on-demand-workouts"
                    : "/",
              })
            }}
            onWeightChange={(weight) => setInputWeight(toKg(weight, units))}
            onRepsChange={setInputReps}
            onRirChange={setInputRir}
            onComplete={handleCommitSet}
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
            onLogSet={() => {
              skipRest()
              void persistence
                .updateRest?.(workoutLogId, null, 0)
                .catch(() => undefined)
            }}
            onAdjustTimer={(delta) => {
              adjustTimer(delta)
              const state = useSessionStore.getState()
              void persistence
                .updateRest?.(
                  workoutLogId,
                  state.restDeadline,
                  state.restSecondsTotal
                )
                .catch(() =>
                  setTimerError("Could not save the timer adjustment.")
                )
            }}
            onSkipRest={() => {
              skipRest()
              void persistence
                .updateRest?.(workoutLogId, null, 0)
                .catch(() =>
                  setTimerError("Could not save the timer adjustment.")
                )
            }}
          />
        )}
      </div>
    </div>
  )
}
