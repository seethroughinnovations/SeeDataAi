import { AsyncLocalStorage } from "node:async_hooks";
import demo from "./seed/demo.json";

type SqlValue = string | number | bigint | null | Uint8Array;
type Row = Record<string, unknown>;

interface RunResult {
  changes: number;
}

interface Statement {
  get(...params: SqlValue[]): Promise<Row | undefined>;
  all(...params: SqlValue[]): Promise<Row[]>;
  run(...params: SqlValue[]): Promise<RunResult>;
}

interface Database {
  kind: "d1" | "sqlite";
  prepare(sql: string): Statement;
  exec(sql: string): Promise<void>;
  batch(statements: BatchStatement[]): Promise<RunResult[]>;
}

export interface BatchStatement {
  sql: string;
  params?: SqlValue[];
}

interface D1Statement {
  bind(...params: SqlValue[]): D1Statement;
  first<T = Row>(): Promise<T | null>;
  all<T = Row>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}

interface D1Database {
  prepare(sql: string): D1Statement;
  exec(sql: string): Promise<unknown>;
  batch(statements: D1Statement[]): Promise<{ meta: { changes: number } }[]>;
}

const schema = `
CREATE TABLE IF NOT EXISTS migrations (version INTEGER PRIMARY KEY);
CREATE TABLE IF NOT EXISTS surveys (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL, createdAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS forms (id TEXT PRIMARY KEY, surveyId TEXT NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
  title TEXT NOT NULL, description TEXT NOT NULL, fields TEXT NOT NULL, createdAt TEXT NOT NULL, version INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS responses (id TEXT PRIMARY KEY, surveyId TEXT NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
  formId TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE, submittedAt TEXT NOT NULL, answers TEXT NOT NULL, fields TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS responses_form_date ON responses(formId, submittedAt DESC);
CREATE INDEX IF NOT EXISTS responses_survey ON responses(surveyId);
CREATE INDEX IF NOT EXISTS forms_survey ON forms(surveyId);
CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY, surveyId TEXT NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
  formId TEXT REFERENCES forms(id) ON DELETE CASCADE, generatedAt TEXT NOT NULL, responseCount INTEGER NOT NULL, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (tokenHash TEXT PRIMARY KEY, expiresAt INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY, title TEXT NOT NULL, blocks TEXT NOT NULL, version INTEGER NOT NULL, createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS link_events (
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
CREATE INDEX IF NOT EXISTS link_events_survey_at ON link_events(surveyId, at DESC);
CREATE INDEX IF NOT EXISTS link_events_form_at ON link_events(formId, at DESC);
CREATE INDEX IF NOT EXISTS link_events_survey_type ON link_events(surveyId, type);
CREATE TABLE IF NOT EXISTS data_sources (
  id TEXT PRIMARY KEY,
  surveyId TEXT NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  fields TEXT NOT NULL,
  createdAt TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS data_rows (
  id TEXT PRIMARY KEY,
  surveyId TEXT NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
  sourceId TEXT NOT NULL REFERENCES data_sources(id) ON DELETE CASCADE,
  submittedAt TEXT NOT NULL,
  answers TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS data_sources_survey ON data_sources(surveyId);
CREATE INDEX IF NOT EXISTS data_rows_source_date ON data_rows(sourceId, submittedAt DESC);
CREATE INDEX IF NOT EXISTS data_rows_survey ON data_rows(surveyId);
INSERT OR IGNORE INTO migrations VALUES (1), (2), (3), (4);
`;

let connection: Promise<Database> | undefined;
const transactionContext = new AsyncLocalStorage<{ active: boolean }>();

function d1Database(database: D1Database): Database {
  return {
    kind: "d1",
    prepare(sql) {
      const statement = (params: SqlValue[]) => database.prepare(sql).bind(...params);
      return {
        async get(...params) {
          return (await statement(params).first()) ?? undefined;
        },
        async all(...params) {
          return (await statement(params).all()).results;
        },
        async run(...params) {
          const result = await statement(params).run();
          return { changes: Number(result.meta.changes || 0) };
        },
      };
    },
    async exec(sql) {
      await database.exec(sql);
    },
    async batch(statements) {
      if (!statements.length) return [];
      const results = await database.batch(statements.map(item => database.prepare(item.sql).bind(...(item.params || []))));
      return results.map(result => ({ changes: Number(result.meta.changes || 0) }));
    },
  };
}

async function cloudflareDatabase(): Promise<D1Database | undefined> {
  try {
    const workers = await import(/* @vite-ignore */ "cloudflare:workers");
    const env = (workers as { env?: { DB?: D1Database } }).env;
    return env?.DB;
  } catch {
    return undefined;
  }
}

