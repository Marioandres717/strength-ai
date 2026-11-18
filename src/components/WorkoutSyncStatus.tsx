import { useEffect, useState } from "react"
import { repositoryAll } from "../lib/offline/workoutRepository"
import type { OutboxEntry } from "../lib/workoutPersistence"
import { retryWorkoutSync } from "../lib/offline/workoutSync"

type SyncStatus = "synced" | "pending" | "conflict" | "unavailable"

const statusMessages: Record<SyncStatus, string> = {
  synced: "All workouts synced.",
  pending: "Saved on this device; sync pending.",
  conflict:
    "Sync needs attention. Check this device's clock and retry; your workout is retained.",
  unavailable: "Device storage is unavailable. Sets cannot be saved.",
}

export function WorkoutSyncStatus() {
  const [status, setStatus] = useState<SyncStatus | null>(null)
  const [updateWaiting, setUpdateWaiting] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [retryFailed, setRetryFailed] = useState(false)
  useEffect(() => {
    const update = () => setUpdateWaiting(true)
    window.addEventListener("strength-update-waiting", update)
    return () => window.removeEventListener("strength-update-waiting", update)
  }, [])
  useEffect(() => {
    const update = () => {
      void repositoryAll<OutboxEntry>("outbox")
        .then((entries) =>
          setStatus(
            entries.some((e) => e.conflict)
              ? "conflict"
              : entries.length
                ? "pending"
                : "synced"
          )
        )
        .catch(() => setStatus("unavailable"))
    }
    update()
    window.addEventListener("strength-sync-status", update)
    window.addEventListener("strength-workout-change", update)
    return () => {
      window.removeEventListener("strength-sync-status", update)
      window.removeEventListener("strength-workout-change", update)
    }
  }, [])
  if (!status && !updateWaiting) return null

  return (
    <WorkoutSyncMessage
      status={status}
      updateWaiting={updateWaiting}
      retrying={retrying}
      retryFailed={retryFailed}
      onRetry={() => {
        setRetrying(true)
        setRetryFailed(false)
        void retryWorkoutSync()
          .catch(() => setRetryFailed(true))
          .finally(() => setRetrying(false))
      }}
    />
  )
}

export function WorkoutSyncMessage({
  status,
  updateWaiting,
  retrying = false,
  retryFailed = false,
  onRetry,
}: {
  status: SyncStatus | null
  updateWaiting: boolean
  retrying?: boolean
  retryFailed?: boolean
  onRetry: () => void
}) {
  return (
    <div className="border-border bg-surface border-b" role="status">
      <div className="text-muted mx-auto flex max-w-md items-center justify-between gap-3 px-5 py-2 text-xs">
        <span>
          {status ? statusMessages[status] : ""}
          {retryFailed ? " Could not retry sync. Please try again." : ""}
          {updateWaiting
            ? " Update ready. Finish your workout, sync, then close all app tabs to update."
            : ""}
        </span>
        {(status === "pending" || status === "conflict") && (
          <button
            type="button"
            className="min-h-11 shrink-0 underline disabled:opacity-60"
            onClick={onRetry}
            disabled={retrying}
          >
            {retrying ? "Syncing…" : "Retry sync"}
          </button>
        )}
      </div>
    </div>
  )
}
