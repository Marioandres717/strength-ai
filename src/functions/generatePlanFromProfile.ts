import { createServerFn } from "@tanstack/react-start"
import { db } from "../../lib/db"
import { generateAndSavePlan } from "../../lib/planGeneration.server"

export const generatePlanFromProfileFn = createServerFn({
  method: "POST",
}).handler(() => generateAndSavePlan(db))
