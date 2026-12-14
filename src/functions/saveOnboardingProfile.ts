import { createServerFn } from "@tanstack/react-start"
import { db } from "../../lib/db"
import { saveTrainingProfile } from "../../lib/trainingProfile.server"
import { trainingSetupSchema } from "../../lib/trainingSetup"

export const saveOnboardingProfileFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => trainingSetupSchema.parse(data))
  .handler(({ data }) => saveTrainingProfile(db, data))
