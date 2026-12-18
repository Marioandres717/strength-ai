import { ProgramDisclosure } from "./ProgramDisclosure"
import { ArrowRight, Sparkles } from "lucide-react"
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
        className="program-card text-mint hover:border-mint/50 flex min-h-11 items-center justify-center gap-2 px-4 py-2 text-sm font-bold"
      >
        View full plan <ArrowRight aria-hidden="true" className="size-4" />
      </a>
      <ProgramDisclosure
        label="AI Rationale"
        icon={Sparkles}
        data-testid="ai-rationale-details"
      >
        <p className="text-secondary-text px-4 pb-4 text-sm leading-relaxed">
          {program.aiRationale}
        </p>
      </ProgramDisclosure>
    </footer>
  )
}
