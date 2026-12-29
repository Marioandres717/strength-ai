import { useState } from "react"
import type { ComponentType } from "react"
import { Link } from "@tanstack/react-router"
import {
  ArrowRight,
  Clock3,
  Dumbbell,
  Layers,
  Plus,
  Search,
} from "lucide-react"
import { Button } from "../ui/button"
import { Input } from "../ui/input"
import { OfflineWorkoutAvailability } from "../OfflineWorkoutAvailability"
import { loadLibrary } from "../../lib/workoutPersistence"
import type { OnDemandWorkoutLibraryPage as Library } from "../../types/on-demand-workout"
import type { WorkoutEffort } from "../../types/workout-blocks"
import { effortLabel, effortOptions } from "./workoutEffortOptions"
import "./onDemandWorkoutLibrary.css"

type Cursor = NonNullable<Library["nextCursor"]>
type LibraryItem = Library["items"][number]
type EffortFilter = WorkoutEffort | "all"

const effortFilters = [
  { value: "all", label: "All" },
  ...effortOptions,
] as const

interface LibraryProps {
  data: Library
  loadMore?: (cursor: Cursor) => Promise<Library>
  OfflineStatus?: ComponentType<{ id: string; variant: "library" }>
}

function initialPagination(data: Library) {
  return { source: data, page: data, pending: false, failed: false }
}

function matches(
  item: LibraryItem,
  effort: EffortFilter,
  query: string
): boolean {
  return (
    (effort === "all" || item.effort === effort) &&
    [item.title, item.promptExcerpt].some((text) =>
      text.toLowerCase().includes(query)
    )
  )
}

function mergePages(current: Library, next: Library): Library {
  const items = new Map(current.items.map((item) => [item.id, item]))
  for (const item of next.items) items.set(item.id, item)
  for (const id of next.tombstoneIds) items.delete(id)
  return { ...next, items: Array.from(items.values()) }
}

function structureSummary(item: LibraryItem): string {
  if (!item.blocks?.length) return "Straight sets"
  const supersets = item.blocks.filter(
    ({ format }) => format === "superset"
  ).length
  const circuits = item.blocks.filter(
    ({ format }) => format === "circuit"
  ).length
  const finishers = item.blocks.filter(
    ({ purpose }) => purpose === "finisher"
  ).length
  return (
    [
      supersets > 0 &&
        `${supersets} ${supersets === 1 ? "superset" : "supersets"}`,
      circuits > 0 && `${circuits} ${circuits === 1 ? "circuit" : "circuits"}`,
      finishers > 0 &&
        `${finishers} ${finishers === 1 ? "finisher" : "finishers"}`,
    ]
      .filter(Boolean)
      .join(" · ") || "Straight sets"
  )
}

export function OnDemandWorkoutLibraryPage({
  data,
  loadMore = loadLibrary,
  OfflineStatus = OfflineWorkoutAvailability,
}: LibraryProps) {
  const [pagination, setPagination] = useState(() => initialPagination(data))
  const [effort, setEffort] = useState<EffortFilter>("all")
  const [search, setSearch] = useState("")
  if (pagination.source !== data) setPagination(initialPagination(data))
  const { page, pending, failed } = pagination
  const query = search.trim().toLowerCase()
  const filtered = effort !== "all" || query.length > 0
  const visible = page.items.filter((item) => matches(item, effort, query))

  async function handleLoadMore() {
    if (!page.nextCursor || pending) return

    setPagination({ ...pagination, pending: true, failed: false })
    try {
      let cursor: Cursor | null = page.nextCursor
      while (cursor) {
        const next = await loadMore(cursor)
        setPagination((current) =>
          current.source === data
            ? { ...current, page: mergePages(current.page, next) }
            : current
        )
        if (
          !filtered ||
          next.items.some((item) => matches(item, effort, query))
        )
          break
        cursor = next.nextCursor
      }
      setPagination((current) =>
        current.source === data ? { ...current, pending: false } : current
      )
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
        <header className="flex flex-col gap-3">
          <h1 className="text-[1.75rem]/tight font-bold tracking-tight">
            On-demand workouts
          </h1>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="library-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            />
            <Input
              type="search"
              aria-label="Search workouts"
              placeholder="Search workouts"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="library-search min-h-12 rounded-xl pl-9"
            />
          </div>
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Filter by effort"
          >
            {effortFilters.map(({ value, label }) => (
              <Button
                key={value}
                type="button"
                variant="outline"
                className="library-filter min-h-11 rounded-full px-3 text-xs"
                aria-pressed={effort === value}
                onClick={() => setEffort(value)}
              >
                {label}
              </Button>
            ))}
          </div>
        </header>

        {visible.length === 0 ? (
          <section
            aria-labelledby="library-empty"
            className="library-card library-empty"
          >
            <div className="library-empty-icon">
              <Dumbbell aria-hidden="true" className="size-6" />
            </div>
            <h2 id="library-empty" className="text-xl font-bold">
              {filtered ? "No matching workouts" : "No saved workouts yet"}
            </h2>
            <p className="library-muted max-w-[17.5rem] text-sm text-pretty">
              {filtered
                ? page.nextCursor
                  ? "Search older workouts or change your filters."
                  : "Try a different effort or search term."
                : "Your generated workouts are saved here automatically."}
            </p>
          </section>
        ) : (
          <section aria-label="Saved workouts" className="flex flex-col gap-4">
            {visible.map((item) => (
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
                    {item.effort && (
                      <span
                        className="library-effort shrink-0"
                        data-effort={item.effort}
                      >
                        {effortLabel(item.effort)}
                      </span>
                    )}
                  </div>
                  <div className="library-muted flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs/relaxed font-medium tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Clock3 className="size-3.5" aria-hidden="true" />
                      {Math.ceil(item.estimatedDurationSeconds / 60)} min
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Layers className="size-3.5" aria-hidden="true" />
                      {item.blocks?.length ?? 1}{" "}
                      {!item.blocks?.length || item.blocks.length === 1
                        ? "block"
                        : "blocks"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{structureSummary(item)}</span>
                  </div>
                  <div className="library-muted flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs/relaxed">
                    <time dateTime={item.createdAt} className="tabular-nums">
                      {new Date(item.createdAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </time>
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
                  : filtered
                    ? "Search older workouts"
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
        <div className="library-action-tray">
          <Button
            asChild
            size="lg"
            variant="mint"
            className="library-generate hover:bg-mint-bright w-full"
          >
            <Link to="/on-demand-workouts/new">
              <Plus aria-hidden="true" data-icon="inline-start" />
              New workout
            </Link>
          </Button>
        </div>
      </main>
    </div>
  )
}
