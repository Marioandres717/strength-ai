import { useMemo } from "react"
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router"
import type { Preview } from "@storybook/react-vite"
import Header from "../src/components/Header"
import { WorkoutSyncMessage } from "../src/components/WorkoutSyncStatus"
import "../src/styles.css"

function StoryRouter({
  children,
  path,
}: {
  children: React.ReactNode
  path: string
}) {
  const router = useMemo(() => {
    const root = createRootRoute({ component: () => children })
    const paths = [
      "/",
      "/onboarding",
      "/plan",
      "/feedback/$id",
      "/on-demand-workouts",
      "/on-demand-workouts/new",
      "/on-demand-workouts/$id",
      "/session/$id",
      "/workout/$id",
    ] as const
    const routes = paths.map((path) =>
      createRoute({ getParentRoute: () => root, path })
    )
    return createRouter({
      routeTree: root.addChildren(routes),
      history: createMemoryHistory({ initialEntries: [path] }),
    })
  }, [children, path])
  return <RouterProvider router={router} />
}
const preview: Preview = {
  tags: ["autodocs"],
  initialGlobals: {
    viewport: { value: "mobile", isRotated: false },
  },
  parameters: {
    layout: "centered",
    options: {
      storySort: {
        order: [
          "Foundations",
          "Dashboard",
          ["Pages", "Components"],
          "Workout Session",
          ["Pages", "Components"],
          "Onboarding",
          ["Pages", "Components"],
          "Training Plan",
          ["Pages", "Components"],
          "On-Demand Workouts",
          ["Pages", "Components"],
          "Feedback",
          "Shared Components",
          "UI Primitives",
        ],
      },
    },
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
    viewport: {
      options: {
        narrow: {
          name: "Narrow phone",
          styles: { width: "320px", height: "640px" },
        },
        mobile: { name: "Mobile", styles: { width: "390px", height: "844px" } },
        desktop: {
          name: "Desktop",
          styles: { width: "1440px", height: "900px" },
        },
      },
    },
  },
  decorators: [
    (Story, { parameters }) => {
      const appPath =
        typeof parameters.appPath === "string" ? parameters.appPath : undefined

      return (
        <StoryRouter path={appPath ?? "/"}>
          {appPath && <Header />}
          {appPath && (
            <WorkoutSyncMessage
              status="synced"
              updateWaiting={false}
              onRetry={() => undefined}
            />
          )}
          <Story />
        </StoryRouter>
      )
    },
  ],
}
export default preview