async function openSqlite(): Promise<Database> {
  const { DatabaseSync } = await import("node:sqlite");
  const { mkdirSync } = await import("node:fs");
  const { dirname, resolve } = await import("node:path");
  const path = process.env.DATABASE_PATH || "./data/formsight.sqlite";
  if (path !== ":memory:") mkdirSync(dirname(resolve(path)), { recursive: true });
  const database = new DatabaseSync(path);
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `);
  database.exec(schema);

  let tail: Promise<void> = Promise.resolve();
  function exclusive<T>(operation: () => T | Promise<T>): Promise<T> {
    if (transactionContext.getStore()?.active) return Promise.resolve().then(operation);
    const result = tail.then(operation, operation);
    tail = result.then(() => undefined, () => undefined);
    return result;
  }

  return {
    kind: "sqlite",
    prepare(sql) {
      const statement = database.prepare(sql);
      return {
        get: (...params) => exclusive(() => statement.get(...params) as Row | undefined),
        all: (...params) => exclusive(() => statement.all(...params) as Row[]),
        run: (...params) => exclusive(() => ({ changes: Number(statement.run(...params).changes) })),
      };
    },
    exec: sql => exclusive(() => { database.exec(sql); }),
    batch: statements => exclusive(() => {
      const inTransaction = transactionContext.getStore()?.active;
      if (!inTransaction) database.exec("BEGIN IMMEDIATE");
      try {
        const results = statements.map(item => ({ changes: Number(database.prepare(item.sql).run(...(item.params || [])).changes) }));
        if (!inTransaction) database.exec("COMMIT");
        return results;
      } catch (error) {
        if (!inTransaction) database.exec("ROLLBACK");
        throw error;
      }
    }),
    async transaction<T>(operation: () => Promise<T>): Promise<T> {
      return exclusive(() => transactionContext.run({ active: true }, async () => {
        database.exec("BEGIN IMMEDIATE");
        try {
          const result = await operation();
          database.exec("COMMIT");
          return result;
        } catch (error) {
          database.exec("ROLLBACK");
          throw error;
        }
      }));
    },
  } as Database;
}

async function initialize(): Promise<Database> {
  const d1 = process.env.NODE_ENV === "production" ? await cloudflareDatabase() : undefined;
  if (d1) {
    const database = d1Database(d1);
    let schemaReady = false;
    try {
      schemaReady = Boolean(await database.prepare("SELECT version FROM migrations WHERE version = 4").get());
    } catch {
      schemaReady = false;
    }
    if (!schemaReady) {
      await database.batch(schema.split(";").map(sql => sql.trim()).filter(Boolean).map(sql => ({ sql })));
    }
    if (!(await database.prepare("SELECT value FROM settings WHERE key = 'link-events-demo-cleared'").get())) {
      await database.batch([
        { sql: "DELETE FROM link_events WHERE visitorKey LIKE 'demo_%'" },
        { sql: "INSERT OR IGNORE INTO settings VALUES ('link-events-demo-cleared', '1')" },
        { sql: "DELETE FROM settings WHERE key = 'link-events-seeded'" },
      ]);
    }
    return database;
  }

  const database = await openSqlite();
  if (process.env.NODE_ENV === "development" && !(await database.prepare("SELECT value FROM settings WHERE key = 'demo-seeded'").get())) {
    await database.batch([
      ...demo.surveys.map(s => ({ sql: "INSERT OR IGNORE INTO surveys VALUES (?, ?, ?, ?)", params: [s.id, s.name, s.description, s.createdAt] })),
      ...demo.forms.map(f => ({ sql: "INSERT OR IGNORE INTO forms VALUES (?, ?, ?, ?, ?, ?, ?)", params: [f.id, f.surveyId, f.title, f.description, JSON.stringify(f.fields), f.createdAt, 1] })),
      ...demo.responses.map(r => {
        const f = demo.forms.find(item => item.id === r.formId);
        return { sql: "INSERT OR IGNORE INTO responses VALUES (?, ?, ?, ?, ?, ?)", params: [r.id, r.surveyId, r.formId, r.submittedAt, JSON.stringify(r.answers), JSON.stringify(f?.fields || [])] };
      }),
      { sql: "INSERT INTO settings VALUES ('demo-seeded', '1')" },
    ]);
  }
  if (!(await database.prepare("SELECT value FROM settings WHERE key = 'link-events-demo-cleared'").get())) {
    await database.batch([
      { sql: "DELETE FROM link_events WHERE visitorKey LIKE 'demo_%'" },
      { sql: "INSERT OR IGNORE INTO settings VALUES ('link-events-demo-cleared', '1')" },
      { sql: "DELETE FROM settings WHERE key = 'link-events-seeded'" },
    ]);
  }
  return database;
}

export function db(): Promise<Database> {
  if (!connection) {
    connection = initialize().catch(error => {
      connection = undefined;
      throw error;
    });
  }
  return connection;
}

export async function transaction<T>(operation: () => Promise<T> | T): Promise<T> {
  const database = await db() as Database & { transaction?: <R>(operation: () => Promise<R>) => Promise<R> };
  if (database.transaction) return database.transaction(async () => operation());
  // D1 rejects BEGIN/COMMIT. Callers that need atomic writes use batch().
  return operation();
}

export async function batch(statements: BatchStatement[]): Promise<RunResult[]> {
  return (await db()).batch(statements);
}
