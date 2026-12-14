import { Check, Sparkles } from "lucide-react"
import type { Ref } from "react"
import "./onboarding.css"
import { useEffect, useRef, useState } from "react"
import { generatePlanFn } from "../functions/generatePlan"
import type { WizardData } from "../types/wizard"

// ── Constants ──────────────────────────────────────────────────────────────────

const LOADING_STEPS = [
  "Analyzing variables",
  "Structuring progression",
  "Generating schedule",
]

// ── Component ──────────────────────────────────────────────────────────────────

export type PlanGenerator = (
  input: Parameters<typeof generatePlanFn>[0]
) => ReturnType<typeof generatePlanFn>

interface Props {
  headingRef?: Ref<HTMLHeadingElement>
  generatePlan?: PlanGenerator
  data: WizardData
  onSuccess: (programId: string) => void
  onError: (msg: string) => void
}

export function PlanGenerationScreen({
  data,
  generatePlan = generatePlanFn,
  headingRef,
  onSuccess,
  onError,
}: Props) {
  const [completedSteps, setCompletedSteps] = useState<number[]>([])
  const called = useRef(false)

  useEffect(() => {
    // Animate first two steps with timers; third completes when AI resolves
    const t1 = setTimeout(
      () => setCompletedSteps((steps) => (steps.length ? steps : [0])),
      1500
    )
    const t2 = setTimeout(
      () => setCompletedSteps((steps) => (steps.length > 1 ? steps : [0, 1])),
      3000
    )
    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
    }
  }, [])

  useEffect(() => {
    if (called.current) return
    called.current = true

    generatePlan({
      data: {
        goal: data.goal!,
        equipmentPreset: data.equipmentPreset!,
        experience: data.experience!,
        daysPerWeek: data.daysPerWeek!,
        sessionLengthMin: data.sessionLengthMin!,
        customDirectives: data.customDirectives,
      },
    })
      .then((result) => {
        setCompletedSteps([0, 1, 2])
        // Brief pause so the user sees all steps complete
        setTimeout(() => onSuccess(result.programId), 600)
      })
      .catch((err: unknown) => {
        const msg =
          err instanceof Error ? err.message : "An unexpected error occurred."
        onError(msg)
      })
  }, [data, generatePlan, onSuccess, onError])

  return (
    <PlanGenerationStatus
      headingRef={headingRef}
      completedCount={completedSteps.length}
    />
  )
}

export function PlanGenerationStatus({
  completedCount,
  headingRef,
}: {
  completedCount?: number
  headingRef?: Ref<HTMLHeadingElement>
}) {
  return (
    <div className="onboarding-column flex flex-1 flex-col items-center justify-center py-6">
      <div
        className="relative mb-8 grid size-44 place-items-center"
        aria-hidden="true"
      >
        <div className="absolute inset-4 rounded-full bg-(--onboarding-accent)/15 blur-2xl" />
        <svg
          className="absolute inset-0 size-full -rotate-90 motion-safe:animate-spin"
          style={{ animationDuration: "2.4s" }}
          viewBox="0 0 160 160"
        >
          <circle
            cx="80"
            cy="80"
            r="70"
            fill="none"
            stroke="var(--onboarding-border)"
            strokeWidth="6"
          />
          <circle
            cx="80"
            cy="80"
            r="70"
            fill="none"
            stroke="var(--onboarding-accent)"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray="280 440"
          />
        </svg>
        <span className="z-0 grid size-16 place-items-center rounded-2xl border border-(--onboarding-accent)/40 bg-(--onboarding-selected) text-(--onboarding-accent)">
          <Sparkles className="size-8" />
        </span>
      </div>

      <h1
        ref={headingRef}
        tabIndex={-1}
        className="onboarding-heading mb-2 text-center outline-none"
      >
        Building your program...
      </h1>
      <p className="mb-8 text-center text-sm/5 text-(--onboarding-muted)">
        Optimizing volume, intensity, and progression
      </p>
      {completedCount !== undefined && (
        <ul className="grid w-full max-w-xs gap-3">
          {LOADING_STEPS.map((label, index) => {
            const done = index < completedCount
            const active = index === completedCount
            return (
              <li
                key={label}
                className="onboarding-status flex items-center gap-3 p-3.5 text-sm font-medium"
                data-done={done}
                aria-current={active ? "step" : undefined}
              >
                <span
                  aria-hidden="true"
                  className={`grid size-5 shrink-0 place-items-center rounded-full border-2 ${done ? "border-(--onboarding-accent) text-(--onboarding-accent)" : active ? "border-(--onboarding-accent) motion-safe:animate-pulse" : "border-(--onboarding-border-strong)"}`}
                >
                  {done && <Check className="size-3" />}
                </span>
                {label}
                {done && <span className="sr-only"> complete</span>}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
