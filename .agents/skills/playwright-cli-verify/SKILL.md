---
name: playwright-cli-verify
description: Verify Strength AI in a browser using the interactive Playwright CLI, including workout flows and responsive UI checks.
---

# Verify Strength AI with Playwright CLI

Use `pnpm exec playwright-cli` from the repository root for interactive browser verification. This is distinct from `pnpm exec playwright test`, which runs the existing automated E2E suite. Inspect the changed behavior and relevant surrounding states; use snapshots to obtain current element references and screenshots when visual evidence helps. Check mobile (390 × 844) and desktop (1440 × 900) when the change affects responsive UI. For workout execution, check that controls are easy to use mid-set and the primary action is clear.

## Isolated app setup

The following commands use the guarded E2E database, not the development database. They reset its mutable data: do not run them while the automated E2E suite or another verification session is using `test-results/e2e/strength.db`. Do not reuse an unknown server on the port. Start from the repository root:

```powershell
pnpm exec cross-env STRENGTH_AI_E2E=1 DATABASE_PATH=test-results/e2e/strength.db tsx scripts/initialize.ts
pnpm exec cross-env STRENGTH_AI_E2E=1 DATABASE_PATH=test-results/e2e/strength.db tsx scripts/seed-browser-scenario.ts active-program
pnpm exec cross-env STRENGTH_AI_E2E=1 DATABASE_PATH=test-results/e2e/strength.db vite dev --host 127.0.0.1 --port 3101 --strictPort
```

Run the server in a separate process and wait for `http://127.0.0.1:3101/healthz` before opening the browser. The seed helper accepts `no-profile`, `active-program`, `resumable-workout`, `completed-workout`, and `visual-workout`; select the scenario appropriate to the task. Reseeding resets all mutable E2E data. If port 3101 is busy, choose another free port and use it consistently. Stop only the server and browser session started for this verification.

## Browser workflow

Install the CLI's Chromium browser with `pnpm exec playwright-cli install-browser chromium` if needed. Use a named session to avoid disturbing other sessions:

```powershell
pnpm exec playwright-cli -s=strength-verify open http://127.0.0.1:3101/
pnpm exec playwright-cli -s=strength-verify resize 390 844
pnpm exec playwright-cli -s=strength-verify snapshot
pnpm exec playwright-cli -s=strength-verify click <ref>
pnpm exec playwright-cli -s=strength-verify screenshot --filename=test-results/strength-verify.png
pnpm exec playwright-cli -s=strength-verify console error
pnpm exec playwright-cli -s=strength-verify requests
pnpm exec playwright-cli -s=strength-verify close
```

Replace `<ref>` with a reference from the current snapshot. The CLI also writes snapshots and console logs to `.playwright-cli/`; avoid committing generated artifacts and clean up only files created by your session. Use `--help` for command details; browser actions and screenshots should follow the requested flow. Check failed requests and console errors in context, including server-function failures. Avoid generating live AI content during ordinary verification; use seeded states or existing E2E coverage instead. Do not expose secrets or private training data in artifacts or reports. Report the states and viewport sizes checked, relevant failures, and any verification limitations.
