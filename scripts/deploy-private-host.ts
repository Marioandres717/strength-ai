import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync } from "node:fs"
import { join } from "node:path"
import { setTimeout } from "node:timers/promises"
import { fileURLToPath } from "node:url"
import { z } from "zod"

const root = fileURLToPath(new URL("../", import.meta.url))
const service = "strength-ai"
const healthyResponse = z.object({ status: z.literal("healthy") })
const connectedTailscale = z.object({ BackendState: z.literal("Running") })
const windowsTailscale = join(
  process.env.ProgramFiles ?? "C:/Program Files",
  "Tailscale",
  "tailscale.exe"
)
const tailscale =
  process.platform === "win32" && existsSync(windowsTailscale)
    ? windowsTailscale
    : "tailscale"

function run(command: string, args: string[], capture = false): string {
  const result = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["inherit", capture ? "pipe" : "inherit", "inherit"],
  })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed (${result.signal ?? result.status})`
    )
  }
  return result.stdout?.trim() ?? ""
}

function compose(args: string[], capture = false): string {
  return run("docker", ["compose", "-f", "compose.yml", ...args], capture)
}

async function waitForHealth(): Promise<void> {
  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    try {
      const response = await fetch("http://127.0.0.1:3000/healthz", {
        signal: AbortSignal.timeout(2_000),
      })
      if (
        response.ok &&
        healthyResponse.safeParse(await response.json()).success
      )
        return
    } catch {
      // The container may still be starting.
    }
    await setTimeout(1_000)
  }
  throw new Error("The app did not become healthy within two minutes.")
}

try {
  if (!existsSync(join(root, ".env"))) {
    throw new Error("Create .env from .env.example before deploying.")
  }

  const running = compose(["ps", "--status", "running", "-q", service], true)
  const status = connectedTailscale.safeParse(
    JSON.parse(run(tailscale, ["status", "--json"], true))
  )
  if (!status.success) {
    throw new Error("Connect this host to Tailscale before deploying.")
  }

  if (running) {
    compose(["exec", "-T", service, "pnpm", "db:backup"])
  } else if (existsSync(join(root, "runtime-data", "strength.db"))) {
    throw new Error(
      "An existing database needs a backup. Start the existing container with docker compose start strength-ai and retry, or follow the runbook for a handoff or restore."
    )
  }

  mkdirSync(join(root, "runtime-data"), { recursive: true })
  mkdirSync(join(root, "backups"), { recursive: true })

  try {
    compose(["up", "-d", "--build", service])
    await waitForHealth()
  } catch (error) {
    try {
      compose(["logs", "--tail", "80", service])
    } catch (logError) {
      console.error("Could not read container logs.", logError)
    }
    throw error
  }

  run(tailscale, ["serve", "--bg", "3000"])
  run(tailscale, ["serve", "status"])
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
