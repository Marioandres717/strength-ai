import type { RefObject } from "react"
import { Link } from "@tanstack/react-router"
import { Button } from "../ui/button"
import type {
  GenerationRequestSummary,
  GenerationResult,
} from "../../types/on-demand-workout"

export function OnDemandRequestStatus({
  result,
  recent,
  checking,
  checkingRequestId,
  busy,
  statusMessage,
  resultRef,
  onCheck,
  onSelect,
  onRetry,
}: {
  result: GenerationResult | null
  recent: GenerationRequestSummary[]
  checking: boolean
  checkingRequestId?: string | null
  busy: boolean
  statusMessage: string
  resultRef?: RefObject<HTMLElement | null>
  onCheck: (requestId: string) => void
  onSelect: (requestId: string) => void
  onRetry: (requestId: string) => void
}) {
  const selectedRequest = recent.find(
    (item) => item.requestId === result?.requestId
  )
  return (
    <>
      {result && (
        <section
          ref={resultRef}
          aria-label="Request details"
          className="generator-panel generator-status flex flex-col gap-3"
        >
          <h2 className="font-semibold">Request details</h2>
          {selectedRequest && (
            <p className="text-muted text-sm">
              {selectedRequest.promptExcerpt} ·{" "}
              {new Date(selectedRequest.createdAt).toLocaleString()}
            </p>
          )}
          <p role="status" className="text-muted text-sm">
            {statusMessage}
          </p>
          {result.status === "in_progress" && (
            <p>
              Generating one workout. You can return later; the result will be
              saved.
            </p>
          )}
          {result.status === "saved" && (
            <>
              <p>Workout saved.</p>
              {result.preview ? (
                <Button asChild>
                  <Link
                    to="/on-demand-workouts/$id"
                    params={{ id: result.onDemandWorkoutId }}
                  >
                    Preview workout
                  </Link>
                </Button>
              ) : (
                <p>This saved workout has since been deleted.</p>
              )}
            </>
          )}
          {result.status === "failed" && (
            <p role="alert">
              {result.reason}{" "}
              {result.attemptConsumed
                ? "This attempt counts toward the daily allowance."
                : "No generation attempt was used."}
              {result.resetsAt
                ? ` Resets ${new Date(result.resetsAt).toLocaleString()}.`
                : ""}
            </p>
          )}
          {result.status === "unknown" && (
            <p>
              The provider outcome cannot be confirmed. This request will not be
              sent again automatically.
            </p>
          )}
          {result.status === "save_pending" && (
            <>
              <p>
                Your output is retained on the server; saving to the library is
                pending.
              </p>
              <Button
                variant="outline"
                onClick={() => onRetry(result.requestId)}
              >
                Retry save without generating
              </Button>
            </>
          )}
          <Button
            variant="outline"
            disabled={checking || (busy && result.status !== "in_progress")}
            onClick={() => onCheck(result.requestId)}
          >
            {checking ? "Checking status…" : "Check request status"}
          </Button>
        </section>
      )}
      {recent.length > 0 && (
        <section className="generator-panel generator-status flex flex-col gap-3">
          <h2 className="font-semibold">Recent requests</h2>
          {recent.map((r) => (
            <Button
              key={r.requestId}
              variant="outline"
              className="h-auto min-h-11 justify-start text-left whitespace-normal"
              disabled={checking || busy}
              aria-pressed={r.requestId === result?.requestId}
              onClick={() => onSelect(r.requestId)}
            >
              {r.promptExcerpt} ·{" "}
              {checkingRequestId === r.requestId ? "checking…" : r.status}
            </Button>
          ))}
        </section>
      )}
    </>
  )
}
