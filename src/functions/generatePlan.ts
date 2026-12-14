import { createServerFn } from "@tanstack/react-start"
import { db } from "../../lib/db"
import { generateAndSavePlan } from "../../lib/planGeneration.server"
import { trainingSetupSchema } from "../../lib/trainingSetup"

export const generatePlanFn = createServerFn({ method: "POST" })
  .validator((data: unknown) => trainingSetupSchema.parse(data))
  .handler(({ data }) => generateAndSavePlan(db, data))
