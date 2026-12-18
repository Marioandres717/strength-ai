import { ProgramDisclosure } from "./dashboard/ProgramDisclosure"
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
        <header className="border-edge-panel flex items-center gap-3 border-b pb-3">
          <a
            href="/"
            aria-label="Back to Today"
            className="program-card hover:border-mint/50 grid size-11 shrink-0 place-items-center"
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
            className="text-secondary-text mt-3 flex flex-wrap gap-1.5 text-xs font-semibold"
          >
            <li className="program-card inline-flex items-center gap-1.5 px-2.5 py-1.5">
              <CalendarDays aria-hidden="true" className="text-mint size-3.5" />
              Week {currentWeek} of {program.weeksTotal}
            </li>
            <li className="program-card inline-flex items-center gap-1.5 px-2.5 py-1.5">
              <Dumbbell aria-hidden="true" className="text-mint size-3.5" />
              {program.sessionsPerWeek}{" "}
              {program.sessionsPerWeek === 1 ? "session" : "sessions"} / week
            </li>
            <li className="program-card inline-flex items-center gap-1.5 px-2.5 py-1.5">
              <Clock3 aria-hidden="true" className="text-mint size-3.5" />~
              {profile.sessionLengthMin} min
            </li>
          </ul>
        </div>

        <ProgramDisclosure
          label="AI Program Rationale"
          icon={Sparkles}
          data-testid="plan-rationale"
          open
          accented
          className="program-rationale"
        >
          <p className="text-secondary-text px-4 pb-4 text-sm leading-relaxed">
            {program.aiRationale}
          </p>
        </ProgramDisclosure>

        <Tabs defaultValue={String(currentWeek)} className="gap-3">
          <h2 className="section-label">Training Timeline</h2>
          <TabsList
            aria-label="Program week"
            className="bg-panel flex min-h-14 w-full justify-start gap-1.5 overflow-x-auto rounded-xl p-1.5"
          >
            {weeks.map((week) => (
              <TabsTrigger
                key={week}
                value={String(week)}
                aria-label={`Week ${week}`}
                aria-current={week === currentWeek ? "true" : undefined}
                className="bg-elevated text-secondary-text data-[state=active]:bg-mint data-[state=active]:text-on-mint flex h-11 min-w-13 flex-col gap-0 rounded-lg hover:text-white data-[state=active]:border-transparent data-[state=active]:font-extrabold"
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
                      <p className="text-secondary-text mb-3 text-sm">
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
                    <p className="program-card text-secondary-text mt-3 p-4 text-sm">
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
          <p className="section-label text-mint">
            {FOCUS_LABELS[template.focus] ?? template.focus}
          </p>
          <h3 className="mt-1 text-base font-extrabold">{template.dayLabel}</h3>
        </div>
        <span className="bg-overlay text-secondary-text inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold">
          <Clock3 aria-hidden="true" className="size-3.5" />~{sessionLengthMin}{" "}
          min
        </span>
      </header>
      {visibleExercises.length > 0 && (
        <ul className="border-edge-panel bg-panel divide-y divide-(--color-edge-panel) rounded-lg border">
          {visibleExercises.map(({ exercise, planned }) => (
            <li key={planned.id} className="grid gap-1 px-3 py-2.5">
              <h4 className="text-sm font-bold">{exercise.name}</h4>
              {expanded ? (
                <>
                  <p className="text-secondary-text text-xs">
                    {planned.sets} × {planned.repRange} ·{" "}
                    {formatWeight(planned.loadKg, units)} · {planned.rirTarget}{" "}
                    RIR
                  </p>
                  <p className="text-secondary-text text-xs">
                    Rest {formatRest(planned.restSeconds)}
                  </p>
                  {planned.coachNote && (
                    <details
                      data-testid={`coach-note-${planned.id}`}
                      className="mt-1"
                    >
                      <summary className="text-mint cursor-pointer text-sm font-semibold">
                        Coach note
                      </summary>
                      <p className="text-secondary-text mt-2 text-sm leading-relaxed">
                        {planned.coachNote}
                      </p>
                    </details>
                  )}
                </>
              ) : (
                <p className="text-secondary-text font-mono text-xs tabular-nums">
                  {planned.sets} × {planned.repRange} @{" "}
                  {formatWeight(planned.loadKg, units)}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {remaining > 0 && (
        <p className="text-secondary-text text-xs">+{remaining} more</p>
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
