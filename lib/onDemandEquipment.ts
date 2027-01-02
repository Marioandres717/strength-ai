export type ExclusiveEquipment = "dumbbell" | "kettlebell" | "resistance band"

export function exclusiveEquipment(
  text: string
): ExclusiveEquipment | undefined {
  const items = [
    ["dumbbell", "dumbbells?"],
    ["kettlebell", "kettlebells?"],
    ["resistance band", "(?:resistance[ -])?bands?"],
  ] as const
  return items.find(([, term]) =>
    new RegExp(
      `\\b(?:${term}[ -]+only|only ${term}|use (?:a )?${term} for (?:every|each|all) exercises?)\\b`,
      "i"
    ).test(text)
  )?.[0]
}

export function isBand(equipment: readonly string[]): boolean {
  return equipment.includes("resistance band")
}

export function hasNoExternalLoad(equipment: readonly string[]): boolean {
  return isBand(equipment) || equipment.every((item) => item === "bodyweight")
}

export function equipmentCue(equipment: readonly string[]): string {
  if (isBand(equipment))
    return "Choose band tension that leaves the target reps in reserve."
  if (equipment.includes("dumbbell")) return "Enter the weight of one dumbbell."
  if (equipment.includes("kettlebell"))
    return "Use one kettlebell and log its weight."
  if (equipment.includes("landmine") || equipment.includes("smith machine"))
    return "Log the total added plate weight."
  return ""
}

// These variants are easily confused with similar lifts in model-generated cues.
export const techniqueCues = new Map([
  [
    "Smith Machine Squat",
    "Keep the bar across your upper back. Bend your knees and hips together, then stand with both feet planted.",
  ],
  [
    "Smith Machine Bench Press",
    "Lower the bar toward your chest with your forearms vertical. Press it back up along the rails.",
  ],
  [
    "Smith Machine Incline Press",
    "Keep your shoulders against the inclined bench. Lower the bar toward your upper chest and press back up.",
  ],
  [
    "Straight-Arm Cable Pulldown",
    "Keep a slight, steady bend in your elbows. Sweep the handle down toward your thighs, then control the return.",
  ],
  [
    "Cable Upright Row",
    "Keep the handle close to your torso and lead with your elbows. Lower the cable under control.",
  ],
  [
    "Cable Glute Kickback",
    "Keep your hips level and move the working leg back without arching your lower back.",
  ],
  [
    "Single-Arm Landmine Press",
    "Start with the bar end at your shoulder. Press up and forward along its arc while keeping your torso steady.",
  ],
  [
    "Landmine Squat",
    "Hold the end of the bar at your chest. Bend your hips and knees together and keep the bar close as you stand.",
  ],
])
