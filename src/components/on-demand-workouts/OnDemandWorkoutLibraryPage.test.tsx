import type { ReactNode } from "react"
import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "../../test/utils"
import type {
  OnDemandWorkoutLibraryItem,
  OnDemandWorkoutLibraryPage as Library,
} from "../../types/on-demand-workout"
import { OnDemandWorkoutLibraryPage } from "./OnDemandWorkoutLibraryPage"
import { intensePreview } from "./onDemandWorkoutPreview.fixture"

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="#">{children}</a>,
}))

const intense: OnDemandWorkoutLibraryItem = {
  id: "intense",
  revisionId: "intense-revision",
  title: intensePreview.title,
  promptExcerpt: "Brutal accessory work",
  focus: "hypertrophy",
  effort: "intense",
  estimatedDurationSeconds: intensePreview.estimatedDurationSeconds,
  createdAt: "2026-12-14T12:00:00Z",
  timesCompleted: 2,
  blocks: intensePreview.blocks,
}
const easy: OnDemandWorkoutLibraryItem = {
  ...intense,
  id: "easy",
  revisionId: "easy-revision",
  title: "Easy core",
  promptExcerpt: "Light abdominal work",
  effort: "easy",
  estimatedDurationSeconds: 1200,
  blocks: undefined,
  timesCompleted: 0,
}
const legacy: OnDemandWorkoutLibraryItem = {
  ...easy,
  id: "legacy",
  revisionId: "legacy-revision",
  title: "Classic upper body",
  effort: undefined,
}
const firstCursor = { id: easy.id, createdAt: easy.createdAt }
const secondCursor = { id: legacy.id, createdAt: legacy.createdAt }

function OfflineFixture() {
  return <p>Available offline</p>
}

describe("on-demand workout library", () => {
  it("shows cached structure and applies effort and search together", () => {
    const loadMore = vi.fn()
    render(
      <OnDemandWorkoutLibraryPage
        data={{
          items: [intense, easy, legacy],
          nextCursor: null,
          tombstoneIds: [],
        }}
        loadMore={loadMore}
        OfflineStatus={OfflineFixture}
      />
    )
    const card = screen
      .getByRole("link", { name: intense.title })
      .closest("article")
    if (!card) throw new Error("The workout should render in a library card.")
    expect(within(card).getByText("Intense")).toBeVisible()
    expect(within(card).getByText("61 min")).toBeVisible()
    expect(within(card).getByText("4 blocks")).toBeVisible()
    expect(
      within(card).getByText("1 superset · 1 circuit · 1 finisher")
    ).toBeVisible()
    expect(within(card).getByText("Available offline")).toBeVisible()

    fireEvent.click(screen.getByRole("button", { name: "Intense" }))
    expect(
      screen.queryByRole("link", { name: easy.title })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole("link", { name: legacy.title })
    ).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "abdominal" },
    })
    expect(
      screen.getByRole("heading", { name: "No matching workouts" })
    ).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: "All" }))
    expect(screen.getByRole("link", { name: easy.title })).toBeVisible()
    expect(screen.getByRole("link", { name: legacy.title })).toBeVisible()
    expect(loadMore).not.toHaveBeenCalled()
  })

  it("searches older pages and clears tombstones when a matching workout is found", async () => {
    const loadMore = vi
      .fn<(cursor: typeof firstCursor) => Promise<Library>>()
      .mockResolvedValueOnce({
        items: [legacy],
        nextCursor: secondCursor,
        tombstoneIds: [easy.id],
      })
      .mockResolvedValueOnce({
        items: [intense],
        nextCursor: null,
        tombstoneIds: [],
      })
    render(
      <OnDemandWorkoutLibraryPage
        data={{ items: [easy], nextCursor: firstCursor, tombstoneIds: [] }}
        loadMore={loadMore}
        OfflineStatus={OfflineFixture}
      />
    )
    fireEvent.click(screen.getByRole("button", { name: "Intense" }))
    fireEvent.click(
      screen.getByRole("button", { name: "Search older workouts" })
    )
    expect(
      await screen.findByRole("link", { name: intense.title })
    ).toBeVisible()
    expect(loadMore).toHaveBeenNthCalledWith(1, firstCursor)
    expect(loadMore).toHaveBeenNthCalledWith(2, secondCursor)
    fireEvent.click(screen.getByRole("button", { name: "All" }))
    expect(screen.getByRole("link", { name: legacy.title })).toBeVisible()
    expect(
      screen.queryByRole("link", { name: easy.title })
    ).not.toBeInTheDocument()
  })
})
