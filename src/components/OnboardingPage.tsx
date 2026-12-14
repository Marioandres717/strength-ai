import { useRouter } from "@tanstack/react-router"
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Dumbbell,
  Flame,
  House,
  MoveHorizontal,
  PersonStanding,
  Scale,
  Sprout,
  TrendingUp,
  Trophy,
  X,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { ChipButton } from "./ChipButton"
import { OptionCard } from "./OptionCard"
import type { OptionCardProps } from "./OptionCard"
import { PlanGenerationScreen } from "./PlanGenerationScreen"
import { StepIndicator } from "./StepIndicator"
import { Alert, AlertDescription, AlertTitle } from "./ui/alert"
import { Button } from "./ui/button"
import { Textarea } from "./ui/textarea"
import { saveOnboardingProfileFn } from "../functions/saveOnboardingProfile"
import { trainingSetupSchema } from "../../lib/trainingSetup"
import type {
  EquipmentPreset,
  Experience,
  Goal,
  WizardData,
} from "../types/wizard"
import type { PlanGenerator } from "./PlanGenerationScreen"
import "./onboarding.css"

type Step = 1 | 2 | 3 | 4 | 5 | "loading"
type Option<T> = Pick<
  OptionCardProps,
  "icon" | "label" | "sublabel" | "detail"
> & { value: T }

const STEP_COPY = {
  1: [
    "Training Focus",
    "What's your goal?",
    "Strength AI calibrates your volume, rep ranges, and progression model around your primary objective.",
  ],
  2: [
    "Training Environment",
    "What equipment do you have?",
    "We'll tailor exercise selection and load progression to your available equipment.",
  ],
  3: [
    "Training Age",
    "Your experience level",
    "Your lifting experience helps set the pace of progression and deloads.",
  ],
  4: [
    "Weekly Cadence",
    "Your schedule",
    "Select how many days per week you can train and your preferred session duration.",
  ],
  5: [
    "Optional Calibration",
    "Anything else?",
    "Note any injuries, mobility constraints, or lifts you want to prioritize. This is optional.",
  ],
} as const

const GOALS: Option<Goal>[] = [
  {
    icon: Dumbbell,
    label: "Strength",
    value: "strength",
    sublabel:
      "Maximize 1RM output and neural efficiency on core compound lifts.",
  },
  {
    icon: MoveHorizontal,
    label: "Hypertrophy",
    value: "hypertrophy",
    sublabel: "Optimize mechanical tension and volume for lean muscle growth.",
  },
  {
    icon: Scale,
    label: "Recomp",
    value: "recomp",
    sublabel: "Build dense muscle while steadily reducing body fat percentage.",
  },
  {
    icon: Flame,
    label: "Fat Loss",
    value: "fat_loss",
    sublabel:
      "Preserve strength and lean mass with high-density metabolic work.",
  },
]

const EQUIPMENT: Option<EquipmentPreset>[] = [
  {
    icon: Building2,
    label: "Full Gym",
    value: "full_gym",
    sublabel:
      "Barbells, squat racks, cables, machines, and full dumbbell sets.",
  },
  {
    icon: Dumbbell,
    label: "Dumbbells Only",
    value: "dumbbells_only",
    sublabel: "Dumbbells, a bench, and a pull-up bar.",
  },
  {
    icon: House,
    label: "Home Gym",
    value: "home_gym",
    sublabel: "Rack, barbell, dumbbells, bench, and a pull-up bar.",
  },
  {
    icon: PersonStanding,
    label: "Minimal Equipment",
    value: "minimal",
    sublabel: "Dumbbells and bodyweight exercises.",
  },
]

const EXPERIENCE: Option<Experience>[] = [
  {
    icon: Sprout,
    label: "Beginner",
    value: "beginner",
    detail: "0–1 years",
    sublabel: "Build consistency and master the main movement patterns.",
  },
  {
    icon: TrendingUp,
    label: "Intermediate",
    value: "intermediate",
    detail: "1–3 years",
    sublabel: "Build on consistent lifting with more targeted training volume.",
  },
  {
    icon: Trophy,
    label: "Advanced",
    value: "advanced",
    detail: "3+ years",
    sublabel: "Balance progression and fatigue after years of serious lifting.",
  },
]

function OptionList<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Option<T>[]
  value: T | undefined
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-labelledby="onboarding-title" className="grid gap-3">
      {options.map(({ value: optionValue, ...option }) => (
        <OptionCard
          key={optionValue}
          {...option}
          selected={value === optionValue}
          onSelect={() => onChange(optionValue)}
        />
      ))}
    </div>
  )
}

const requiredChoices = [
  "goal",
  "equipmentPreset",
  "experience",
  "daysPerWeek",
] as const

