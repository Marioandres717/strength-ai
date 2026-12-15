import { Link, useRouter } from "@tanstack/react-router"
import { CalendarDays, ChevronDown } from "lucide-react"
import { useState } from "react"
import { type DashboardState } from "../functions/getDashboardData"
import { saveUnitsFn } from "../functions/saveUnits"
import { swapWorkoutDaysFn } from "../functions/swapWorkoutDays"
import type { WeightUnit } from "../lib/weightUnits"
import { ProgramHeader } from "./dashboard/ProgramHeader"
import { NextSessionCard } from "./dashboard/NextSessionCard"
import { WeekGrid } from "./dashboard/WeekGrid"
import { WeekProgressBar } from "./dashboard/WeekProgressBar"
import { ProgramFooter } from "./dashboard/ProgramFooter"
import { TrainingChoicePage } from "./TrainingChoicePage"
import { Button } from "./ui/button"
import "./dashboard/program.css"

interface DashboardPageProps {
  data: DashboardState
  generatePlan?: React.ComponentProps<typeof TrainingChoicePage>["generatePlan"]
}

export function DashboardPage({ data, generatePlan }: DashboardPageProps) {
  const router = useRouter()
  const [selectedSessionId, setSelectedSessionId] = useState("")
  const [targetSessionId, setTargetSessionId] = useState("")
  const [actionError, setActionError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  if (data.kind === "no_program") {
    return <TrainingChoicePage generatePlan={generatePlan} />
  }

  if (data.kind !== "active") {
    return null
  }

  const { profile, program, currentWeek, sessionsThisWeek, nextSession } = data
  const eligibleSessions = sessionsThisWeek.filter(
    (session) =>
      session.workoutLog?.completedAt == null && !session.hasLoggedSets
  )

  const changeUnits = async (units: WeightUnit) => {
    if (units === profile.units || saving) return
    setSaving(true)
    setActionError(null)
    try {
      await saveUnitsFn({ data: { profileId: profile.id, units } })
      await router.invalidate()
    } catch {
      setActionError("Could not save units. Try again.")
    } finally {
      setSaving(false)
    }
  }

  const swapDays = async () => {
    if (!selectedSessionId || !targetSessionId || saving) return
    setSaving(true)
    setActionError(null)
    try {
      await swapWorkoutDaysFn({
        data: {
          firstSessionId: selectedSessionId,
          secondSessionId: targetSessionId,
        },
      })
      setSelectedSessionId("")
      setTargetSessionId("")
      await router.invalidate()
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Could not save the swap. Try again."
      )
    } finally {
      setSaving(false)
    }
  }

  const doneSessions = sessionsThisWeek.filter(
    (s) => s.workoutLog?.completedAt != null
  )
  const weekDone =
    sessionsThisWeek.length > 0 &&
    doneSessions.length === sessionsThisWeek.length
  const programComplete = currentWeek > program.weeksTotal

  return (
    <main className="program-page">
      <div className="program-column grid gap-6">
        <header>
          <ProgramHeader
            program={program}
            currentWeek={currentWeek}
            sessionLengthMin={profile.sessionLengthMin}
          />

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-(--program-line) pt-3">
            <span className="text-sm font-semibold">Weight units</span>
            <div
              role="group"
              aria-label="Weight units"
              className="flex rounded-full border border-(--program-line) bg-(--program-card) p-1"
            >
              {(["kg", "lbs"] as const).map((units) => (
                <button
                  key={units}
                  type="button"
                  aria-pressed={profile.units === units}
                  disabled={saving}
                  onClick={() => void changeUnits(units)}
                  className="min-h-9 min-w-12 rounded-full px-3 text-xs font-bold text-(--program-muted) aria-pressed:bg-(--program-accent) aria-pressed:text-(--program-ink)"
                >
                  {units}
                </button>
              ))}
            </div>
          </div>
        </header>
        {programComplete ? (
          <ProgramCompleteState />
        ) : weekDone ? (
          <WeekCompleteState
            currentWeek={currentWeek}
            weeksTotal={program.weeksTotal}
          />
        ) : nextSession ? (
          <NextSessionCard
            session={nextSession}
            sessionLengthMin={profile.sessionLengthMin}
          />
        ) : null}

        {/* This week */}
        <section aria-labelledby="this-week-heading" className="grid gap-3">
          <h2 id="this-week-heading" className="program-label">
            This Week
          </h2>
          {sessionsThisWeek.length > 0 ? (
            <>
              <WeekProgressBar
                done={doneSessions.length}
                total={sessionsThisWeek.length}
              />
              <WeekGrid
                sessions={sessionsThisWeek}
                nextSession={nextSession}
                sessionLengthMin={profile.sessionLengthMin}
              />
            </>
          ) : (
            <p className="program-card p-4 text-sm text-(--program-muted)">
              No sessions are scheduled for this week.
            </p>
          )}
          {eligibleSessions.length >= 2 && (
            <details className="program-card group">
              <summary className="program-label flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-3">
                <CalendarDays
                  aria-hidden="true"
                  className="size-4 text-(--program-accent)"
                />
                Swap workout days
                <ChevronDown
                  aria-hidden="true"
                  className="ml-auto size-4 group-open:rotate-180"
                />
              </summary>
              <div className="grid gap-2 px-4 pb-4">
                <select
                  aria-label="First workout"
                  value={selectedSessionId}
                  onChange={(event) => setSelectedSessionId(event.target.value)}
                  className="min-h-11 w-full rounded-lg border border-(--program-line) bg-(--program-surface) p-2 text-sm"
                  disabled={saving}
                >
                  <option value="">Choose workout</option>
                  {eligibleSessions.map((session) => (
                    <option
                      key={session.template.id}
                      value={session.template.id}
                    >
                      {session.template.dayLabel}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Second workout"
                  value={targetSessionId}
                  onChange={(event) => setTargetSessionId(event.target.value)}
                  className="min-h-11 w-full rounded-lg border border-(--program-line) bg-(--program-surface) p-2 text-sm"
                  disabled={saving}
                >
                  <option value="">Swap with</option>
                  {eligibleSessions
                    .filter(
                      (session) => session.template.id !== selectedSessionId
                    )
                    .map((session) => (
                      <option
                        key={session.template.id}
                        value={session.template.id}
                      >
                        {session.template.dayLabel}
                      </option>
                    ))}
                </select>
                <Button
                  type="button"
                  variant="outline"
                  disabled={
                    !selectedSessionId ||
                    !targetSessionId ||
                    selectedSessionId === targetSessionId ||
                    saving
                  }
                  onClick={() => void swapDays()}
                  className="min-h-11"
                >
                  {saving ? "Saving..." : "Swap days"}
                </Button>
              </div>
            </details>
          )}
          {actionError && (
            <p role="alert" className="mt-3 text-sm text-red-300">
              {actionError}
            </p>
          )}
        </section>
        <ProgramFooter program={program} />
      </div>
    </main>
  )
}

function WeekCompleteState({
  currentWeek,
  weeksTotal,
}: {
  currentWeek: number
  weeksTotal: number
}) {
  const isLastWeek = currentWeek >= weeksTotal
  return (
    <div className="program-card p-5">
      <p className="program-label mb-2">Week {currentWeek} complete</p>
      <p className="mb-1 text-xl font-bold text-white">All sessions done!</p>
      <p className="text-sm text-(--program-muted)">
        {isLastWeek
          ? "You've finished the final week of this program."
          : `Week ${currentWeek + 1} starts next week — rest up.`}
      </p>
    </div>
  )
}

function ProgramCompleteState() {
  return (
    <div className="program-card p-5">
      <p className="program-label mb-2">Program complete</p>
      <p className="mb-1 text-xl font-bold text-white">
        You finished the program!
      </p>
      <p className="mb-5 text-sm text-(--program-muted)">
        Ready for your next challenge? Generate a new program to keep
        progressing.
      </p>
      <Link
        to="/onboarding"
        className="program-primary inline-flex min-h-11 items-center rounded-lg px-5 text-sm font-bold"
      >
        Start a new program →
      </Link>
    </div>
  )
}
