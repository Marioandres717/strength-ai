import { describe, expect, it } from "vitest"
import { render, screen } from "../test/utils"
import { StepIndicator } from "./StepIndicator"

describe("StepIndicator", () => {
  it.each([1, 2, 3, 4, 5] as const)(
    "reports progress at step %i",
    (current) => {
      render(<StepIndicator current={current} />)
      const progress = screen.getByRole("progressbar", {
        name: `Step ${current} of 5`,
      })
      expect(progress).toHaveAttribute("value", String(current))
      expect(progress).toHaveAttribute("max", "5")
    }
  )
})
