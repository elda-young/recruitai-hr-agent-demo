import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { DEFAULT_SCORING, DEFAULT_THRESHOLDS, ruleVersion } from './config/index.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DATA_DIR = path.resolve(__dirname, '../../data')
const DB_PATH = process.env.RECRUITAI_DB || path.join(DATA_DIR, 'recruitai.db')

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true })

export const db = new DatabaseSync(DB_PATH)
db.exec('PRAGMA journal_mode = WAL')
db.exec('PRAGMA foreign_keys = ON')

export const DDL = `
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  job_title TEXT NOT NULL,
  department TEXT,
  recruiter_id TEXT,
  recruiter_name TEXT,
  hiring_manager_id TEXT,
  hiring_manager_name TEXT,
  headcount INTEGER DEFAULT 1,
  job_status TEXT NOT NULL DEFAULT 'recruiting',
  current_jd_version TEXT,
  required_skills TEXT,
  preferred_skills TEXT,
  experience_requirement TEXT,
  education_requirement TEXT,
  evaluation_dimensions TEXT,
  location TEXT,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS job_description_versions (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  jd_version TEXT NOT NULL,
  raw_file_url TEXT,
  raw_text TEXT,
  parsed_content TEXT,
  extracted_by TEXT,
  confirmed_by TEXT,
  confirmed_at TEXT,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS candidates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  current_company TEXT,
  city TEXT,
  source_type TEXT,
  owner_id TEXT,
  owner_name TEXT,
  tags TEXT,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS resumes (
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES candidates(id),
  file_url TEXT,
  file_name TEXT,
  file_hash TEXT,
  version_no INTEGER DEFAULT 1,
  parsed_content TEXT,
  parse_confidence REAL,
  parse_status TEXT DEFAULT 'pending',
  source_type TEXT,
  uploaded_by TEXT,
  uploaded_at TEXT
);

CREATE TABLE IF NOT EXISTS candidate_applications (
  id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL REFERENCES candidates(id),
  job_id TEXT NOT NULL REFERENCES jobs(id),
  resume_id TEXT,
  match_score INTEGER,
  current_stage TEXT DEFAULT 'resume_screen',
  application_status TEXT DEFAULT 'active',
  owner_id TEXT,
  owner_name TEXT,
  last_match_at TEXT,
  last_event_at TEXT,
  created_at TEXT,
  updated_at TEXT,
  UNIQUE (candidate_id, job_id)
);

CREATE TABLE IF NOT EXISTS match_assessments (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES candidate_applications(id),
  candidate_id TEXT,
  job_id TEXT,
  resume_id TEXT,
  jd_version TEXT,
  match_score INTEGER,
  dimension_scores TEXT,
  strengths TEXT,
  gaps TEXT,
  rule_config_version TEXT,
  review_required INTEGER DEFAULT 0,
  generated_by TEXT DEFAULT 'ai',
  generated_at TEXT
);

CREATE TABLE IF NOT EXISTS interview_records (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES candidate_applications(id),
  round TEXT,
  scheduled_at TEXT,
  completed_at TEXT,
  interviewer_names TEXT,
  interview_status TEXT DEFAULT 'scheduled',
  result TEXT,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS interview_evaluations (
  id TEXT PRIMARY KEY,
  interview_id TEXT,
  application_id TEXT NOT NULL REFERENCES candidate_applications(id),
  interviewer_id TEXT,
  interviewer_name TEXT,
  overall_comment TEXT,
  strengths TEXT,
  improvement_areas TEXT,
  evidence_examples TEXT,
  recommendation TEXT,
  dimension_scores TEXT,
  source_type TEXT,
  source_message_id TEXT,
  review_status TEXT DEFAULT 'pending',
  version_no INTEGER DEFAULT 1,
  evaluated_at TEXT,
  submitted_at TEXT,
  created_at TEXT,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS recruitment_events (
  id TEXT PRIMARY KEY,
  candidate_id TEXT,
  application_id TEXT NOT NULL REFERENCES candidate_applications(id),
  job_id TEXT,
  event_type TEXT,
  round TEXT,
  result TEXT,
  occurred_at TEXT,
  normalized_date TEXT,
  normalized_time TEXT,
  normalized_datetime TEXT,
  time_precision TEXT,
  time_resolution TEXT,
  raw_time_text TEXT,
  evidence TEXT,
  source_message_id TEXT,
  field_confidence REAL,
  review_status TEXT DEFAULT 'confirmed',
  superseded_by TEXT,
  reason TEXT,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS ingested_messages (
  id TEXT PRIMARY KEY,
  source_type TEXT NOT NULL,
  chat_id TEXT,
  chat_name TEXT,
  sender TEXT,
  sent_at TEXT NOT NULL,
  content TEXT NOT NULL,
  msg_type TEXT DEFAULT 'text',
  attachment TEXT,
  dedup_key TEXT UNIQUE,
  ingest_status TEXT DEFAULT 'parsing',
  parse_result TEXT,
  parse_error TEXT,
  parse_engine TEXT,
  parsed_at TEXT,
  written_at TEXT,
  ignored_at TEXT,
  write_summary TEXT,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS review_tasks (
  id TEXT PRIMARY KEY,
  task_type TEXT NOT NULL,
  source TEXT NOT NULL,
  source_message_id TEXT,
  conflict_id TEXT,
  target_type TEXT,
  target_id TEXT,
  candidate_id TEXT,
  application_id TEXT,
  field_name TEXT,
  ai_value TEXT,
  system_value TEXT,
  doc_value TEXT,
  conflict_type TEXT,
  system_updated_at TEXT,
  doc_edited_at TEXT,
  doc_edited_by TEXT,
  confidence REAL,
  evidence TEXT,
  reason TEXT,
  suggest TEXT,
  impact TEXT,
  status TEXT DEFAULT 'pending',
  resolution_way TEXT,
  resolution_reason TEXT,
  created_at TEXT,
  sla_due_at TEXT,
  resolved_at TEXT,
  rolled_back_at TEXT,
  assigned_to TEXT,
  resolved_by TEXT,
  batch_id TEXT
);

CREATE TABLE IF NOT EXISTS sync_logs (
  id TEXT PRIMARY KEY,
  direction TEXT,
  sheet_name TEXT,
  records INTEGER DEFAULT 0,
  success_count INTEGER DEFAULT 0,
  fail_count INTEGER DEFAULT 0,
  error_detail TEXT,
  retry_count INTEGER DEFAULT 0,
  operator TEXT,
  object_ref TEXT,
  field_name TEXT,
  system_value TEXT,
  doc_value TEXT,
  conflict_type TEXT,
  resolution_result TEXT,
  resolved_by TEXT,
  resolved_at TEXT,
  rule_version TEXT,
  rollback_ref TEXT,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS chat_mappings (
  chat_id TEXT PRIMARY KEY,
  chat_name TEXT,
  job_id TEXT REFERENCES jobs(id),
  enabled INTEGER DEFAULT 1,
  last_message_at TEXT
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  actor TEXT,
  action TEXT,
  object_type TEXT,
  object_id TEXT,
  field_name TEXT,
  old_value TEXT,
  new_value TEXT,
  reason TEXT,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_applications_candidate ON candidate_applications(candidate_id);
CREATE INDEX IF NOT EXISTS idx_applications_job ON candidate_applications(job_id);
CREATE INDEX IF NOT EXISTS idx_applications_stage ON candidate_applications(current_stage);
CREATE INDEX IF NOT EXISTS idx_match_application ON match_assessments(application_id);
CREATE INDEX IF NOT EXISTS idx_match_job_score ON match_assessments(job_id, match_score);
CREATE INDEX IF NOT EXISTS idx_eval_interview ON interview_evaluations(interview_id);
CREATE INDEX IF NOT EXISTS idx_eval_application ON interview_evaluations(application_id);
CREATE INDEX IF NOT EXISTS idx_eval_interviewer ON interview_evaluations(interviewer_id);
CREATE INDEX IF NOT EXISTS idx_events_application ON recruitment_events(application_id, occurred_at);
CREATE INDEX IF NOT EXISTS idx_events_candidate ON recruitment_events(candidate_id);
CREATE INDEX IF NOT EXISTS idx_resumes_candidate ON resumes(candidate_id);
CREATE INDEX IF NOT EXISTS idx_resumes_hash ON resumes(file_hash);
CREATE INDEX IF NOT EXISTS idx_tasks_source ON review_tasks(source, status);
CREATE INDEX IF NOT EXISTS idx_tasks_message ON review_tasks(source_message_id);
CREATE INDEX IF NOT EXISTS idx_tasks_conflict ON review_tasks(conflict_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status_type ON review_tasks(status, task_type);
CREATE INDEX IF NOT EXISTS idx_messages_status ON ingested_messages(ingest_status, sent_at);
`

