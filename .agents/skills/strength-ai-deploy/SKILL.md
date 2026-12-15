---
name: strength-ai-deploy
description: Deploy Strength AI on its private Docker host, check deployment status, or diagnose Docker Compose and Tailscale Serve failures. Use for the Windows or Mac private host workflow.
---

# Deploy Strength AI privately

Read [the private Docker runbook](../../../docs/private-docker-host.md) for host setup and data handoff.

- Run `pnpm host:deploy` from this repository on the intended Docker and Tailscale host when the user requests a deployment. Establish which host owns the live database before starting a second host that could accept writes.
- For status requests, inspect `docker compose ps`, `http://127.0.0.1:3000/healthz`, and `tailscale serve status` without deploying. On Windows, use the full Tailscale executable path from the runbook if needed.
- Report the local health result, the private Serve URL, and the verified backup filename if the script created one. If a step fails, report whether Docker was updated and where it stopped. Use Compose logs to diagnose startup failures.
- Keep Docker bound to loopback and use Tailscale Serve. Never enable Funnel or public port bindings.
- Follow the runbook for a host handoff or restore. A routine deployment must never replace SQLite data or promote another host.
