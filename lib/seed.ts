import { exercises } from "../data/exercises"
import { db } from "./db"
import { exercise } from "./schema"
import type { WorkoutDatabase } from "./onDemandWorkouts.server"

export function seedExercises(database: WorkoutDatabase = db): void {
  const existing = new Set(
    database
      .select({ name: exercise.name })
      .from(exercise)
      .all()
      .map((row) => row.name.toLowerCase())
  )
  const rows = exercises
    .filter((entry) => !existing.has(entry.name.toLowerCase()))
    .map((e) => ({
      id: crypto.randomUUID(),
      createdAt: new Date(),
      ...e,
    }))

  if (!rows.length) return
  database.insert(exercise).values(rows).run()
  console.warn(`Seeded ${rows.length} exercises.`)
}
