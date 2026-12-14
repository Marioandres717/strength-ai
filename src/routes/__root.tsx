import { useEffect } from "react"
import { WorkoutSyncStatus } from "../components/WorkoutSyncStatus"
import {
  HeadContent,
  ClientOnly,
  Link,
  Outlet,
  Scripts,
  createRootRoute,
  useRouterState,
} from "@tanstack/react-router"
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools"
import { TanStackDevtools } from "@tanstack/react-devtools"
import Header from "../components/Header"

import appCss from "../styles.css?url"

const THEME_INIT_SCRIPT = `(function(){try{var stored=window.localStorage.getItem('theme');var mode=(stored==='light'||stored==='dark'||stored==='auto')?stored:'auto';var prefersDark=window.matchMedia('(prefers-color-scheme: dark)').matches;var resolved=mode==='auto'?(prefersDark?'dark':'light'):mode;var root=document.documentElement;root.classList.remove('light','dark');root.classList.add(resolved);if(mode==='auto'){root.removeAttribute('data-theme')}else{root.setAttribute('data-theme',mode)}root.style.colorScheme=resolved;}catch(e){}})();`

export const Route = createRootRoute({
  head: () => ({
    meta: [
      {
        charSet: "utf-8",
      },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1",
      },
      {
        title: "Strength AI",
      },
    ],
    links: [
      { rel: "manifest", href: "/manifest.json" },
      {
        rel: "stylesheet",
        href: appCss,
      },
    ],
  }),
  shellComponent: RootDocument,
  component: RootLayout,
  notFoundComponent: () => (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
      <h1 className="text-4xl font-bold text-white">404</h1>
      <p className="text-[#6b7280]">{"This page doesn't exist."}</p>
      <Link to="/" className="text-[#4fb8b2] hover:underline">
        Go home
      </Link>
    </div>
  ),
})

// Shell: pure HTML document wrapper — no router hooks allowed here
function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <HeadContent />
      </head>
      <body className="font-sans wrap-anywhere antialiased selection:bg-[rgba(79,184,178,0.24)]">
        {children}
        <TanStackDevtools
          config={{
            position: "bottom-right",
          }}
          plugins={[
            {
              name: "Tanstack Router",
              render: <TanStackRouterDevtoolsPanel />,
            },
          ]}
        />
        <Scripts />
      </body>
    </html>
  )
}

// Layout: safe to use router hooks — conditionally renders chrome
function RootLayout() {
  useEffect(() => {
    let stop: (() => void) | undefined
    let active = true
    void import("../lib/offline/workoutSync").then((module) => {
      if (active) stop = module.startWorkoutSync()
    })
    return () => {
      active = false
      stop?.()
    }
  }, [])
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const workoutPreview = useRouterState({
    select: (s) =>
      s.matches.some((match) => match.routeId === "/on-demand-workouts/$id"),
  })
  const onboarding = pathname === "/onboarding"
  const bare =
    onboarding ||
    workoutPreview ||
    pathname.replace(/\/$/, "") === "/on-demand-workouts/new" ||
    pathname.startsWith("/session/") ||
    pathname.startsWith("/workout/") ||
    pathname.startsWith("/feedback/")

  return (
    <>
      <ClientOnly>
        {!bare && <Header />}
        {!onboarding && <WorkoutSyncStatus />}
      </ClientOnly>
      <Outlet />
    </>
  )
}
