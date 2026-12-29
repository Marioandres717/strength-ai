import type { getOnDemandWorkoutDefaultsFn } from "../../functions/getOnDemandWorkoutDefaults"
import { useEffect, useRef, useState } from "react"
import { OnDemandRequestStatus } from "./OnDemandRequestStatus"
import { OnDemandWorkoutGenerator } from "./OnDemandWorkoutGenerator"
import { Alert, AlertTitle, AlertDescription } from "../ui/alert"
import { generateOnDemandWorkoutFn } from "../../functions/generateOnDemandWorkout"
import { getOnDemandWorkoutGenerationFn } from "../../functions/getOnDemandWorkoutGeneration"
import { retryOnDemandWorkoutSaveFn } from "../../functions/retryOnDemandWorkoutSave"
import { listOnDemandWorkoutGenerationsFn } from "../../functions/listOnDemandWorkoutGenerations"
import {
  cacheDefinition,
  retainGenerationRequest,
} from "../../lib/workoutPersistence"
import type {
  GenerationResult,
  GenerationRequestSummary,
  GenerateOnDemandWorkoutInput,
} from "../../types/on-demand-workout"
import type { WorkoutEffort } from "../../types/workout-blocks"

export function OnDemandWorkoutGeneratePage({
  regenerateFromId,
  defaults,
  initialPrompt,
  initialEffort,
}: {
  defaults?: Awaited<ReturnType<typeof getOnDemandWorkoutDefaultsFn>>
  initialPrompt?: string
  initialEffort?: WorkoutEffort
  regenerateFromId?: string
}) {
  const [result, setResult] = useState<GenerationResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [recent, setRecent] = useState<GenerationRequestSummary[]>([])
  const [checking, setChecking] = useState(false)
  const [checkingRequestId, setCheckingRequestId] = useState<string | null>(
    null
  )
  const [statusMessage, setStatusMessage] = useState("")
  const resultRef = useRef<HTMLElement>(null)

  async function refreshRecent() {
    try {
      setRecent(await listOnDemandWorkoutGenerationsFn({ data: {} }))
    } catch {
      setError(
        "Could not load recent requests. Check your connection and try again."
      )
    }
  }

  async function checkRequest(requestId: string, showResult = false) {
    setChecking(true)
    setCheckingRequestId(requestId)
    setStatusMessage("Checking request status…")
    setError("")
    try {
      const next = await getOnDemandWorkoutGenerationFn({ data: { requestId } })
      await accept(next)
      setStatusMessage("Request status checked.")
      await refreshRecent()
      if (showResult)
        requestAnimationFrame(() =>
          resultRef.current?.scrollIntoView({
            block: "start",
            behavior: "smooth",
          })
        )
    } catch {
      setStatusMessage("")
      setError(
        "Could not check this request. Check your connection and try again."
      )
    } finally {
      setChecking(false)
      setCheckingRequestId(null)
    }
  }
  async function retrySave(requestId: string) {
    try {
      const next = await retryOnDemandWorkoutSaveFn({ data: { requestId } })
      await accept(next)
      await refreshRecent()
    } catch {
      setError("Save is still pending. Retry when the server is available.")
    }
  }
  async function accept(next: GenerationResult) {
    setResult(next)
    if (next.status === "saved" && next.preview)
      await cacheDefinition(next.preview).catch(() =>
        setError(
          "Workout saved on the server. Device storage could not cache it for offline use."
        )
      )
    setBusy(next.status === "in_progress")
  }
  useEffect(() => {
    void refreshRecent()
    const id = localStorage.getItem("on-demand-generation-request")
    if (id)
      void getOnDemandWorkoutGenerationFn({ data: { requestId: id } })
        .then(accept)
        .catch(() =>
          setError(
            "Could not check the last request. Connect and check recent requests before generating again."
          )
        )
  }, [])
  useEffect(() => {
    if (result?.status !== "in_progress" || checking) return
    let active = true
    const timer = setInterval(() => {
      void getOnDemandWorkoutGenerationFn({
        data: { requestId: result.requestId },
      })
        .then(async (next) => {
          if (!active) return
          await accept(next)
          if (next.status !== "in_progress") await refreshRecent()
        })
        .catch(() => {
          if (active)
            setError(
              "Connection lost. This request may still be running; check its status before starting another."
            )
        })
    }, 3000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [result, checking])
  async function generate(
    workout: Omit<GenerateOnDemandWorkoutInput, "requestId">
  ) {
    if (!navigator.onLine) {
      setError(
        "Connect to generate a workout. Generation is never queued offline."
      )
      return
    }
    setBusy(true)
    setError("")
    setStatusMessage("")
    const input: GenerateOnDemandWorkoutInput = {
      requestId: crypto.randomUUID(),
      ...workout,
    }
    try {
      await retainGenerationRequest(input)
      localStorage.setItem("on-demand-generation-request", input.requestId)
      const next = await generateOnDemandWorkoutFn({ data: input })
      await accept(next)
      await refreshRecent()
      await retainGenerationRequest(input, next).catch(() =>
        setError(
          "The server retained this result. Device storage could not update its recovery record."
        )
      )
    } catch {
      setError(
        "The response was lost. Check this request before generating again."
      )
      setResult({ status: "unknown", requestId: input.requestId })
      setBusy(false)
    }
  }
  return (
    <OnDemandWorkoutGenerator
      defaults={defaults}
      initialPrompt={initialPrompt}
      initialEffort={initialEffort}
      regenerateFromId={regenerateFromId}
      busy={busy}
      checking={checking}
      onGenerate={(workout) => void generate(workout)}
    >
      {error && (
        <Alert variant="destructive">
          <AlertTitle>Check request status</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <OnDemandRequestStatus
        result={result}
        recent={recent}
        checking={checking}
        checkingRequestId={checkingRequestId}
        busy={busy}
        statusMessage={statusMessage}
        resultRef={resultRef}
        onCheck={(requestId) => void checkRequest(requestId)}
        onSelect={(requestId) => void checkRequest(requestId, true)}
        onRetry={(requestId) => void retrySave(requestId)}
      />
    </OnDemandWorkoutGenerator>
  )
}
