import { eq } from "drizzle-orm"
import { exercises } from "../data/exercises"
import { db } from "./db"
import { exercise } from "./schema"
import type { WorkoutDatabase } from "./onDemandWorkouts.server"

export function seedExercises(database: WorkoutDatabase = db): void {
  const added = database.transaction(
    (tx) => {
      const existing = new Map(
        tx
          .select()
          .from(exercise)
          .all()
          .map((row) => [row.name.toLowerCase(), row])
      )
      const rows = exercises.flatMap((entry) => {
        const saved = existing.get(entry.name.toLowerCase())
        if (!saved) return [{ ...entry, id: crypto.randomUUID() }]

        const metadata = {
          measurement: entry.measurement ?? saved.measurement,
          unilateral: entry.unilateral ?? saved.unilateral,
          onDemandOnly: entry.onDemandOnly ?? saved.onDemandOnly,
        }
        if (
          metadata.measurement !== saved.measurement ||
          metadata.unilateral !== saved.unilateral ||
          metadata.onDemandOnly !== saved.onDemandOnly
        )
          tx.update(exercise)
            .set(metadata)
            .where(eq(exercise.id, saved.id))
            .run()
        return []
      })
      if (rows.length) tx.insert(exercise).values(rows).run()
      return rows.length
    },
    { behavior: "immediate" }
  )
  if (added) console.warn(`Seeded ${added} exercises.`)
}
