import {
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  Clock3,
  Dumbbell,
  Sparkles,
} from "lucide-react"
import type { PlanDataState, PlanSession } from "../functions/getPlanData"
import { formatWeight } from "../lib/weightUnits"
import type { WeightUnit } from "../lib/weightUnits"
import { FOCUS_LABELS } from "./dashboard/NextSessionCard"
import { Button } from "./ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs"
import { useState } from "react"
import "./dashboard/program.css"

interface PlanPageProps {
  data: Extract<PlanDataState, { kind: "active" }>
}

export function PlanPage({ data }: PlanPageProps) {
  const { profile, program, currentWeek, sessionsByWeek } = data
  const weeks = Array.from(
    { length: program.weeksTotal },
    (_, index) => index + 1
  )

  return (
    <main className="program-page">
      <div className="program-column grid gap-5">
        <header className="flex items-center gap-3 border-b border-(--program-line) pb-3">
          <a
            href="/"
            aria-label="Back to Today"
            className="program-card grid size-11 shrink-0 place-items-center hover:border-(--program-accent)/50"
          >
            <ArrowLeft aria-hidden="true" className="size-5" />
          </a>
          <p className="text-lg font-extrabold tracking-tight">
            Active Program
          </p>
        </header>

        <div>
          <h1 className="text-3xl leading-tight font-extrabold tracking-tight">
            {program.name}
          </h1>
          <ul
            aria-label="Program overview"
            className="mt-3 flex flex-wrap gap-1.5 text-xs font-semibold text-(--program-muted)"
          >
            <li className="program-card inline-flex items-center gap-1.5 px-2.5 py-1.5">
              <CalendarDays
                aria-hidden="true"
                className="size-3.5 text-(--program-accent)"
              />
              Week {currentWeek} of {program.weeksTotal}
            </li>
            <li className="program-card inline-flex items-center gap-1.5 px-2.5 py-1.5">
              <Dumbbell
                aria-hidden="true"
                className="size-3.5 text-(--program-accent)"
              />
              {program.sessionsPerWeek}{" "}
              {program.sessionsPerWeek === 1 ? "session" : "sessions"} / week
            </li>
            <li className="program-card inline-flex items-center gap-1.5 px-2.5 py-1.5">
              <Clock3
                aria-hidden="true"
                className="size-3.5 text-(--program-accent)"
              />
              ~{profile.sessionLengthMin} min
            </li>
          </ul>
        </div>

        <details
          data-testid="plan-rationale"
          open
          className="program-card program-rationale group"
        >
          <summary className="program-label flex min-h-11 cursor-pointer list-none items-center gap-2.5 rounded-xl px-4 py-3 text-(--program-accent)">
            <span className="grid size-7 place-items-center rounded-lg bg-(--program-accent)/15">
              <Sparkles aria-hidden="true" className="size-4" />
            </span>
            AI Program Rationale
            <ChevronDown
              aria-hidden="true"
              className="ml-auto size-4 group-open:rotate-180"
            />
          </summary>
          <p className="px-4 pb-4 text-sm leading-relaxed text-(--program-muted)">
            {program.aiRationale}
          </p>
        </details>

        <Tabs defaultValue={String(currentWeek)} className="gap-3">
          <h2 className="program-label">Training Timeline</h2>
          <TabsList
            aria-label="Program week"
            className="flex min-h-14 w-full justify-start gap-1.5 overflow-x-auto rounded-xl bg-(--program-surface) p-1.5"
          >
            {weeks.map((week) => (
              <TabsTrigger
                key={week}
                value={String(week)}
                aria-label={`Week ${week}`}
                aria-current={week === currentWeek ? "true" : undefined}
                className="flex h-11 min-w-13 flex-col gap-0 rounded-lg bg-(--program-card) text-(--program-muted) hover:text-white data-[state=active]:border-transparent data-[state=active]:bg-(--program-accent) data-[state=active]:font-extrabold data-[state=active]:text-(--program-ink)"
              >
                W{week}
                {week === currentWeek && (
                  <span className="text-[0.625rem] font-bold uppercase">
                    Current
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
          {weeks.map((week) => {
            const sessions = sessionsByWeek[week] ?? []
            return (
              <TabsContent
                key={week}
                value={String(week)}
                className="mt-2 min-w-0"
              >
                <section aria-labelledby={`plan-week-${week}`}>
                  <h2
                    id={`plan-week-${week}`}
                    className="text-xl font-extrabold tracking-tight"
                  >
                    Week {week}
                  </h2>
                  {sessions.length > 0 ? (
                    <>
                      <p className="mb-3 text-sm text-(--program-muted)">
                        {sessions.length}{" "}
                        {sessions.length === 1 ? "session" : "sessions"} ·{" "}
                        {weekFocus(sessions)} focus
                      </p>
                      <ul className="grid gap-3">
                        {sessions.map((session) => (
                          <li key={session.template.id}>
                            <SessionCard
                              session={session}
                              sessionLengthMin={profile.sessionLengthMin}
                              units={profile.units}
                            />
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <p className="program-card mt-3 p-4 text-sm text-(--program-muted)">
                      No sessions are scheduled for this week.
                    </p>
                  )}
                </section>
              </TabsContent>
            )
          })}
        </Tabs>
      </div>
    </main>
  )
}

function SessionCard({
  session,
  sessionLengthMin,
  units,
}: {
  session: PlanSession
  sessionLengthMin: number
  units: WeightUnit
}) {
  const [expanded, setExpanded] = useState(false)
  const { template, exercises } = session
  const visibleExercises = expanded ? exercises : exercises.slice(0, 3)
  const remaining = exercises.length - visibleExercises.length

  return (
    <article className="program-card grid gap-3 p-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="program-label text-(--program-accent)">
            {FOCUS_LABELS[template.focus] ?? template.focus}
          </p>
          <h3 className="mt-1 text-base font-extrabold">{template.dayLabel}</h3>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-(--program-raised) px-2.5 py-1 text-xs font-bold text-(--program-muted)">
          <Clock3 aria-hidden="true" className="size-3.5" />~{sessionLengthMin}{" "}
          min
        </span>
      </header>
      {visibleExercises.length > 0 && (
        <ul className="divide-y divide-(--program-line) rounded-lg border border-(--program-line) bg-(--program-surface)">
          {visibleExercises.map(({ exercise, planned }) => (
            <li key={planned.id} className="grid gap-1 px-3 py-2.5">
              <h4 className="text-sm font-bold">{exercise.name}</h4>
              {expanded ? (
                <>
                  <p className="text-xs text-(--program-muted)">
                    {planned.sets} × {planned.repRange} ·{" "}
                    {formatWeight(planned.loadKg, units)} · {planned.rirTarget}{" "}
                    RIR
                  </p>
                  <p className="text-xs text-(--program-muted)">
                    Rest {formatRest(planned.restSeconds)}
                  </p>
                  {planned.coachNote && (
                    <details
                      data-testid={`coach-note-${planned.id}`}
                      className="mt-1"
                    >
                      <summary className="cursor-pointer text-sm font-semibold text-(--program-accent)">
                        Coach note
                      </summary>
                      <p className="mt-2 text-sm leading-relaxed text-(--program-muted)">
                        {planned.coachNote}
                      </p>
                    </details>
                  )}
                </>
              ) : (
                <p className="font-mono text-xs text-(--program-muted) tabular-nums">
                  {planned.sets} × {planned.repRange} @{" "}
                  {formatWeight(planned.loadKg, units)}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {remaining > 0 && (
        <p className="text-xs text-(--program-muted)">+{remaining} more</p>
      )}
      {exercises.length > 0 && (
        <Button
          type="button"
          variant="outline"
          className="min-h-11 justify-self-end"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Hide session" : "View session"}
          <ChevronDown
            aria-hidden="true"
            data-icon="inline-end"
            className={expanded ? "rotate-180" : undefined}
          />
        </Button>
      )}
    </article>
  )
}

function weekFocus(sessions: PlanSession[]) {
  const focuses = new Set(sessions.map((session) => session.template.focus))
  if (focuses.size !== 1) return "Mixed"
  const [focus] = focuses
  return FOCUS_LABELS[focus] ?? focus
}

function formatRest(restSeconds: number) {
  const minutes = Math.floor(restSeconds / 60)
  const seconds = restSeconds % 60
  return `${minutes}:${seconds.toString().padStart(2, "0")}`
}
