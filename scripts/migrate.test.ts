// @vitest-environment node
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
  rmSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import Database from "better-sqlite3"
import { drizzle } from "drizzle-orm/better-sqlite3"
import { afterEach, describe, expect, it } from "vitest"
import { eq } from "drizzle-orm"
import * as schema from "../lib/schema"
import { migrateWorkoutDatabase } from "./migrate"
import {
  getOnDemandWorkoutOperation,
  getWorkoutRunOperation,
  startWorkoutOperation,
} from "../lib/onDemandWorkouts.server"
import { logSetOperation } from "../src/functions/logSet.server"
import type { OnDemandWorkoutRunSnapshotV1 } from "../src/types/session"

const directories: string[] = []
afterEach(() => {
  for (const directory of directories.splice(0))
    rmSync(directory, { recursive: true, force: true })
})
function fixture(legacyMigrationCount = 2) {
  const directory = mkdtempSync(join(tmpdir(), "strength-migrate-"))
  directories.push(directory)
  const initial = join(directory, "initial")
  mkdirSync(join(initial, "meta"), { recursive: true })
  const journal = JSON.parse(
    readFileSync(resolve("drizzle/meta/_journal.json"), "utf8")
  ) as { entries: { tag: string }[] }
  for (const entry of journal.entries.slice(0, legacyMigrationCount))
    copyFileSync(
      resolve(`drizzle/${entry.tag}.sql`),
      join(initial, `${entry.tag}.sql`)
    )
  writeFileSync(
    join(initial, "meta/_journal.json"),
    JSON.stringify({
      ...journal,
      entries: journal.entries.slice(0, legacyMigrationCount),
    })
  )
  const path = join(directory, "upgrade.db"),
    sqlite = new Database(path),
    db = drizzle({ client: sqlite, schema })
  migrateWorkoutDatabase(db, sqlite, initial)
  sqlite.exec(`INSERT INTO exercise VALUES ('ex','Squat','squat','["quads"]','["barbell"]');
    INSERT INTO user_profile (id,goal,experience,equipment,sessions_per_week,session_length_min,units) VALUES ('profile','strength','beginner','["barbell"]',3,60,'kg');
    INSERT INTO program (id,name,weeks_total,sessions_per_week,ai_rationale) VALUES ('prog','Original',4,3,'Original rationale');
    INSERT INTO session_template (id,program_id,week_number,day_label,focus) VALUES ('session','prog',1,'Lower','strength');
    INSERT INTO planned_exercise (id,session_template_id,exercise_id,order_index,sets,rep_range,load_kg,rir_target,rest_seconds,coach_note) VALUES ('planned','session','ex',0,1,'8-12',42.5,2,60,'Original cue');
    INSERT INTO workout_log (id,session_template_id,started_at,completed_at,fatigue_rating,notes) VALUES ('run','session',1700000000,1700000100,3,'Original note');
    INSERT INTO set_log (id,workout_log_id,planned_exercise_id,set_number,weight_kg,reps,rir_actual,logged_at) VALUES ('s1','run','planned',1,42.5,12,2,1700000050),('s2','run','planned',1,45,12,3,1700000060);`)
  return { directory, path, sqlite, db }
}

