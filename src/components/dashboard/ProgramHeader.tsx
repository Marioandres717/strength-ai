import type { SelectProgram } from "../../../lib/schema"
import "./program.css"

interface ProgramHeaderProps {
  program: SelectProgram
  currentWeek: number
  sessionLengthMin: number
}

export function ProgramHeader({
  program,
  currentWeek,
  sessionLengthMin,
}: ProgramHeaderProps) {
  return (
    <div>
      <p className="program-label text-(--program-accent)">
        Week {currentWeek} of {program.weeksTotal}
      </p>
      <h1 className="mt-1 text-3xl leading-tight font-extrabold tracking-tight">
        {program.name}
      </h1>
      <p className="mt-1 text-sm font-medium text-(--program-muted)">
        {program.sessionsPerWeek}{" "}
        {program.sessionsPerWeek === 1 ? "day" : "days"} · {sessionLengthMin}{" "}
        min sessions
      </p>
    </div>
  )
}
