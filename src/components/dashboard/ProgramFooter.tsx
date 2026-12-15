import { ArrowRight, ChevronDown, Sparkles } from "lucide-react"
import type { SelectProgram } from "../../../lib/schema"
import "./program.css"

interface ProgramFooterProps {
  program: SelectProgram
}

export function ProgramFooter({ program }: ProgramFooterProps) {
  return (
    <footer className="grid gap-3">
      <a
        href="/plan"
        className="program-card flex min-h-11 items-center justify-center gap-2 px-4 py-2 text-sm font-bold text-(--program-accent) hover:border-(--program-accent)/50"
      >
        View full plan <ArrowRight aria-hidden="true" className="size-4" />
      </a>
      <details
        data-testid="ai-rationale-details"
        className="program-card group"
      >
        <summary className="program-label flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-3">
          <Sparkles
            aria-hidden="true"
            className="size-4 text-(--program-accent)"
          />
          AI Rationale
          <ChevronDown
            aria-hidden="true"
            className="ml-auto size-4 group-open:rotate-180"
          />
        </summary>
        <p className="px-4 pb-4 text-sm leading-relaxed text-(--program-muted)">
          {program.aiRationale}
        </p>
      </details>
    </footer>
  )
}
