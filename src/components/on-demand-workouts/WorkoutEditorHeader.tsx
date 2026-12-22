import { Link } from "@tanstack/react-router"
import { ArrowLeft, ChevronLeft } from "lucide-react"
import { Button } from "../ui/button"

export function WorkoutEditorHeader({
  screen,
  title,
}: {
  screen: "generator" | "preview"
  title: string
}) {
  const isPreview = screen === "preview"
  const BackIcon = isPreview ? ArrowLeft : ChevronLeft

  return (
    <header
      className={isPreview ? "workout-preview-header" : "generator-header"}
    >
      <div
        className={
          isPreview
            ? "workout-preview-width flex items-center gap-3"
            : "generator-width flex items-center gap-3 py-3"
        }
      >
        <Button
          asChild
          variant={isPreview ? "secondary" : "ghost"}
          size="icon-touch"
          className={isPreview ? "preview-secondary" : "generator-option"}
        >
          <Link
            to="/on-demand-workouts"
            aria-label={
              isPreview ? "Workout Library" : "Back to workout library"
            }
          >
            <BackIcon aria-hidden="true" />
          </Link>
        </Button>
        <div>
          <p className="section-label leading-3.5">Strength AI</p>
          {isPreview ? (
            <p className="text-[22px] leading-tight font-bold tracking-tight">
              {title}
            </p>
          ) : (
            <h1 className="text-[22px] leading-7 font-extrabold tracking-tight">
              {title}
            </h1>
          )}
        </div>
      </div>
    </header>
  )
}
