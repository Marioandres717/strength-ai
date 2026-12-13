import "./onboarding.css"

export function StepIndicator({ current }: { current: 1 | 2 | 3 | 4 | 5 }) {
  return (
    <div className="col-start-2 row-start-1 flex flex-col items-center gap-1.5">
      <span
        id="onboarding-progress-label"
        className="onboarding-kicker text-(--onboarding-muted) tabular-nums"
      >
        Step {current} of 5
      </span>
      <progress
        aria-labelledby="onboarding-progress-label"
        className="onboarding-progress"
        value={current}
        max={5}
      />
    </div>
  )
}
