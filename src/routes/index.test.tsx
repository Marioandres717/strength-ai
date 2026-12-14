import { describe, it, expect, vi } from "vitest"
import { render, screen } from "../test/utils"
import userEvent from "@testing-library/user-event"
import type * as TanstackRouter from "@tanstack/react-router"
import type {
  DashboardState,
  SessionWithExercises,
} from "../functions/getDashboardData"
import type {
  SelectProgram,
  SelectUserProfile,
  SelectSessionTemplate,
  SelectWorkoutLog,
} from "../../lib/schema"
import { DashboardPage } from "../components/DashboardPage"

// ─── Router mock ─────────────────────────────────────────────────────────────

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof TanstackRouter>()
  return {
    ...actual,
    useRouter: () => ({ invalidate: vi.fn() }),
    Link: ({ to, ...props }: React.ComponentProps<"a"> & { to: string }) => (
      <a href={to} {...props} />
    ),
  }
})

// ─── Fixtures ────────────────────────────────────────────────────────────────

const BASE_PROFILE: SelectUserProfile = {
  id: "prof-1",
  goal: "strength",
  experience: "intermediate",
  equipment: ["barbell", "rack"],
  sessionsPerWeek: 3,
  sessionLengthMin: 60,
  customDirectives: null,
  units: "kg",
  userId: null,
  createdAt: new Date("2024-01-01T00:00:00Z"),
}

const BASE_PROGRAM: SelectProgram = {
  id: "prog-1",
  name: "4-Week Strength Foundation",
  weeksTotal: 4,
  sessionsPerWeek: 3,
  status: "active",
  aiRationale: "Linear progression suits an intermediate lifter well.",
  userId: null,
  createdAt: new Date("2024-01-01T00:00:00Z"),
}

function makeTemplate(
  id: string,
  dayLabel: string,
  overrides?: Partial<SelectSessionTemplate>
): SelectSessionTemplate {
  return {
    id,
    programId: "prog-1",
    weekNumber: 1,
    orderIndex: 0,
    dayLabel,
    focus: "strength",
    userId: null,
    createdAt: new Date("2024-01-01T00:00:00Z"),
    ...overrides,
  }
}

function makeCompletedLog(templateId: string): SelectWorkoutLog {
  return {
    id: `log-${templateId}`,
    sessionTemplateId: templateId,
    startedAt: new Date("2024-01-08T09:00:00Z"),
    completedAt: new Date("2024-01-08T10:00:00Z"),
    fatigueRating: null,
    onDemandWorkoutRevisionId: null,
    runSnapshot: null,
    notes: null,
    userId: null,
    createdAt: new Date("2024-01-08T09:00:00Z"),
  }
}