export function migrate() {
  db.exec(DDL)
}

migrate()

export function all(sql, params = []) {
  return db.prepare(sql).all(...params)
}
export function get(sql, params = []) {
  return db.prepare(sql).get(...params) || null
}
export function run(sql, params = []) {
  return db.prepare(sql).run(...params)
}
export function tx(fn) {
  db.exec('BEGIN')
  try {
    const out = fn()
    db.exec('COMMIT')
    return out
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}
export function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
}

const jsonParse = (v, fallback) => {
  if (v === null || v === undefined || v === '') return fallback
  try { return JSON.parse(v) } catch { return fallback }
}
export { jsonParse }
export const json = (v) => JSON.stringify(v ?? null)

export function getSetting(key, fallback = null) {
  const row = get('SELECT value FROM app_settings WHERE key = ?', [key])
  if (!row) return fallback
  return jsonParse(row.value, fallback)
}
export function setSetting(key, value) {
  run(
    `INSERT INTO app_settings(key, value, updated_at) VALUES(?,?,?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [key, JSON.stringify(value ?? null), new Date().toISOString()],
  )
}

export function effectiveScoring() {
  const override = getSetting('scoring_override')
  if (!override) return { scoring: DEFAULT_SCORING, version: ruleVersion(DEFAULT_SCORING), overridden: false }
  const merged = { ...DEFAULT_SCORING, ...override }
  return { scoring: merged, version: ruleVersion(merged), overridden: true }
}
export function effectiveThresholds() {
  const override = getSetting('thresholds_override')
  if (!override) return { thresholds: DEFAULT_THRESHOLDS, version: ruleVersion(DEFAULT_THRESHOLDS) }
  const merged = { ...DEFAULT_THRESHOLDS, ...override }
  return { thresholds: merged, version: ruleVersion(merged) }
}

export function audit(actor, action, objectType, objectId, field = null, oldValue = null, newValue = null, reason = null) {
  run(
    'INSERT INTO audit_log(id,actor,action,object_type,object_id,field_name,old_value,new_value,reason,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
    [uid('aud'), actor || '周敏', action, objectType, objectId, field,
      oldValue == null ? null : String(oldValue), newValue == null ? null : String(newValue), reason, new Date().toISOString()],
  )
}
