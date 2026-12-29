import type { Meta, StoryObj } from "@storybook/react-vite"
import { OfflineAvailabilityMessage } from "../OfflineWorkoutAvailability"
import type { OnDemandWorkoutLibraryPage as Library } from "../../types/on-demand-workout"
import { OnDemandWorkoutLibraryPage } from "./OnDemandWorkoutLibraryPage"
import {
  intensePreview,
  moderatePreview,
} from "./onDemandWorkoutPreview.fixture"

const workouts: Library["items"] = [
  {
    id: "workout-1",
    revisionId: "revision-1",
    title: intensePreview.title,
    promptExcerpt: intensePreview.prompt,
    focus: "hypertrophy",
    effort: "intense",
    blocks: intensePreview.blocks,
    estimatedDurationSeconds: intensePreview.estimatedDurationSeconds,
    createdAt: "2026-12-14T12:00:00",
    timesCompleted: 2,
  },
  {
    id: "workout-2",
    revisionId: "revision-2",
    title: "Hotel Room Core & Legs",
    promptExcerpt: "30 min for core and legs using bodyweight and bands",
    focus: "mixed",
    effort: "easy",
    estimatedDurationSeconds: 1800,
    createdAt: "2026-12-12T12:00:00",
    timesCompleted: 0,
  },
  {
    id: "workout-3",
    revisionId: "revision-3",
    title: "Back & Shoulders",
    promptExcerpt: "Challenging upper back and shoulder work",
    focus: "strength",
    effort: "hard",
    estimatedDurationSeconds: 3300,
    createdAt: "2026-12-10T12:00:00",
    timesCompleted: 1,
  },
  {
    id: "workout-4",
    revisionId: "revision-4",
    title: "Balanced Upper Body",
    promptExcerpt: "Upper body strength and size with planned rest",
    focus: "hypertrophy",
    effort: "moderate",
    blocks: moderatePreview.blocks,
    estimatedDurationSeconds: moderatePreview.estimatedDurationSeconds,
    createdAt: "2026-12-09T12:00:00",
    timesCompleted: 1,
  },
]

function OfflineFixture({ id }: { id: string }) {
  return (
    <OfflineAvailabilityMessage ready={id === "workout-1"} variant="library" />
  )
}

const meta = {
  title: "On-Demand Workouts/Pages/Library",
  parameters: { layout: "fullscreen", appPath: "/on-demand-workouts" },
  component: OnDemandWorkoutLibraryPage,
  args: {
    OfflineStatus: OfflineFixture,
    data: {
      items: workouts,
      nextCursor: null,
      tombstoneIds: [],
    },
  },
} satisfies Meta<typeof OnDemandWorkoutLibraryPage>
export default meta
type Story = StoryObj<typeof meta>
export const SavedWorkouts: Story = {}
export const Empty: Story = {
  args: { data: { items: [], nextCursor: null, tombstoneIds: [] } },
}

export const Paginated: Story = {
  args: {
    data: {
      items: workouts.slice(0, 2),
      tombstoneIds: [],
      nextCursor: { id: workouts[1].id, createdAt: workouts[1].createdAt },
    },
    loadMore: () =>
      Promise.resolve({
        items: [
          {
            id: "workout-legacy",
            revisionId: "revision-legacy",
            title: "Barbell Bench & Upper Back",
            promptExcerpt: "Paused bench reps and upper back pulls",
            focus: "strength",
            estimatedDurationSeconds: 3000,
            createdAt: "2026-12-08T12:00:00",
            timesCompleted: 1,
          },
        ],
        tombstoneIds: [],
        nextCursor: null,
      }),
  },
}

export const PaginationError: Story = {
  args: {
    ...Paginated.args,
    loadMore: () =>
      Promise.reject(new Error("Fixture could not load the next page.")),
  },
}
