---
name: strength-ai-migrate-page
description: Migrate an existing Strength AI route or flow to an approved Stitch screen while preserving app behavior and data. Use when implementing a Stitch redesign or continuing the Strength AI UX migration.
---

# Migrate a Strength AI page

Use Stitch for the visual target and the running app, source, and tests for behavior. Keep the migration within the requested route or flow.

## Inspect the reference and current flow

1. Read the repo's `AGENTS.md`, `DESIGN.md` when present, and the matching guidance in `.agents/skills/`. Start with [shadcn](../shadcn/SKILL.md), [Tailwind](../modern-tailwind/SKILL.md), and [accessible HTML and JSX](../modern-accessible-html-jsx/SKILL.md) for UI changes. Inspect the route, its components, stories, tests, and the server functions or state it uses. Check the root layout for navigation, status banners, and other chrome that may affect the composition.
2. Use Stitch MCP to open the requested project and screen. The Strength AI Design System project is `projects/13174556910364748609`. Use the requested screen ID or locate the screen by title in the project. Call `get_screen` with the full screen resource name, then use `download_file` with the resource names returned for the screenshot and HTML. Inspect the screenshot and the exported markup. The export may contain hidden panels that show later steps and a device-scale image of only the initial state. Compare in CSS viewport pixels and use the markup to interpret the reference. If an export is unavailable, work from the evidence you have and report the gap.
3. Map the mockup to the real flow before editing. Identify entry and exit paths, user actions and validation, data retained across views, and applicable empty, pending, error, retry, and success states. Treat the export's defaults, scripted navigation, timer sequences, and sample data as prototype details. Carry the visual treatment into app states that Stitch omits. Preserve existing behavior unless the user requests a change.

## Implement the migration

- Edit the existing route and components. Reuse local UI primitives and existing icons. Keep tokens and visual overrides scoped to the migrated surface. Extract a shared pattern when there are actual callers and the shared behavior is understood.
- Preserve the existing route guards, server functions, state ownership, and data contracts. Use copy that accurately describes the choices and outcomes the app supports.
- Match the reference's layout, type, density, selection, and action hierarchy. Use visible text, shape, or icons alongside color for progress and selection. Check keyboard focus and accessible names as well as the touch layout.
- Keep the primary action reachable on short screens and when an input is focused. For form steps, a footer in normal flow can sit at the bottom when space allows and scroll with content in short viewports. Check that actions, errors, and the focused field do not overlap.
- Update colocated stories for the affected states with repeatable fixtures. Keep stories independent of real server calls and persistent device data. Run `pnpm build-storybook` when stories change.

## Verify and deliver

- Run the relevant tests and the repo checks appropriate to the change. Use the [Playwright CLI verification skill](../playwright-cli-verify/SKILL.md) with an isolated database and a scenario appropriate to the route. Walk through the affected flow from its normal entry point. Exercise applicable validation, back navigation, state retention, and submission or retry. For an AI-backed flow, use fixtures to exercise the real app path without live provider calls.
- Compare against Stitch at 390 by 844 CSS pixels, then check a narrower phone and desktop. For text entry, check the focused field and action at reduced keyboard height. Say whether the keyboard was simulated or tested on a device. Check browser errors and relevant failed requests.
- Save screenshots under `test-results/` and link the representative states in the handoff. Report the dimensions, checks, and intentional differences from Stitch, including any states or integrations verified with fixtures. Verify the rendered screen before treating a screenshot as final evidence.

On branches with the onboarding redesign, [OnboardingPage.tsx](../../../src/components/OnboardingPage.tsx) and its colocated stories illustrate the workflow. Its progress header, scoped styles, and action footer are specific to onboarding.
