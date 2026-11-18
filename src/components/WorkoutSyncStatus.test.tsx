import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "../test/utils"
import { WorkoutSyncMessage } from "./WorkoutSyncStatus"

describe("WorkoutSyncMessage", () => {
  it("does not offer a retry when synced or storage is unavailable", () => {
    const { rerender } = render(
      <WorkoutSyncMessage
        status="synced"
        updateWaiting={false}
        onRetry={vi.fn()}
      />
    )
    expect(screen.getByText("All workouts synced.")).toBeInTheDocument()
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
    rerender(
      <WorkoutSyncMessage
        status="unavailable"
        updateWaiting={false}
        onRetry={vi.fn()}
      />
    )
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
  })

  it("offers a retry for pending and conflict states and shows progress", () => {
    const onRetry = vi.fn()
    const { rerender } = render(
      <WorkoutSyncMessage
        status="pending"
        updateWaiting={false}
        onRetry={onRetry}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: "Retry sync" }))
    expect(onRetry).toHaveBeenCalledOnce()
    rerender(
      <WorkoutSyncMessage
        status="conflict"
        updateWaiting={false}
        onRetry={onRetry}
        retrying
      />
    )
    expect(screen.getByRole("button", { name: "Syncing…" })).toBeDisabled()
  })
})
