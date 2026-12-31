export type HoldTimer =
  | { phase: "ready"; seconds: number }
  | { phase: "running"; startedAt: number; deadline: number }
  | { phase: "completed"; seconds: number | null }

export interface SavedHoldTimer {
  setKey: string
  exerciseId?: string
  timer: HoldTimer
}

export function readHoldClock(): number {
  return Date.now()
}

export function getHoldElapsed(
  timer: Extract<HoldTimer, { phase: "running" }>,
  now: number
): number {
  return Math.max(
    0,
    Math.floor((Math.min(now, timer.deadline) - timer.startedAt) / 1000)
  )
}

export function getHoldTimerAt(timer: HoldTimer, now: number): HoldTimer {
  if (timer.phase !== "running" || now < timer.deadline) return timer
  return { phase: "completed", seconds: getHoldElapsed(timer, now) }
}