export function OnboardingPage({
  generatePlan,
  saveProfile = saveOnboardingProfileFn,
}: {
  generatePlan?: PlanGenerator
  saveProfile?: (
    options: Parameters<typeof saveOnboardingProfileFn>[0]
  ) => ReturnType<typeof saveOnboardingProfileFn>
} = {}) {
  const router = useRouter()
  const [step, setStep] = useState<Step>(1)
  const [data, setData] = useState<WizardData>({})
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const previousStep = useRef<Step>(1)

  useEffect(() => {
    if (previousStep.current === step) return
    previousStep.current = step
    heading.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [step])

  function update<K extends keyof WizardData>(field: K, value: WizardData[K]) {
    setData((previous) => ({ ...previous, [field]: value }))
  }

  function submit() {
    setError(null)
    setStep("loading")
  }

  async function skipPlan() {
    if (saving) return
    const setup = trainingSetupSchema.safeParse(data)
    if (!setup.success) {
      setError("Check your training preferences before finishing setup.")
      return
    }

    setSaving(true)
    setError(null)
    try {
      await saveProfile({ data: setup.data })
      await router.navigate({ to: "/", replace: true })
    } catch {
      setError("Could not save your setup. Try again.")
    } finally {
      setSaving(false)
    }
  }

  if (step === "loading") {
    return (
      <main className="onboarding flex min-h-dvh flex-col">
        <PlanGenerationScreen
          headingRef={heading}
          data={data}
          generatePlan={generatePlan}
          onSuccess={() => void router.navigate({ to: "/" })}
          onError={(message) => {
            setError(message)
            setStep(5)
          }}
        />
      </main>
    )
  }

  const [kicker, title, description] = STEP_COPY[step]
  const canContinue =
    step === 5 ||
    (Boolean(data[requiredChoices[step - 1]]) &&
      (step !== 4 || Boolean(data.sessionLengthMin)))

  return (
    <div className="onboarding flex min-h-dvh flex-col">
      <header className="bg-(--onboarding-surface)">
        <div className="onboarding-column grid h-16 grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-3">
          {step > 1 && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="onboarding-nav col-start-1 row-start-1"
              aria-label="Go back"
              disabled={saving}
              onClick={() => setStep((step - 1) as Step)}
            >
              <ArrowLeft aria-hidden="true" className="size-[22px]" />
            </Button>
          )}
          <StepIndicator current={step} />
          {step === 1 && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="onboarding-nav col-start-3 row-start-1"
              aria-label="Close onboarding"
              onClick={() => void router.navigate({ to: "/" })}
            >
              <X aria-hidden="true" className="size-[22px]" />
            </Button>
          )}
        </div>
      </header>

      <main className="onboarding-column flex-1 pt-4 pb-4">
        <div className="mb-6 flex flex-col gap-2">
          <p className="onboarding-kicker text-(--onboarding-mint)">{kicker}</p>
          <h1
            id="onboarding-title"
            ref={heading}
            tabIndex={-1}
            className="onboarding-heading outline-none"
          >
            {title}
          </h1>
          <p className="text-sm/5 text-(--onboarding-muted)">{description}</p>
        </div>

        {step === 1 && (
          <OptionList
            options={GOALS}
            value={data.goal}
            onChange={(value) => update("goal", value)}
          />
        )}
        {step === 2 && (
          <OptionList
            options={EQUIPMENT}
            value={data.equipmentPreset}
            onChange={(value) => update("equipmentPreset", value)}
          />
        )}
        {step === 3 && (
          <OptionList
            options={EXPERIENCE}
            value={data.experience}
            onChange={(value) => update("experience", value)}
          />
        )}
        {step === 4 && (
          <div className="grid gap-6">
            <fieldset>
              <legend className="onboarding-kicker mb-3 text-(--onboarding-muted)">
                Days per week
              </legend>
              <div className="grid grid-cols-4 gap-2.5">
                {([3, 4, 5, 6] as const).map((days) => (
                  <ChipButton
                    key={days}
                    label={String(days)}
                    sublabel="days"
                    selected={data.daysPerWeek === days}
                    onSelect={() => update("daysPerWeek", days)}
                  />
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="onboarding-kicker mb-3 text-(--onboarding-muted)">
                Session length
              </legend>
              <div className="grid grid-cols-3 gap-2.5">
                {([45, 60, 90] as const).map((minutes) => (
                  <ChipButton
                    key={minutes}
                    label={String(minutes)}
                    sublabel="min"
                    badge={minutes === 60 ? "popular" : undefined}
                    selected={data.sessionLengthMin === minutes}
                    onSelect={() => update("sessionLengthMin", minutes)}
                  />
                ))}
              </div>
            </fieldset>
          </div>
        )}
        {step === 5 && (
          <div className="grid gap-2">
            <label className="text-sm font-semibold" htmlFor="onboarding-notes">
              Training notes (optional)
            </label>
            <Textarea
              id="onboarding-notes"
              value={data.customDirectives ?? ""}
              disabled={saving}
              onChange={(event) =>
                update("customDirectives", event.target.value)
              }
              placeholder="E.g. bad left knee, prefer no barbell squats, training around a busy travel schedule..."
              rows={5}
              className="onboarding-notes"
            />
            {error && (
              <Alert className="onboarding-error">
                <AlertTitle>Something went wrong</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </div>
        )}
      </main>

      <footer className="onboarding-column grid gap-2 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <Button
          type="button"
          className="onboarding-primary"
          disabled={!canContinue || saving}
          onClick={() => {
            if (step === 5) submit()
            else setStep((step + 1) as Step)
          }}
        >
          {step === 5 ? "Build My Program" : "Continue"}
          <ArrowRight
            aria-hidden="true"
            data-icon="inline-end"
            className="size-5"
          />
        </Button>
        {step === 5 && (
          <Button
            type="button"
            variant="ghost"
            className="onboarding-skip"
            disabled={saving}
            onClick={() => void skipPlan()}
          >
            {saving ? "Saving setup…" : "Skip for now"}
          </Button>
        )}
      </footer>
    </div>
  )
}
