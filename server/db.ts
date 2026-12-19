import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import demo from "./seed/demo.json";

let connection: DatabaseSync | undefined;

export function db(): DatabaseSync {
  if (connection) return connection;
  const path = process.env.DATABASE_PATH || "./data/formsight.sqlite";
  if (path !== ":memory:") mkdirSync(dirname(resolve(path)), { recursive: true });
  const database = new DatabaseSync(path);
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS migrations (version INTEGER PRIMARY KEY);
  `);
  if (!database.prepare("SELECT version FROM migrations WHERE version = 1").get()) {
    database.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE surveys (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL, createdAt TEXT NOT NULL);
      CREATE TABLE forms (id TEXT PRIMARY KEY, surveyId TEXT NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
        title TEXT NOT NULL, description TEXT NOT NULL, fields TEXT NOT NULL, createdAt TEXT NOT NULL, version INTEGER NOT NULL);
      CREATE TABLE responses (id TEXT PRIMARY KEY, surveyId TEXT NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
        formId TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE, submittedAt TEXT NOT NULL, answers TEXT NOT NULL, fields TEXT NOT NULL);
      CREATE INDEX responses_form_date ON responses(formId, submittedAt DESC);
      CREATE INDEX responses_survey ON responses(surveyId);
      CREATE INDEX forms_survey ON forms(surveyId);
      CREATE TABLE reports (id TEXT PRIMARY KEY, surveyId TEXT NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
        formId TEXT REFERENCES forms(id) ON DELETE CASCADE, generatedAt TEXT NOT NULL, responseCount INTEGER NOT NULL, data TEXT NOT NULL);
      CREATE TABLE sessions (tokenHash TEXT PRIMARY KEY, expiresAt INTEGER NOT NULL);
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      INSERT INTO migrations VALUES (1);
      COMMIT;
    `);
  }
  if (!database.prepare("SELECT version FROM migrations WHERE version = 2").get()) {
    database.exec(`BEGIN IMMEDIATE;
      CREATE TABLE documents (id TEXT PRIMARY KEY, title TEXT NOT NULL, blocks TEXT NOT NULL, version INTEGER NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL);
      INSERT INTO migrations VALUES (2); COMMIT;`);
  }
  if (!database.prepare("SELECT version FROM migrations WHERE version = 3").get()) {
    database.exec(`BEGIN IMMEDIATE;
      CREATE TABLE link_events (
        id TEXT PRIMARY KEY,
        surveyId TEXT NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
        formId TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        at TEXT NOT NULL,
        visitorKey TEXT NOT NULL DEFAULT '',
        referrer TEXT NOT NULL DEFAULT '',
        utmSource TEXT NOT NULL DEFAULT '',
        utmMedium TEXT NOT NULL DEFAULT '',
        utmCampaign TEXT NOT NULL DEFAULT '',
        userAgent TEXT NOT NULL DEFAULT '',
        device TEXT NOT NULL DEFAULT 'unknown'
      );
      CREATE INDEX link_events_survey_at ON link_events(surveyId, at DESC);
      CREATE INDEX link_events_form_at ON link_events(formId, at DESC);
      CREATE INDEX link_events_survey_type ON link_events(surveyId, type);
      INSERT INTO migrations VALUES (3); COMMIT;`);
  }
  if (!database.prepare("SELECT version FROM migrations WHERE version = 4").get()) {
    database.exec(`BEGIN IMMEDIATE;
      CREATE TABLE data_sources (
        id TEXT PRIMARY KEY,
        surveyId TEXT NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        fields TEXT NOT NULL,
        createdAt TEXT NOT NULL
      );
      CREATE TABLE data_rows (
        id TEXT PRIMARY KEY,
        surveyId TEXT NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
        sourceId TEXT NOT NULL REFERENCES data_sources(id) ON DELETE CASCADE,
        submittedAt TEXT NOT NULL,
        answers TEXT NOT NULL
      );
      CREATE INDEX data_sources_survey ON data_sources(surveyId);
      CREATE INDEX data_rows_source_date ON data_rows(sourceId, submittedAt DESC);
      CREATE INDEX data_rows_survey ON data_rows(surveyId);
      INSERT INTO migrations VALUES (4); COMMIT;`);
  }
  connection = database;
  if (process.env.NODE_ENV === "development" && !database.prepare("SELECT value FROM settings WHERE key = 'demo-seeded'").get()) {
    transaction(() => {
      const survey = database.prepare("INSERT OR IGNORE INTO surveys VALUES (?, ?, ?, ?)");
      const form = database.prepare("INSERT OR IGNORE INTO forms VALUES (?, ?, ?, ?, ?, ?, ?)");
      const response = database.prepare("INSERT OR IGNORE INTO responses VALUES (?, ?, ?, ?, ?, ?)");
      for (const s of demo.surveys) survey.run(s.id, s.name, s.description, s.createdAt);
      for (const f of demo.forms) form.run(f.id, f.surveyId, f.title, f.description, JSON.stringify(f.fields), f.createdAt, 1);
      for (const r of demo.responses) {
        const f = demo.forms.find(item => item.id === r.formId);
        response.run(r.id, r.surveyId, r.formId, r.submittedAt, JSON.stringify(r.answers), JSON.stringify(f?.fields || []));
      }
      database.prepare("INSERT INTO settings VALUES ('demo-seeded', '1')").run();
    });
  }
  if (!database.prepare("SELECT value FROM settings WHERE key = 'link-events-demo-cleared'").get()) {
    database.prepare("DELETE FROM link_events WHERE visitorKey LIKE 'demo_%'").run();
    database.prepare("INSERT OR IGNORE INTO settings VALUES ('link-events-demo-cleared', '1')").run();
    database.prepare("DELETE FROM settings WHERE key = 'link-events-seeded'").run();
  }
  return database;
}

export function transaction<T>(operation: () => T): T {
  const database = db();
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = operation();
    database.exec("COMMIT");
    return result;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}
