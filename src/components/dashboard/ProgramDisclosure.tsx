import { ChevronDown } from "lucide-react"
import type { LucideIcon } from "lucide-react"
import type { ComponentProps } from "react"
import { cn } from "@/lib/utils"
import "./program.css"

interface ProgramDisclosureProps extends ComponentProps<"details"> {
  label: string
  icon: LucideIcon
  accented?: boolean
}

export function ProgramDisclosure({
  label,
  icon: Icon,
  accented = false,
  className,
  children,
  ...props
}: ProgramDisclosureProps) {
  return (
    <details className={cn("program-card group", className)} {...props}>
      <summary
        className={cn(
          "section-label flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-3",
          accented && "text-mint gap-2.5"
        )}
      >
        {accented ? (
          <span className="bg-mint/15 grid size-7 place-items-center rounded-lg">
            <Icon aria-hidden="true" className="size-4" />
          </span>
        ) : (
          <Icon aria-hidden="true" className="text-mint size-4" />
        )}
        {label}
        <ChevronDown
          aria-hidden="true"
          className="ml-auto size-4 group-open:rotate-180"
        />
      </summary>
      {children}
    </details>
  )
}
