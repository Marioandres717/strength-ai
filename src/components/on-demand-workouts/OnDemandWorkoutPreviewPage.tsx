import { useEffect, useState } from "react"
import { useNavigate } from "@tanstack/react-router"
import type { OnDemandWorkoutPreview } from "../../types/on-demand-workout"
import {
  cacheDefinition,
  deleteWorkoutLocally,
  startLocalWorkout,
  unfinishedRun,
} from "../../lib/workoutPersistence"
import { editOnDemandWorkoutFn } from "../../functions/editOnDemandWorkout"
import { OfflineWorkoutAvailability } from "../OfflineWorkoutAvailability"
import { OnDemandWorkoutPreviewView } from "./OnDemandWorkoutPreviewView"

export function OnDemandWorkoutPreviewPage({
  data,
}: {
  data: OnDemandWorkoutPreview
}) {
  const [editedPreview, setEditedPreview] = useState<{
    source: OnDemandWorkoutPreview
    result: OnDemandWorkoutPreview
  }>()
  const preview = editedPreview?.source === data ? editedPreview.result : data
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [resume, setResume] = useState<string | undefined>()
  const [online, setOnline] = useState(() => navigator.onLine)
  const navigate = useNavigate()

  useEffect(() => {
    let active = true
    void unfinishedRun(data.id)
      .then((id) => {
        if (active) setResume(id)
      })
      .catch(() => {
        if (active) setResume(undefined)
      })
    return () => {
      active = false
    }
  }, [data.id])

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener("online", update)
    window.addEventListener("offline", update)
    return () => {
      window.removeEventListener("online", update)
      window.removeEventListener("offline", update)
    }
  }, [])

  async function edit(id: string, replacement?: string) {
    setBusy(true)
    setError("")
    try {
      const result = await editOnDemandWorkoutFn({
        data: {
          onDemandWorkoutId: preview.id,
          expectedRevisionId: preview.revisionId,
          action: replacement
            ? {
                kind: "swap",
                onDemandWorkoutExerciseId: id,
                replacementExerciseId: replacement,
              }
            : { kind: "remove", onDemandWorkoutExerciseId: id },
        },
      })
      setEditedPreview({ source: data, result: result.preview })
      if (result.status === "conflict")
        setError(
          "This workout changed on another device. The latest version is now shown."
        )
      await cacheDefinition(result.preview).catch(() =>
        setError((message) =>
          [
            message,
            "Device storage could not cache this revision for offline use.",
          ]
            .filter(Boolean)
            .join(" ")
        )
      )
    } catch {
      setError("Could not save the edit. Connect to the server and try again.")
    } finally {
      setBusy(false)
    }
  }

  async function start() {
    setBusy(true)
    setError("")
    try {
      const id = await startLocalWorkout(preview)
      await navigate({ to: "/workout/$id", params: { id } })
    } catch {
      setError(
        "Could not save the workout on this device. Start again after checking device storage."
      )
      setBusy(false)
    }
  }

  async function removeWorkout() {
    setBusy(true)
    setError("")
    try {
      await deleteWorkoutLocally(preview.id)
      await navigate({ to: "/on-demand-workouts" })
    } catch {
      setError("Could not save the deletion on this device.")
      setBusy(false)
    }
  }

  return (
    <OnDemandWorkoutPreviewView
      preview={preview}
      online={online}
      resume={resume}
      busy={busy}
      error={error}
      offlineAvailability={
        <OfflineWorkoutAvailability key={preview.id} id={preview.id} />
      }
      onEdit={(id, replacement) => void edit(id, replacement)}
      onStart={() => void start()}
      onDelete={() => void removeWorkout()}
    />
  )
}