function makeSession(
  id: string,
  dayLabel: string,
  workoutLog: SelectWorkoutLog | null = null
): SessionWithExercises {
  return {
    template: makeTemplate(id, dayLabel),
    exercises: [
      {
        exercise: {
          id: "ex-1",
          name: "Barbell Squat",
          movement: "squat",
          primaryMuscles: ["quads"],
          equipment: ["barbell"],
        },
        planned: {
          id: "pe-1",
          sessionTemplateId: id,
          exerciseId: "ex-1",
          orderIndex: 0,
          sets: 5,
          repRange: "3-5",
          loadKg: 100,
          rirTarget: 2,
          restSeconds: 240,
          coachNote: null,
          userId: null,
          createdAt: new Date("2024-01-01T00:00:00Z"),
        },
      },
    ],
    workoutLog,
  }
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("DashboardPage", () => {
  describe("no_program state", () => {
    it("offers an on-demand workout and a four-week plan", () => {
      const data: DashboardState = { kind: "no_program", profile: BASE_PROFILE }
      render(<DashboardPage data={data} />)

      expect(
        screen.getByRole("heading", { name: "How do you want to train?" })
      ).toBeInTheDocument()
      expect(
        screen.getByRole("link", { name: "Generate a Workout" })
      ).toHaveAttribute("href", "/on-demand-workouts/new")
      expect(
        screen.getByRole("button", { name: "Build a 4-Week Plan" })
      ).toBeInTheDocument()
    })

    it("keeps both choices available after failed generation and retries explicitly", async () => {
      const data: DashboardState = { kind: "no_program", profile: BASE_PROFILE }
      const generatePlan = vi
        .fn()
        .mockRejectedValueOnce(new Error("Unavailable"))
        .mockReturnValueOnce(new Promise<never>(() => undefined))
      const user = userEvent.setup()
      render(<DashboardPage data={data} generatePlan={generatePlan} />)

      expect(generatePlan).not.toHaveBeenCalled()
      await user.click(
        screen.getByRole("button", { name: "Build a 4-Week Plan" })
      )
      expect(await screen.findByRole("alert")).toHaveTextContent("Try again.")
      expect(
        screen.getByRole("link", { name: "Generate a Workout" })
      ).toBeInTheDocument()
      await user.click(
        screen.getByRole("button", { name: "Build a 4-Week Plan" })
      )
      expect(screen.getByRole("status")).toHaveTextContent(
        "Building your program"
      )
      expect(generatePlan).toHaveBeenCalledTimes(2)
    })
  })

  describe("active state — normal week in progress", () => {
    const nextSession = makeSession("s1", "Upper A")
    const futureSession = makeSession("s2", "Lower B")

    const activeData: DashboardState = {
      kind: "active",
      profile: BASE_PROFILE,
      program: BASE_PROGRAM,
      currentWeek: 2,
      sessionsThisWeek: [nextSession, futureSession],
      nextSession,
    }

    it("renders program name as h1", () => {
      render(<DashboardPage data={activeData} />)
      expect(
        screen.getByRole("heading", {
          level: 1,
          name: "4-Week Strength Foundation",
        })
      ).toBeInTheDocument()
    })

    it("renders week label", () => {
      render(<DashboardPage data={activeData} />)
      expect(screen.getByText("Week 2 of 4")).toBeInTheDocument()
    })

    it("renders 'Next Session' card for an incomplete week", () => {
      render(<DashboardPage data={activeData} />)
      expect(screen.getByText("Next Session")).toBeInTheDocument()
    })

    it("renders 'This Week' section heading", () => {
      render(<DashboardPage data={activeData} />)
      expect(screen.getByText("This Week")).toBeInTheDocument()
    })

    it("renders progress bar with correct session count", () => {
      render(<DashboardPage data={activeData} />)
      expect(screen.getByText("0 of 2 sessions completed")).toBeInTheDocument()
    })

    it("shows the empty week and keeps the full plan reachable", () => {
      render(
        <DashboardPage
          data={{ ...activeData, sessionsThisWeek: [], nextSession: null }}
        />
      )
      expect(
        screen.getByText("No sessions are scheduled for this week.")
      ).toBeVisible()
      expect(
        screen.getByRole("link", { name: "View full plan" })
      ).toHaveAttribute("href", "/plan")
      expect(
        screen.queryByRole("link", { name: "Start Session" })
      ).not.toBeInTheDocument()
    })

    it("renders AI Rationale in program footer", () => {
      render(<DashboardPage data={activeData} />)
      expect(screen.getByText(BASE_PROGRAM.aiRationale)).toBeInTheDocument()
    })
  })

  describe("active state — WeekCompleteState", () => {
    it("shows 'All sessions done!' when all sessions are completed", () => {
      const doneSession1 = makeSession("s1", "Upper A", makeCompletedLog("s1"))
      const doneSession2 = makeSession("s2", "Lower B", makeCompletedLog("s2"))
      const weekCompleteData: DashboardState = {
        kind: "active",
        profile: BASE_PROFILE,
        program: BASE_PROGRAM,
        currentWeek: 1,
        sessionsThisWeek: [doneSession1, doneSession2],
        nextSession: null,
      }
      render(<DashboardPage data={weekCompleteData} />)
      expect(screen.getByText("All sessions done!")).toBeInTheDocument()
    })

    it("shows 'Week N complete' heading in WeekCompleteState", () => {
      const doneSession = makeSession("s1", "Upper A", makeCompletedLog("s1"))
      const weekCompleteData: DashboardState = {
        kind: "active",
        profile: BASE_PROFILE,
        program: BASE_PROGRAM,
        currentWeek: 3,
        sessionsThisWeek: [doneSession],
        nextSession: null,
      }
      render(<DashboardPage data={weekCompleteData} />)
      expect(screen.getByText("Week 3 complete")).toBeInTheDocument()
    })

    it("shows next-week message when not the final week", () => {
      const doneSession = makeSession("s1", "Upper A", makeCompletedLog("s1"))
      const weekCompleteData: DashboardState = {
        kind: "active",
        profile: BASE_PROFILE,
        program: BASE_PROGRAM, // weeksTotal = 4, currentWeek = 2
        currentWeek: 2,
        sessionsThisWeek: [doneSession],
        nextSession: null,
      }
      render(<DashboardPage data={weekCompleteData} />)
      expect(screen.getByText(/week 3 starts next week/i)).toBeInTheDocument()
    })

    it("does not show 'Start Session' when week is complete", () => {
      const doneSession = makeSession("s1", "Upper A", makeCompletedLog("s1"))
      const weekCompleteData: DashboardState = {
        kind: "active",
        profile: BASE_PROFILE,
        program: BASE_PROGRAM,
        currentWeek: 1,
        sessionsThisWeek: [doneSession],
        nextSession: null,
      }
      render(<DashboardPage data={weekCompleteData} />)
      expect(
        screen.queryByRole("link", { name: /start session/i })
      ).not.toBeInTheDocument()
    })
  })

  describe("active state — ProgramCompleteState", () => {
    it("shows 'You finished the program!' when currentWeek exceeds weeksTotal", () => {
      const programCompleteData: DashboardState = {
        kind: "active",
        profile: BASE_PROFILE,
        program: BASE_PROGRAM, // weeksTotal = 4
        currentWeek: 5, // > weeksTotal → programComplete
        sessionsThisWeek: [],
        nextSession: null,
      }
      render(<DashboardPage data={programCompleteData} />)
      expect(screen.getByText("You finished the program!")).toBeInTheDocument()
    })

    it("renders 'Start a new program' link to /onboarding in ProgramCompleteState", () => {
      const programCompleteData: DashboardState = {
        kind: "active",
        profile: BASE_PROFILE,
        program: BASE_PROGRAM,
        currentWeek: 5,
        sessionsThisWeek: [],
        nextSession: null,
      }
      render(<DashboardPage data={programCompleteData} />)
      const link = screen.getByRole("link", { name: /start a new program/i })
      expect(link).toHaveAttribute("href", "/onboarding")
    })

    it("does not render 'Next Session' card in ProgramCompleteState", () => {
      const programCompleteData: DashboardState = {
        kind: "active",
        profile: BASE_PROFILE,
        program: BASE_PROGRAM,
        currentWeek: 5,
        sessionsThisWeek: [],
        nextSession: null,
      }
      render(<DashboardPage data={programCompleteData} />)
      expect(screen.queryByText("Next Session")).not.toBeInTheDocument()
    })
  })
})
