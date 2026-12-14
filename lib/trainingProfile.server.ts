import { desc, isNull } from "drizzle-orm"
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3"
import { userProfile } from "./schema"
import type * as schema from "./schema"
import type { TrainingSetup } from "./trainingSetup"

export type TrainingDatabase = BetterSQLite3Database<typeof schema>

// Equipment names match the exercise library.
const equipmentByPreset = {
  full_gym: [
    "barbell",
    "rack",
    "dumbbell",
    "bench",
    "cable machine",
    "leg press machine",
    "leg curl machine",
    "leg extension machine",
    "pull-up bar",
    "dip station",
    "bodyweight",
  ],
  dumbbells_only: ["dumbbell", "bench", "pull-up bar", "bodyweight"],
  home_gym: [
    "barbell",
    "rack",
    "dumbbell",
    "bench",
    "pull-up bar",
    "bodyweight",
  ],
  minimal: ["dumbbell", "bodyweight"],
} as const

type ProfileStore = Pick<TrainingDatabase, "select" | "insert">

export function getTrainingProfile(database: ProfileStore) {
  return database
    .select()
    .from(userProfile)
    .where(isNull(userProfile.userId))
    .orderBy(desc(userProfile.createdAt))
    .get()
}

export function createTrainingProfile(data: TrainingSetup) {
  return {
    id: crypto.randomUUID(),
    goal: data.goal,
    experience: data.experience,
    equipment: [...equipmentByPreset[data.equipmentPreset]],
    sessionsPerWeek: data.daysPerWeek,
    sessionLengthMin: data.sessionLengthMin,
    customDirectives: data.customDirectives ?? null,
    units: "kg",
    userId: null,
  } satisfies typeof userProfile.$inferInsert
}

export function saveTrainingProfile(
  database: TrainingDatabase,
  data: TrainingSetup
): { profileId: string } {
  return database.transaction(
    (tx) => {
      const existing = getTrainingProfile(tx)
      if (existing) return { profileId: existing.id }

      const profile = createTrainingProfile(data)
      tx.insert(userProfile).values(profile).run()
      return { profileId: profile.id }
    },
    { behavior: "immediate" }
  )
}
