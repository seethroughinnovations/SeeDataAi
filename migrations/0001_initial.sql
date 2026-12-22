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
