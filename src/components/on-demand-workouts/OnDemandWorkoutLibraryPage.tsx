import { useState } from "react"
import type { ComponentType } from "react"
import { Link } from "@tanstack/react-router"
import { ArrowRight, Dumbbell, Sparkles } from "lucide-react"
import { Button } from "../ui/button"
import { OfflineWorkoutAvailability } from "../OfflineWorkoutAvailability"
import { loadLibrary } from "../../lib/workoutPersistence"
import type { OnDemandWorkoutLibraryPage as Library } from "../../types/on-demand-workout"
import "./onDemandWorkoutLibrary.css"

type Cursor = NonNullable<Library["nextCursor"]>

interface LibraryProps {
  data: Library
  loadMore?: (cursor: Cursor) => Promise<Library>
  OfflineStatus?: ComponentType<{ id: string; variant: "library" }>
}

function initialPagination(data: Library) {
  return { source: data, page: data, pending: false, failed: false }
}

export function OnDemandWorkoutLibraryPage({
  data,
  loadMore = loadLibrary,
  OfflineStatus = OfflineWorkoutAvailability,
}: LibraryProps) {
  const [pagination, setPagination] = useState(() => initialPagination(data))
  if (pagination.source !== data) setPagination(initialPagination(data))
  const { page, pending, failed } = pagination

  async function handleLoadMore() {
    const cursor = page.nextCursor
    if (!cursor || pending) return

    setPagination({ ...pagination, pending: true, failed: false })
    try {
      const next = await loadMore(cursor)
      setPagination((current) => {
        if (current.source !== data) return current
        const items = new Map(current.page.items.map((item) => [item.id, item]))
        for (const item of next.items) items.set(item.id, item)
        for (const id of next.tombstoneIds) items.delete(id)
        return {
          ...current,
          page: { ...next, items: Array.from(items.values()) },
          pending: false,
        }
      })
    } catch {
      setPagination((current) =>
        current.source === data
          ? { ...current, pending: false, failed: true }
          : current
      )
    }
  }

  return (
    <div className="workout-library">
      <main className="library-content">
        <header className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <h1 className="text-[1.75rem]/tight font-bold tracking-tight">
              On-demand workouts
            </h1>
            <p className="library-muted text-sm text-pretty">
              Saved single sessions built around your equipment, focus, and time
              budget.
            </p>
          </div>
          <Button
            asChild
            size="lg"
            variant="mint"
            className="library-generate hover:bg-mint-bright"
          >
            <Link to="/on-demand-workouts/new">
              <Sparkles aria-hidden="true" className="size-5" />
              Generate workout
            </Link>
          </Button>
        </header>

        {page.items.length === 0 ? (
          <section
            aria-labelledby="library-empty"
            className="library-card library-empty"
          >
            <div className="library-empty-icon">
              <Dumbbell aria-hidden="true" className="size-6" />
            </div>
            <h2 id="library-empty" className="text-xl font-bold">
              No saved workouts yet
            </h2>
            <p className="library-muted max-w-[17.5rem] text-sm text-pretty">
              Your generated workouts are saved here automatically.
            </p>
          </section>
        ) : (
          <section aria-label="Saved workouts" className="flex flex-col gap-4">
            {page.items.map((item) => (
              <article key={item.id} className="library-card">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="min-w-0 text-xl/snug font-bold wrap-break-word">
                      <Link
                        to="/on-demand-workouts/$id"
                        params={{ id: item.id }}
                        className="hover:underline"
                      >
                        {item.title}
                      </Link>
                    </h2>
                    <time
                      dateTime={item.createdAt}
                      className="library-muted shrink-0 text-xs/5 font-medium tabular-nums"
                    >
                      {new Date(item.createdAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </time>
                  </div>
                  <div className="library-muted flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs/relaxed font-medium tabular-nums">
                    <span>
                      {Math.ceil(item.estimatedDurationSeconds / 60)} min
                      estimate
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{item.focus}</span>
                    <span aria-hidden="true">·</span>
                    <span className="library-completion">
                      {item.timesCompleted
                        ? `${item.timesCompleted} completed`
                        : "Not started"}
                    </span>
                  </div>
                </div>
                {item.promptExcerpt && (
                  <p className="library-excerpt">“{item.promptExcerpt}”</p>
                )}
                <div className="library-card-footer">
                  <OfflineStatus id={item.id} variant="library" />
                  <Link
                    to="/on-demand-workouts/$id"
                    params={{ id: item.id }}
                    className="library-preview"
                  >
                    View workout
                    <ArrowRight
                      aria-hidden="true"
                      className="size-[1.125rem]"
                    />
                  </Link>
                </div>
              </article>
            ))}
          </section>
        )}

        {page.nextCursor && (
          <div className="flex flex-col gap-2">
            <Button
              type="button"
              variant="outline"
              className="library-load-more"
              onClick={() => void handleLoadMore()}
              disabled={pending}
            >
              {pending
                ? "Loading workouts…"
                : failed
                  ? "Retry load more"
                  : "Load more"}
            </Button>
            <span role="status" className="sr-only">
              {pending ? "Loading more workouts" : ""}
            </span>
            {failed && (
              <p role="alert" className="library-error">
                Could not load more workouts.
              </p>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