describe("production migration runner", () => {
  it("preserves every original value including duplicate sets and survives a second file-backed startup", () => {
    const { sqlite, db, path } = fixture()
    const tables = [
      "exercise",
      "user_profile",
      "program",
      "session_template",
      "planned_exercise",
      "workout_log",
      "set_log",
    ]
    const before = tables.map(
      (table) =>
        sqlite.prepare(`SELECT * FROM ${table} ORDER BY id`).all() as Record<
          string,
          unknown
        >[]
    )
    migrateWorkoutDatabase(db, sqlite)
    tables.forEach((table, i) => {
      const rows = sqlite
        .prepare(`SELECT * FROM ${table} ORDER BY id`)
        .all() as Record<string, unknown>[]
      expect(rows).toHaveLength(before[i].length)
      rows.forEach((row, j) => expect(row).toMatchObject(before[i][j]))
    })
    expect(sqlite.pragma("foreign_key_check")).toEqual([])
    expect(sqlite.pragma("integrity_check", { simple: true })).toBe("ok")
    sqlite.close()
    const reopened = new Database(path)
    try {
      migrateWorkoutDatabase(drizzle({ client: reopened, schema }), reopened)
      expect(
        reopened
          .prepare("SELECT count(*) AS count FROM __drizzle_migrations")
          .get()
      ).toEqual({ count: 4 })
      expect(reopened.pragma("foreign_keys", { simple: true })).toBe(1)
    } finally {
      reopened.close()
    }
  })
  it("rolls back schema and ledger together on assertion failure and restores FK enforcement", () => {
    const { sqlite, db, path } = fixture()
    sqlite.pragma("foreign_keys = OFF")
    sqlite.exec(
      "UPDATE set_log SET planned_exercise_id = 'missing' WHERE id = 's2'"
    )
    expect(() => migrateWorkoutDatabase(db, sqlite)).toThrow()
    expect(sqlite.pragma("foreign_keys", { simple: true })).toBe(1)
    sqlite.close()
    const reopened = new Database(path)
    try {
      expect(
        reopened
          .prepare("SELECT count(*) AS count FROM __drizzle_migrations")
          .get()
      ).toEqual({ count: 2 })
      expect(
        reopened
          .prepare(
            "SELECT name FROM sqlite_master WHERE name='on_demand_workout'"
          )
          .get()
      ).toBeUndefined()
      expect(
        reopened.prepare("SELECT count(*) AS count FROM set_log").get()
      ).toEqual({ count: 2 })
      reopened.exec(
        "UPDATE set_log SET planned_exercise_id = 'planned' WHERE id = 's2'"
      )
      migrateWorkoutDatabase(drizzle({ client: reopened, schema }), reopened)
      expect(reopened.pragma("foreign_key_check")).toEqual([])
    } finally {
      reopened.close()
    }
  })

  it("upgrades saved flat workouts, v1 snapshots, logs and pending v1 starts", () => {
    const { sqlite, db } = fixture(3)
    const workoutId = crypto.randomUUID()
    const revisionId = crypto.randomUUID()
    const requestId = crypto.randomUUID()
    const prescriptionId = crypto.randomUUID()
    const workoutLogId = crypto.randomUUID()
    const title = "Legacy squat session"
    const constraints = {
      focus: "mixed",
      timeMinutes: 30,
      equipment: ["barbell"],
      energy: null,
      soreness: null,
    }
    const snapshot: OnDemandWorkoutRunSnapshotV1 = {
      version: 1,
      revisionId,
      title,
      units: "kg",
      loadPolicyVersion: 1,
      exercises: [
        {
          onDemandWorkoutExerciseId: prescriptionId,
          exerciseId: "ex",
          sets: 1,
          repRange: "8-12",
          loadKg: 42.5,
          loadBasis: "conservative_estimate",
          loadHistoryAt: null,
          rirTarget: 2,
          restSeconds: 60,
          coachNote: "Original cue",
        },
      ],
    }
    try {
      sqlite
        .prepare(
          "INSERT INTO on_demand_workout_generation_request (id, request_hash, input, context, status, quota_day, updated_at) VALUES (?, ?, ?, ?, 'saved', '2023-11-14', 1700000000)"
        )
        .run(
          requestId,
          requestId,
          JSON.stringify({ requestId, prompt: title }),
          JSON.stringify({
            constraints,
            profile: { experience: "beginner", units: "kg", directives: "" },
            library: [],
            baselines: {},
            recentHistory: [],
            nextPlannedSession: null,
          })
        )
      sqlite
        .prepare(
          "INSERT INTO on_demand_workout (id, generation_request_id) VALUES (?, ?)"
        )
        .run(workoutId, requestId)
      sqlite
        .prepare(
          "INSERT INTO on_demand_workout_revision (id, on_demand_workout_id, revision_number, title, prompt, constraints, focus, estimated_duration_seconds, reasoning, edit_kind) VALUES (?, ?, 1, ?, ?, ?, 'mixed', 348, 'Original rationale', 'generated')"
        )
        .run(revisionId, workoutId, title, title, JSON.stringify(constraints))
      sqlite
        .prepare(
          "INSERT INTO on_demand_workout_exercise (id, on_demand_workout_revision_id, exercise_id, order_index, sets, rep_range, load_kg, load_basis, rir_target, rest_seconds, coach_note) VALUES (?, ?, 'ex', 0, 1, '8-12', 42.5, 'conservative_estimate', 2, 60, 'Original cue')"
        )
        .run(prescriptionId, revisionId)
      sqlite
        .prepare(
          "INSERT INTO workout_log (id, on_demand_workout_revision_id, run_snapshot, started_at, completed_at) VALUES (?, ?, ?, 1700000000, 1700000100)"
        )
        .run(workoutLogId, revisionId, JSON.stringify(snapshot))
      sqlite
        .prepare(
          "INSERT INTO set_log (id, workout_log_id, on_demand_workout_exercise_id, set_number, weight_kg, reps, rir_actual, logged_at) VALUES ('legacy-set', ?, ?, 1, 42.5, 10, 2, 1700000050)"
        )
        .run(workoutLogId, prescriptionId)

      migrateWorkoutDatabase(db, sqlite)

      expect(db.select().from(schema.exercise).get()).toMatchObject({
        measurement: "reps",
        unilateral: false,
        onDemandOnly: false,
      })
      expect(
        db
          .select()
          .from(schema.setLog)
          .where(eq(schema.setLog.id, "legacy-set"))
          .get()
      ).toMatchObject({
        durationSeconds: null,
        reps: 10,
        rirActual: 2,
      })
      expect(getOnDemandWorkoutOperation(db, workoutId).snapshot.version).toBe(
        1
      )
      expect(getWorkoutRunOperation(db, workoutLogId)).toMatchObject({
        snapshot,
        persistedSets: [{ setLogId: "legacy-set", reps: 10, rirActual: 2 }],
      })
      const offline = startWorkoutOperation(db, {
        workoutLogId: crypto.randomUUID(),
        startedAt: new Date(1700000000000).toISOString(),
        intent: "offline_replay",
        source: {
          kind: "on_demand_workout",
          onDemandWorkoutId: workoutId,
          onDemandWorkoutRevisionId: revisionId,
        },
        onDemandWorkoutRunSnapshot: snapshot,
      })
      expect(offline.snapshot).toEqual(snapshot)
      const legacySet = {
        workoutLogId: offline.workoutLogId,
        prescriptionRef: offline.exercises[0].prescription.ref,
        setNumber: 1,
        weightKg: 42.5,
        reps: 10,
        rirActual: 2,
        loggedAt: new Date(1700000050000),
      }
      const saved = logSetOperation(db, legacySet)
      expect(logSetOperation(db, legacySet)).toEqual({
        setLogId: saved.setLogId,
        alreadyExisted: true,
      })
      expect(sqlite.pragma("foreign_key_check")).toEqual([])
    } finally {
      sqlite.close()
    }
  })
})
