import { and, desc, eq, isNull } from "drizzle-orm"
import { generatePlan } from "./ai"
import {
  exercise,
  plannedExercise,
  program,
  sessionTemplate,
  userProfile,
} from "./schema"
import {
  createTrainingProfile,
  getTrainingProfile,
} from "./trainingProfile.server"
import type { TrainingDatabase } from "./trainingProfile.server"
import type { TrainingSetup } from "./trainingSetup"

export interface GeneratePlanResult {
  profileId: string
  programId: string
}

function getActiveProgram(database: Pick<TrainingDatabase, "select">) {
  return database
    .select({ id: program.id })
    .from(program)
    .where(and(eq(program.status, "active"), isNull(program.userId)))
    .orderBy(desc(program.createdAt))
    .get()
}

export async function generateAndSavePlan(
  database: TrainingDatabase,
  setup?: TrainingSetup,
  buildPlan: typeof generatePlan = generatePlan
): Promise<GeneratePlanResult> {
  const savedProfile = getTrainingProfile(database)
  const activeProgram = getActiveProgram(database)
  if (savedProfile && activeProgram) {
    return { profileId: savedProfile.id, programId: activeProgram.id }
  }

  const profile = savedProfile ?? (setup && createTrainingProfile(setup))
  if (!profile) throw new Error("Finish onboarding before building a program.")

  const exercises = database
    .select()
    .from(exercise)
    .where(eq(exercise.onDemandOnly, false))
    .all()
  const result = await buildPlan({
    goal: profile.goal,
    experience: profile.experience,
    equipment: profile.equipment,
    sessionsPerWeek: profile.sessionsPerWeek,
    sessionLengthMin: profile.sessionLengthMin,
    customDirectives: profile.customDirectives ?? undefined,
    exerciseLibrary: exercises,
  })
  const exerciseIdByName = new Map(
    exercises.map((entry) => [entry.name.toLowerCase(), entry.id])
  )

  return database.transaction(
    (tx) => {
      const currentProfile = getTrainingProfile(tx)
      const currentProgram = getActiveProgram(tx)
      if (currentProfile && currentProgram) {
        return { profileId: currentProfile.id, programId: currentProgram.id }
      }
      if (currentProfile?.id !== savedProfile?.id) {
        throw new Error(
          "Your setup changed. Return to Today to build your program."
        )
      }
      if (!currentProfile) tx.insert(userProfile).values(profile).run()

      const programId = crypto.randomUUID()
      tx.insert(program)
        .values({
          id: programId,
          name: result.program.name,
          weeksTotal: result.program.weeksTotal,
          sessionsPerWeek: result.program.sessionsPerWeek,
          status: "active",
          aiRationale: result.program.aiRationale,
          userId: null,
        })
        .run()

      for (const week of result.weeks) {
        for (const [orderIndex, session] of week.sessions.entries()) {
          const sessionId = crypto.randomUUID()

          tx.insert(sessionTemplate)
            .values({
              id: sessionId,
              programId,
              weekNumber: week.weekNumber,
              orderIndex,
              dayLabel: session.dayLabel,
              focus: session.focus,
              userId: null,
            })
            .run()

          for (const ex of session.exercises) {
            const exerciseId = exerciseIdByName.get(
              ex.exerciseName.toLowerCase()
            )
            if (!exerciseId) continue

            tx.insert(plannedExercise)
              .values({
                id: crypto.randomUUID(),
                sessionTemplateId: sessionId,
                exerciseId,
                orderIndex: ex.orderIndex,
                sets: ex.sets,
                repRange: ex.repRange,
                loadKg: ex.loadKg,
                rirTarget: ex.rirTarget,
                restSeconds: ex.restSeconds,
                coachNote: ex.coachNote ?? null,
                userId: null,
              })
              .run()
          }
        }
      }
      return { profileId: profile.id, programId }
    },
    { behavior: "immediate" }
  )
}
