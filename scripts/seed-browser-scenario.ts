import { openE2EDatabase, seedScenario } from "../e2e/fixtures/database"
import type { E2EScenario } from "../e2e/fixtures/database"

const scenarios: E2EScenario[] = [
  "no-profile",
  "active-program",
  "resumable-workout",
  "completed-workout",
  "visual-workout",
]
const scenario = process.argv[2]
if (!scenario || !scenarios.some((value) => value === scenario)) {
  throw new Error(`Choose a scenario: ${scenarios.join(", ")}`)
}

const database = openE2EDatabase()
try {
  seedScenario(database.db, scenario as E2EScenario)
} finally {
  database.sqlite.close()
}
