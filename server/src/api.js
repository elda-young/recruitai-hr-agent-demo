// HTTP API：严格对应 PRD 7.1 的接口面，演示版按需收敛实现
import express from 'express'
import {
  all, get, run, uid, json, jsonParse, audit, setSetting, getSetting,
  effectiveScoring, effectiveThresholds, tx,
} from './db.js'
import { ENUMS, LABELS, TIME_ENUMS, STAGE_ORDER, SHEET_DEFS, ROLE, stageTone } from './config/constants.js'
import { SCHEMA_VERSION, DICTIONARY_VERSION, PROMPT_VERSION, STAGE_RULES } from './config/index.js'
import { computeMatch, latestReport, matchHistory } from './engine/matching.js'
import {
  ingestMessage, runParse, writeMessage, ignoreMessage, restoreMessage,
  retryMessage, manualEntry, messageTasks, validateStage, fieldLabel,
} from './engine/pipeline.js'
import { providerInfo } from './engine/llm.js'

export const api = express.Router()

const now = () => new Date().toISOString()
const clampInt = (v, min, max, dflt) => {
  const n = Number(v)
  if (!Number.isFinite(n)) return dflt
  return Math.max(min, Math.min(max, Math.round(n)))
}
const daysBetween = (a, b = Date.now()) => Math.floor((new Date(b).getTime() - new Date(a).getTime()) / 86400000)

function appRow(row) {
  if (!row) return null
  return {
    ...row,
    stage_label: LABELS.stage[row.current_stage] || row.current_stage,
    status_label: LABELS.application_status[row.application_status] || row.application_status,
    stage_tone: stageTone(row.current_stage),
    high_review: !!row.review_required,
    days_since_event: row.last_event_at ? daysBetween(row.last_event_at) : null,
  }
}

function taskRow(row) {
  if (!row) return null
  const due = row.sla_due_at ? new Date(row.sla_due_at).getTime() : null
  return {
    ...row,
    task_label: LABELS.task_type[row.task_type] || row.task_type,
    field_label: row.field_name ? fieldLabel(row.field_name) : null,
    overdue_hours: due ? Math.max(0, Math.round((Date.now() - due) / 3600_000)) : 0,
    sla_state: due && Date.now() > due ? (Date.now() - due > 24 * 3600_000 ? 'red' : 'amber') : 'normal',
  }
}

function messageRow(row) {
  const tasks = all("SELECT task_type, status FROM review_tasks WHERE source_message_id = ?", [row.id])
  const pending = tasks.filter((t) => t.status === 'pending')
  const draft = jsonParse(row.parse_result, null)
  return {
    ...row,
    attachment: jsonParse(row.attachment, null),
    parse_result: draft,
    write_summary: jsonParse(row.write_summary, null),
    status_label: LABELS.ingest_status[row.ingest_status] || row.ingest_status,
    source_label: LABELS.message_source[row.source_type] || row.source_type,
    candidate_name: draft?.candidate?.name || null,
    job_title: draft?.job?.title || null,
    summary: draft?.summary || row.content.slice(0, 40),
    task_counts: {
      pending: pending.length,
      field_review: pending.filter((t) => t.task_type === 'field_review').length,
      missing_info: pending.filter((t) => t.task_type === 'missing_info').length,
      conflict: pending.filter((t) => t.task_type === 'conflict').length,
    },
  }
}

function applicationRef(id) {
  return get(
    `SELECT a.*, c.name AS candidate_name, c.phone, c.email, c.current_company, j.job_title, j.job_status
     FROM candidate_applications a JOIN candidates c ON c.id = a.candidate_id JOIN jobs j ON j.id = a.job_id
     WHERE a.id = ?`,
    [id],
  )
}

function createEvent({ candidateId, applicationId, jobId, eventType, round = null, result = null, occurredAt, evidence, reason = null, messageId = null }) {
  const d = occurredAt ? occurredAt.slice(0, 10) : null
  run(
    `INSERT INTO recruitment_events(id,candidate_id,application_id,job_id,event_type,round,result,occurred_at,normalized_date,normalized_time,normalized_datetime,time_precision,time_resolution,raw_time_text,evidence,source_message_id,field_confidence,review_status,reason,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [uid('EVT'), candidateId, applicationId, jobId, eventType, round, result, occurredAt,
      d, null, occurredAt, 'date_time', 'resolved', '人工/系统操作', evidence, messageId, 1, 'confirmed', reason, now()],
  )
}

// ---------- meta ----------
api.get('/health', (req, res) => res.json({ ok: true, ts: now() }))
api.get('/meta', (req, res) => {
  const { scoring, version } = effectiveScoring()
  const { thresholds } = effectiveThresholds()
  const counts = {
    jobs: get('SELECT COUNT(*) n FROM jobs').n,
    candidates: get('SELECT COUNT(*) n FROM candidates').n,
    applications: get('SELECT COUNT(*) n FROM candidate_applications').n,
  }
  res.json({
    enums: ENUMS,
    labels: LABELS,
    timeEnums: TIME_ENUMS,
    stageOrder: STAGE_ORDER,
    stageRules: STAGE_RULES,
    scoring,
    thresholds,
    sheets: SHEET_DEFS,
    role: ROLE,
    provider: providerInfo(),
    demo_mode: true,
    counts,
    versions: {
      schema_version: SCHEMA_VERSION,
      dictionary_version: DICTIONARY_VERSION,
      prompt_version: PROMPT_VERSION,
      rule_config_version: version,
    },
    now: now(),
  })
})

// ---------- dashboard ----------
api.get('/dashboard', (req, res) => {
  const jobId = req.query.job_id || null
  const apps = all(
    `SELECT a.*, c.name, j.job_title FROM candidate_applications a
     JOIN candidates c ON c.id = a.candidate_id JOIN jobs j ON j.id = a.job_id
     ${jobId ? 'WHERE a.job_id = ?' : ''}`,
    jobId ? [jobId] : [],
  )
  const idx = (s) => STAGE_ORDER.indexOf(s)
  const reached = (n) => apps.filter((a) => idx(a.current_stage) >= n || a.application_status === 'hired').length
  const funnel = [
    { key: 'applied', label: '收到申请', count: apps.length },
    { key: 'interview_1', label: '进入一面', count: reached(3) },
    { key: 'interview_2', label: '进入二面', count: reached(4) },
    { key: 'hr_interview', label: '进入 HR 面', count: reached(6) },
    { key: 'offer', label: '进入 Offer', count: Math.max(reached(7), apps.filter((a) => a.application_status === 'hired').length) },
    { key: 'hired', label: '已入职', count: apps.filter((a) => a.application_status === 'hired' || a.current_stage === 'hired').length },
  ]
  const buckets = [
    { key: '90+', label: '90 分以上', min: 90, max: 100 },
    { key: '80-89', label: '80-89 分', min: 80, max: 89 },
    { key: '70-79', label: '70-79 分', min: 70, max: 79 },
    { key: '60-69', label: '60-69 分', min: 60, max: 69 },
    { key: '<60', label: '60 分以下', min: 0, max: 59 },
  ].map((b) => ({ ...b, count: apps.filter((a) => a.match_score != null && a.match_score >= b.min && a.match_score <= b.max).length }))

  const followUps = all(
    `SELECT a.*, c.name, j.job_title, CAST(julianday('now') - julianday(a.last_event_at) AS INTEGER) AS days,
       (SELECT COUNT(*) FROM review_tasks t WHERE t.application_id = a.id AND t.status = 'pending') AS pending_tasks,
       (SELECT t.task_type FROM review_tasks t WHERE t.application_id = a.id AND t.status = 'pending' ORDER BY t.created_at LIMIT 1) AS main_task
     FROM candidate_applications a JOIN candidates c ON c.id = a.candidate_id JOIN jobs j ON j.id = a.job_id
     WHERE a.application_status = 'active' AND a.current_stage NOT IN ('hired') ${jobId ? 'AND a.job_id = ?' : ''}
     ORDER BY COALESCE(days, 0) DESC, pending_tasks DESC LIMIT 8`,
    jobId ? [jobId] : [],
  ).map((r) => ({ ...r, stage_label: LABELS.stage[r.current_stage], days: Math.max(0, r.days || 0) }))

  const upcoming = all(
    `SELECT i.*, c.name, j.job_title FROM interview_records i
     JOIN candidate_applications a ON a.id = i.application_id
     JOIN candidates c ON c.id = a.candidate_id JOIN jobs j ON j.id = a.job_id
     WHERE i.interview_status = 'scheduled' ${jobId ? 'AND a.job_id = ?' : ''}
     ORDER BY i.scheduled_at ASC LIMIT 5`,
    jobId ? [jobId] : [],
  ).map((r) => ({ ...r, round_label: LABELS.interview_round[r.round] || r.round }))

  const jobsSummary = all(
    `SELECT j.id, j.job_title, j.department, j.job_status, j.headcount, j.current_jd_version,
       COUNT(a.id) AS applications,
       SUM(CASE WHEN a.match_score >= 80 THEN 1 ELSE 0 END) AS high_matches,
       SUM(CASE WHEN a.current_stage LIKE 'interview%' OR a.current_stage = 'hr_interview' THEN 1 ELSE 0 END) AS interviewing,
       ROUND(AVG(a.match_score)) AS avg_score
     FROM jobs j LEFT JOIN candidate_applications a ON a.job_id = j.id
     WHERE j.job_status = 'recruiting'
     GROUP BY j.id ORDER BY applications DESC`,
  )

  const pendingTasks = get("SELECT COUNT(*) n FROM review_tasks WHERE status='pending' AND source='inbox_msg'").n
  const docConflicts = get("SELECT COUNT(*) n FROM review_tasks WHERE status='pending' AND source='doc_sync'").n
  const openTasks = get("SELECT COUNT(*) n FROM review_tasks WHERE status='pending' AND task_type IN ('missing_info','conflict') AND source='inbox_msg'").n
  const reviewMessages = get("SELECT COUNT(*) n FROM ingested_messages WHERE ingest_status='review'").n

  const recentEvents = all(
    `SELECT e.*, c.name, j.job_title FROM recruitment_events e
     LEFT JOIN candidates c ON c.id = e.candidate_id LEFT JOIN jobs j ON j.id = e.job_id
     ORDER BY e.occurred_at DESC LIMIT 6`,
  ).map((r) => ({ ...r, event_label: LABELS.event_type[r.event_type] || r.event_type, round_label: LABELS.interview_round[r.round] || r.round }))

  const evaluationGaps = get(
    `SELECT COUNT(*) n FROM interview_records i WHERE i.interview_status='completed'
      AND NOT EXISTS (SELECT 1 FROM interview_evaluations v WHERE v.interview_id = i.id)`,
  ).n

  res.json({
    totals: {
      jobs: get("SELECT COUNT(*) n FROM jobs WHERE job_status='recruiting'").n,
      candidates: get('SELECT COUNT(*) n FROM candidates').n,
      applications: apps.length,
      high_matches: apps.filter((a) => a.match_score >= 80).length,
      pending_tasks: pendingTasks,
      doc_conflicts: docConflicts,
      open_items: openTasks,
      review_messages: reviewMessages,
      evaluation_gaps: evaluationGaps,
    },
    funnel,
    buckets,
    follow_ups: followUps,
    upcoming,
    jobs_summary: jobsSummary,
    recent_events: recentEvents,
    sync: {
      last_sync_at: getSetting('last_sync_at'),
      doc: getSetting('tencent_doc'),
      conflicts: docConflicts,
      sheets: SHEET_DEFS.length,
    },
  })
})

// ---------- jobs ----------
api.get('/jobs', (req, res) => {
  const status = req.query.status || 'all'
  const q = (req.query.q || '').trim()
  let sql = `SELECT j.*,
    (SELECT COUNT(*) FROM candidate_applications a WHERE a.job_id = j.id) AS applications,
    (SELECT COUNT(*) FROM candidate_applications a WHERE a.job_id = j.id AND a.match_score >= 80) AS high_matches,
    (SELECT COUNT(*) FROM candidate_applications a WHERE a.job_id = j.id AND a.current_stage LIKE 'interview%') AS interviewing,
    (SELECT ROUND(AVG(a.match_score)) FROM candidate_applications a WHERE a.job_id = j.id) AS avg_score
    FROM jobs j WHERE 1=1`
  const params = []
  if (status !== 'all') { sql += ' AND j.job_status = ?'; params.push(status) }
  if (q) { sql += ' AND (j.job_title LIKE ? OR j.department LIKE ?)'; params.push(`%${q}%`, `%${q}%`) }
  sql += ' ORDER BY CASE j.job_status WHEN \'recruiting\' THEN 0 WHEN \'paused\' THEN 1 ELSE 2 END, j.updated_at DESC'
  const rows = all(sql, params).map((j) => ({
    ...j,
    status_label: LABELS.job_status[j.job_status],
    required_skills: jsonParse(j.required_skills, []),
    preferred_skills: jsonParse(j.preferred_skills, []),
    evaluation_dimensions: jsonParse(j.evaluation_dimensions, []),
  }))
  res.json({ items: rows, total: rows.length })
})

api.post('/jobs', (req, res) => {
  const b = req.body || {}
  if (!b.job_title) return res.status(400).json({ error: '岗位名称必填' })
  const id = uid('JOB')
  const version = 'v1'
  run(
    `INSERT INTO jobs(id,job_title,department,recruiter_id,recruiter_name,hiring_manager_id,hiring_manager_name,headcount,job_status,current_jd_version,required_skills,preferred_skills,experience_requirement,education_requirement,evaluation_dimensions,location,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [id, b.job_title, b.department || '待分配', 'u_zhou', '周敏', 'u_hm', b.hiring_manager_name || '待定', clampInt(b.headcount, 1, 99, 1),
      'recruiting', version, json(b.required_skills || []), json(b.preferred_skills || []),
      b.experience_requirement || '不限', b.education_requirement || '本科及以上',
      json(b.evaluation_dimensions || []), b.location || '成都', now(), now()],
  )
  run(
    `INSERT INTO job_description_versions(id,job_id,jd_version,raw_file_url,raw_text,parsed_content,extracted_by,confirmed_by,confirmed_at,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?)`,
    [uid('JDV'), id, version, null, b.raw_text || '', json(b.parsed_content || null), 'manual', '周敏', now(), now()],
  )
  audit('周敏', 'create_job', 'job', id, 'job_title', null, b.job_title, '新建岗位')
  res.status(201).json({ id })
})

api.get('/jobs/:id', (req, res) => {
  const job = get('SELECT * FROM jobs WHERE id = ?', [req.params.id])
  if (!job) return res.status(404).json({ error: '岗位不存在' })
  const versions = all('SELECT * FROM job_description_versions WHERE job_id = ? ORDER BY created_at DESC', [job.id]).map((v) => ({
    ...v, parsed_content: jsonParse(v.parsed_content, null),
  }))
  const current = versions[0]
  const apps = all('SELECT * FROM candidate_applications WHERE job_id = ?', [job.id])
  const stageCounts = STAGE_ORDER.map((s) => ({ stage: s, label: LABELS.stage[s], count: apps.filter((a) => a.current_stage === s).length }))
  res.json({
    job: {
      ...job,
      status_label: LABELS.job_status[job.job_status],
      required_skills: jsonParse(job.required_skills, []),
      preferred_skills: jsonParse(job.preferred_skills, []),
      evaluation_dimensions: jsonParse(job.evaluation_dimensions, []),
    },
    current_jd: current || null,
    versions,
    counts: { applications: apps.length, high_matches: apps.filter((a) => a.match_score >= 80).length, avg_score: apps.length ? Math.round(apps.reduce((s, a) => s + (a.match_score || 0), 0) / apps.length) : 0 },
    stage_counts: stageCounts,
  })
})

const SKILL_DICT = ['React', 'Vue', 'TypeScript', 'JavaScript', 'Node.js', 'Python', 'Java', 'Go', 'SQL', 'Spark', 'Flink',
  '机器学习', '深度学习', '大模型', 'Prompt', 'RAG', 'Agent', 'Figma', '设计系统', '项目管理', '需求分析', '数据分析',
  '用户研究', '自动化测试', '接口测试', 'Kubernetes', 'Docker', 'Spring', 'MySQL', 'Redis', 'SaaS', '企业服务', 'BI']

function parseJdText(text) {
  const t = String(text || '')
  const lines = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const responsibilities = lines.filter((l) => /(负责|参与|推动|建设|搭建|设计|制定|输出)/.test(l) && l.length > 6).slice(0, 8)
  const requirements = lines.filter((l) => /(熟悉|掌握|具备|要求|优先|经验|本科|硕士|学历)/.test(l) && l.length > 4).slice(0, 8)
  const skills = SKILL_DICT.filter((k) => t.toLowerCase().includes(k.toLowerCase()))
  const expMatch = t.match(/(\d+)\s*[-–~至]\s*(\d+)\s*年/) || t.match(/(\d+)\s*年(?:以上)?/)
  const education = /(博士)/.test(t) ? '博士及以上' : /(硕士|研究生)/.test(t) ? '硕士及以上' : /(本科|学士)/.test(t) ? '本科及以上' : /(大专|专科)/.test(t) ? '大专及以上' : '不限'
  const title = (t.match(/(招聘|诚聘|岗位)[：: ]*([^\n，,。]{2,16})/) || [])[2] || ''
  const issues = []
  if (!skills.length) issues.push({ field: 'skills', message: '未识别到技能关键词，请补充' })
  if (!expMatch) issues.push({ field: 'experience_requirement', message: '未识别到经验年限' })
  if (!responsibilities.length) issues.push({ field: 'responsibilities', message: '未识别到职责描述' })
  const confidence = Math.max(0.42, 0.96 - issues.length * 0.14)
  return {
    title,
    summary: lines.slice(0, 2).join(' ').slice(0, 120),
    responsibilities,
    requirements,
    skills: { required: skills.slice(0, 5), preferred: skills.slice(5, 8) },
    experience_requirement: expMatch ? `${expMatch[1]}${expMatch[2] ? `-${expMatch[2]}` : ''} 年` : null,
    education_requirement: education,
    parse_confidence: Number(confidence.toFixed(2)),
    issues,
    review_required: issues.length > 0,
  }
}

api.post('/jobs/:id/jd/parse', (req, res) => {
  const job = get('SELECT * FROM jobs WHERE id = ?', [req.params.id])
  if (!job) return res.status(404).json({ error: '岗位不存在' })
  const parsed = parseJdText(req.body?.text || '')
  res.json({ parsed, job_id: job.id, extracted_by: 'local-rule-engine' })
})

api.post('/jobs/:id/jd/confirm', (req, res) => {
  const job = get('SELECT * FROM jobs WHERE id = ?', [req.params.id])
  if (!job) return res.status(404).json({ error: '岗位不存在' })
  const parsed = req.body?.parsed
  if (!parsed) return res.status(400).json({ error: '缺少解析结果' })
  const n = Number(String(job.current_jd_version || 'v1').replace(/[^\d]/g, '')) + 1
  const version = `v${n}`
  run(
    `INSERT INTO job_description_versions(id,job_id,jd_version,raw_file_url,raw_text,parsed_content,extracted_by,confirmed_by,confirmed_at,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?)`,
    [uid('JDV'), job.id, version, null, req.body?.text || '', json(parsed), 'ai', '周敏', now(), now()],
  )
  run(
    `UPDATE jobs SET current_jd_version = ?, required_skills = ?, preferred_skills = ?, experience_requirement = ?, education_requirement = ?, updated_at = ? WHERE id = ?`,
    [version, json(parsed.skills?.required || []), json(parsed.skills?.preferred || []),
      parsed.experience_requirement || job.experience_requirement, parsed.education_requirement || job.education_requirement, now(), job.id],
  )
  audit('周敏', 'confirm_jd', 'job', job.id, 'current_jd_version', job.current_jd_version, version, '确认新版 JD')
  res.json({ jd_version: version })
})

// ---------- applications ----------
api.get('/applications', (req, res) => {
  const q = (req.query.q || '').trim()
  const jobId = req.query.job_id || ''
  const stage = req.query.stage || ''
  const min = req.query.min_score ? Number(req.query.min_score) : null
  const max = req.query.max_score ? Number(req.query.max_score) : null
  const resumeStatus = req.query.resume_status || ''
  const evaluation = req.query.evaluation || ''
  const page = clampInt(req.query.page, 1, 999, 1)
  const size = clampInt(req.query.size, 5, 100, 20)
  const flag = req.query.flag || ''
  const sort = req.query.sort || 'score'

  let sql = `SELECT a.*, c.name, c.tags, c.current_company, c.city, j.job_title, j.department,
      r.parse_status AS resume_status, r.parse_confidence AS resume_confidence,
      (SELECT COUNT(*) FROM review_tasks t WHERE t.application_id = a.id AND t.status='pending') AS pending_tasks,
      (SELECT COUNT(*) FROM interview_evaluations e WHERE e.application_id = a.id) AS evaluation_count,
      (SELECT COUNT(*) FROM interview_records i WHERE i.application_id = a.id AND i.interview_status='completed'
        AND NOT EXISTS (SELECT 1 FROM interview_evaluations v WHERE v.interview_id = i.id)) AS evaluation_gaps
    FROM candidate_applications a
    JOIN candidates c ON c.id = a.candidate_id
    JOIN jobs j ON j.id = a.job_id
    LEFT JOIN resumes r ON r.id = a.resume_id
    WHERE 1=1`
  const params = []
  if (q) { sql += ' AND (c.name LIKE ? OR j.job_title LIKE ?)'; params.push(`%${q}%`, `%${q}%`) }
  if (jobId) { sql += ' AND a.job_id = ?'; params.push(jobId) }
  if (stage) { sql += ' AND a.current_stage = ?'; params.push(stage) }
  if (min != null) { sql += ' AND a.match_score >= ?'; params.push(min) }
  if (max != null) { sql += ' AND a.match_score <= ?'; params.push(max) }
  if (resumeStatus) { sql += ' AND r.parse_status = ?'; params.push(resumeStatus) }
  if (flag === 'high_review') sql += ' AND a.match_score >= 80'
  if (flag === 'stale') sql += " AND CAST(julianday('now') - julianday(a.last_event_at) AS INTEGER) >= 5"
  if (sort === 'updated') sql += ' ORDER BY a.updated_at DESC'
  else if (sort === 'stage') sql += " ORDER BY CASE a.current_stage WHEN 'hired' THEN 0 WHEN 'offer' THEN 1 WHEN 'hr_interview' THEN 2 WHEN 'interview_2' THEN 3 WHEN 'interview_1' THEN 4 ELSE 5 END, a.match_score DESC"
  else sql += ' ORDER BY a.match_score IS NULL, a.match_score DESC, a.updated_at DESC'
  const rows = all(sql, params).map((r) => appRow({
    ...r, tags: jsonParse(r.tags, []),
    stage_label: LABELS.stage[r.current_stage], status_label: LABELS.application_status[r.application_status],
    stage_tone: stageTone(r.current_stage),
    high_review: r.match_score >= 80 && (r.resume_confidence || 0) < 0.85,
  }))
  const filtered = evaluation === 'missing' ? rows.filter((r) => r.evaluation_gaps > 0)
    : evaluation === 'has' ? rows.filter((r) => r.evaluation_count > 0) : rows
  const total = filtered.length
  const items = filtered.slice((page - 1) * size, page * size)
  res.json({ items, total, page, size })
})

api.get('/applications/:id', (req, res) => {
  const row = applicationRef(req.params.id)
  if (!row) return res.status(404).json({ error: '申请不存在' })
  const resume = row.resume_id ? get('SELECT * FROM resumes WHERE id = ?', [row.resume_id]) : get('SELECT * FROM resumes WHERE candidate_id = ? ORDER BY version_no DESC LIMIT 1', [row.candidate_id])
  const interviews = all('SELECT * FROM interview_records WHERE application_id = ? ORDER BY scheduled_at', [row.id]).map((i) => ({
    ...i, round_label: LABELS.interview_round[i.round] || i.round, status_label: LABELS.interview_status[i.interview_status], result_label: LABELS.interview_result[i.result] || '未记录',
  }))
  const evaluations = all('SELECT * FROM interview_evaluations WHERE application_id = ? ORDER BY evaluated_at DESC', [row.id]).map((e) => ({
    ...e, strengths: jsonParse(e.strengths, []), improvement_areas: jsonParse(e.improvement_areas, []), dimension_scores: jsonParse(e.dimension_scores, []),
    recommendation_label: LABELS.recommendation[e.recommendation] || e.recommendation, round_label: LABELS.interview_round[e.round] || e.round,
    status_label: LABELS.evaluation_review_status[e.review_status] || e.review_status,
  }))
  const events = all('SELECT * FROM recruitment_events WHERE application_id = ? ORDER BY occurred_at DESC', [row.id]).map((e) => ({
    ...e, event_label: LABELS.event_type[e.event_type] || e.event_type, round_label: LABELS.interview_round[e.round] || e.round, result_label: LABELS.interview_result[e.result] || null,
  }))
  const tasks = all("SELECT * FROM review_tasks WHERE application_id = ? ORDER BY created_at DESC", [row.id]).map(taskRow)
  const candidate = get('SELECT * FROM candidates WHERE id = ?', [row.candidate_id])
  res.json({
    application: appRow({ ...row, stage_label: LABELS.stage[row.current_stage], status_label: LABELS.application_status[row.application_status], stage_tone: stageTone(row.current_stage) }),
    candidate: candidate ? { ...candidate, tags: jsonParse(candidate.tags, []) } : null,
    job: get('SELECT * FROM jobs WHERE id = ?', [row.job_id]),
    resume: resume ? { ...resume, parsed_content: jsonParse(resume.parsed_content, null) } : null,
    match: latestReport(row.id),
    match_history: matchHistory(row.id).slice(0, 4),
    interviews,
    evaluations,
    events,
    tasks,
  })
})

api.patch('/applications/:id', (req, res) => {
  const app = get('SELECT * FROM candidate_applications WHERE id = ?', [req.params.id])
  if (!app) return res.status(404).json({ error: '申请不存在' })
  const b = req.body || {}
  if (b.current_stage && b.current_stage !== app.current_stage) {
    const check = validateStage(app.current_stage, b.current_stage, b.reason)
    if (!check.ok) return res.status(400).json({ error: check.message })
    run('UPDATE candidate_applications SET current_stage = ?, updated_at = ? WHERE id = ?', [b.current_stage, now(), app.id])
    createEvent({
      candidateId: app.candidate_id, applicationId: app.id, jobId: app.job_id, eventType: 'stage_changed',
      occurredAt: now(), evidence: b.reason || '人工调整阶段', reason: check.skip ? b.reason : null,
    })
    audit('周敏', 'stage_change', 'application', app.id, 'current_stage', app.current_stage, b.current_stage, b.reason)
  }
  if (b.application_status && b.application_status !== app.application_status) {
    run('UPDATE candidate_applications SET application_status = ?, updated_at = ? WHERE id = ?', [b.application_status, now(), app.id])
    if (b.application_status === 'withdrawn') {
      createEvent({ candidateId: app.candidate_id, applicationId: app.id, jobId: app.job_id, eventType: 'withdrawn', occurredAt: now(), evidence: b.reason || '人工撤回', reason: b.reason })
    }
    audit('周敏', 'status_change', 'application', app.id, 'application_status', app.application_status, b.application_status, b.reason)
  }
  res.json({ ok: true })
})

api.post('/applications/:id/match', (req, res) => {
  try {
    const report = computeMatch(req.params.id, { resume_id: req.body?.resume_id })
    res.json(report)
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

api.get('/applications/:id/match-history', (req, res) => {
  res.json({ items: matchHistory(req.params.id) })
})

// ---------- candidates & resumes ----------
api.post('/candidates/:id/resumes', (req, res) => {
  const candidate = get('SELECT * FROM candidates WHERE id = ?', [req.params.id])
  if (!candidate) return res.status(404).json({ error: '候选人不存在' })
  const text = String(req.body?.text || '')
  if (!text.trim()) return res.status(400).json({ error: '简历文本为空' })
  const skills = SKILL_DICT.filter((k) => text.toLowerCase().includes(k.toLowerCase()))
  const years = text.match(/(\d+)\s*年(?:工作)?经验/) || text.match(/工作年限[：: ]*(\d+)/)
  const degree = /(博士)/.test(text) ? '博士' : /(硕士|研究生)/.test(text) ? '硕士' : /(本科|学士)/.test(text) ? '本科' : /(大专|专科)/.test(text) ? '大专' : ''
  const missing = []
  if (!years) missing.push('工作年限')
  if (!degree) missing.push('学历')
  if (!skills.length) missing.push('技能')
  const parsed = {
    basic: { name: candidate.name, phone: candidate.phone, email: candidate.email },
    education: degree ? [{ school: (text.match(/([\u4e00-\u9fa5]{2,12}(?:大学|学院))/) || [])[1] || '', degree }] : [],
    experiences: (text.match(/(?:工作|任职)经历[：:]?([\s\S]{0,80})/) || [])[1] ? [{ company: '', description: (text.match(/(?:工作|任职)经历[：:]?([\s\S]{0,80})/) || [])[1] }] : [],
    projects: /项目/.test(text) ? [{ name: '简历项目经历', description: text.slice(0, 160) }] : [],
    skills: { technical: skills.slice(0, 8), tools: [], languages: [] },
    experience_years: years ? Number(years[1]) : 0,
    industry: /(企业服务|SaaS|互联网|AI|大模型|招聘)/.test(text) ? (text.match(/(企业服务|SaaS|互联网|AI|大模型|招聘)/) || [])[1] : '',
    parse_confidence: Number(Math.max(0.45, 0.92 - missing.length * 0.12).toFixed(2)),
    missing_fields: missing,
  }
  const version = get('SELECT MAX(version_no) n FROM resumes WHERE candidate_id = ?', [candidate.id]).n || 0
  const id = uid('RES')
  run(
    `INSERT INTO resumes(id,candidate_id,file_url,file_name,file_hash,version_no,parsed_content,parse_confidence,parse_status,source_type,uploaded_by,uploaded_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
    [id, candidate.id, null, req.body?.file_name || `${candidate.name}-补充简历.txt`, null, version + 1, json(parsed), parsed.parse_confidence, 'parsed', 'upload', '周敏', now()],
  )
  const apps = all('SELECT * FROM candidate_applications WHERE candidate_id = ?', [candidate.id])
  for (const a of apps) run('UPDATE candidate_applications SET resume_id = ? WHERE id = ?', [id, a.id])
  res.status(201).json({ id, resume: parsed })
})

api.get('/candidates/:id/resumes', (req, res) => {
  res.json({ items: all('SELECT * FROM resumes WHERE candidate_id = ? ORDER BY version_no DESC', [req.params.id]).map((r) => ({ ...r, parsed_content: jsonParse(r.parsed_content, null) })) })
})

// ---------- messages / inbox ----------
api.get('/messages', (req, res) => {
  const status = req.query.status || 'all'
  const view = req.query.view || ''
  const source = req.query.source || ''
  const q = (req.query.q || '').trim()
  const range = req.query.range || 'all'
  const chat = req.query.chat || ''
  const page = clampInt(req.query.page, 1, 999, 1)
  const size = clampInt(req.query.size, 5, 100, 30)

  let sql = 'SELECT m.* FROM ingested_messages m WHERE 1=1'
  const params = []
  if (status !== 'all') { sql += ' AND m.ingest_status = ?'; params.push(status) }
  if (view === 'todo') sql += " AND (m.ingest_status = 'review' OR EXISTS (SELECT 1 FROM review_tasks t WHERE t.source_message_id = m.id AND t.status='pending' AND t.task_type IN ('missing_info','conflict')))"
  if (source) { sql += ' AND m.source_type = ?'; params.push(source) }
  if (chat) { sql += ' AND m.chat_name = ?'; params.push(chat) }
  if (q) { sql += ' AND (m.content LIKE ? OR m.sender LIKE ? OR m.chat_name LIKE ?)'; params.push(`%${q}%`, `%${q}%`, `%${q}%`) }
  if (range === 'today') sql += " AND date(m.sent_at,'localtime') = date('now','localtime')"
  if (range === '3d') sql += " AND m.sent_at >= datetime('now','-3 days')"
  sql += ' ORDER BY m.sent_at DESC'
  const rows = all(sql, params).map(messageRow)
  const counts = {
    all: get('SELECT COUNT(*) n FROM ingested_messages').n,
    review: get("SELECT COUNT(*) n FROM ingested_messages WHERE ingest_status='review'").n,
    done: get("SELECT COUNT(*) n FROM ingested_messages WHERE ingest_status='done'").n,
    failed: get("SELECT COUNT(*) n FROM ingested_messages WHERE ingest_status='failed'").n,
    ignored: get("SELECT COUNT(*) n FROM ingested_messages WHERE ingest_status='ignored'").n,
    parsing: get("SELECT COUNT(*) n FROM ingested_messages WHERE ingest_status='parsing'").n,
    todo: get("SELECT COUNT(*) n FROM ingested_messages m WHERE m.ingest_status='review' OR EXISTS (SELECT 1 FROM review_tasks t WHERE t.source_message_id=m.id AND t.status='pending' AND t.task_type IN ('missing_info','conflict'))").n,
    open_tasks: get("SELECT COUNT(*) n FROM review_tasks WHERE status='pending' AND source='inbox_msg'").n,
  }
  res.json({ items: rows.slice((page - 1) * size, page * size), total: rows.length, counts, page, size, chats: all('SELECT chat_name, COUNT(*) n FROM ingested_messages GROUP BY chat_name ORDER BY n DESC') })
})

api.get('/messages/:id', (req, res) => {
  const m = get('SELECT * FROM ingested_messages WHERE id = ?', [req.params.id])
  if (!m) return res.status(404).json({ error: '消息不存在' })
  const row = messageRow(m)
  const draft = row.parse_result
  let application = null
  if (draft?.candidate?.id && draft?.job?.id) {
    application = get(
      `SELECT a.*, c.name, j.job_title FROM candidate_applications a JOIN candidates c ON c.id=a.candidate_id
       JOIN jobs j ON j.id=a.job_id WHERE a.candidate_id=? AND a.job_id=?`,
      [draft.candidate.id, draft.job.id],
    )
  }
  res.json({
    message: row,
    tasks: messageTasks(m.id).map(taskRow),
    application: application ? { ...application, stage_label: LABELS.stage[application.current_stage] } : null,
    can: {
      confirm: ['review', 'failed'].includes(m.ingest_status),
      ignore: ['review', 'parsing'].includes(m.ingest_status),
      retry: m.ingest_status === 'failed',
      manual: m.ingest_status === 'failed',
      restore: m.ingest_status === 'ignored',
    },
  })
})

api.post('/messages/ingest', async (req, res) => {
  try {
    const b = req.body || {}
    if (!b.content) return res.status(400).json({ error: '消息内容必填' })
    const { message, duplicate } = ingestMessage({
      source_type: b.source_type || 'manual', chat_id: b.chat_id || null, chat_name: b.chat_name || '手动录入',
      sender: b.sender || '周敏', sent_at: b.sent_at || now(), content: b.content, msg_type: 'text',
      dedup_key: b.dedup_key,
    })
    if (duplicate) return res.status(409).json({ error: '重复消息（dedup_key 命中）', id: message.id })
    const result = await runParse(message.id)
    res.status(201).json({ id: message.id, ...result })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

const SIM_MESSAGES = [
  { content: '林嘉树二面安排在明天下午 15:00，面试官王臻，麻烦同步到系统', chat: '招聘-前端', chat_id: 'wr_group_fe', source: 'wecom_group', sender: '张薇' },
  { content: '高梓宁二面通过，技术基础扎实，项目讲得清楚，沟通略偏内向，建议推进下一轮。面评：综合评价 4.2/5，专业技能 4.5/5，项目深度 4/5，沟通协作 3.5/5', chat: '招聘-算法', chat_id: 'wr_group_algo', source: 'wecom_group', sender: '李耕' },
  { content: '钟云舒一面未通过，前端基础还可以，但项目深度和工程化经验不足，建议暂不推进。面评：技术基础 3/5，项目深度 2.5/5，沟通 3.5/5', chat: '招聘-前端', chat_id: 'wr_group_fe', source: 'wecom_group', sender: '王臻' },
  { content: '苏晓棠 offer 已发，base 上海，薪资还在确认，最晚周五回复', chat: '招聘-产品', chat_id: 'wr_group_pm', source: 'wecom_direct', sender: '李耕' },
  { content: '陈星澜一面那边说下周再约，具体时间还没定，面试官也没确认', chat: '招聘-数据', chat_id: 'wr_group_da', source: 'wecom_direct', sender: '王臻' },
  { content: '张知远二面，王臻觉得通过，李耕觉得不通过，两人意见不一致，先别写入台账', chat: '招聘-前端', chat_id: 'wr_group_fe', source: 'wecom_group', sender: '王臻' },
  { content: '内推一位前端，新增候选人周子墨，8 年经验，目前在看出海业务机会，简历稍后发你', chat: '招聘-前端', chat_id: 'wr_group_fe', source: 'wecom_group', sender: '张薇' },
]

api.post('/messages/simulate', async (req, res) => {
  try {
    const preset = req.body?.preset
    const pickMsg = preset || SIM_MESSAGES[Math.floor(Math.random() * SIM_MESSAGES.length)]
    const { message } = ingestMessage({
      source_type: pickMsg.source, chat_id: pickMsg.chat_id || null, chat_name: pickMsg.chat, sender: pickMsg.sender,
      sent_at: now(), content: pickMsg.content, msg_type: 'text',
      dedup_key: `sim:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`,
    })
    const result = await runParse(message.id, { reviewOnly: true })
    res.status(201).json({ id: message.id, ...result })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

api.post('/messages/batch', async (req, res) => {
  const { action, ids = [], reason } = req.body || {}
  const results = []
  for (const id of ids) {
    try {
      if (action === 'confirm') results.push({ id, ...(writeMessage(id, { actor: '周敏' })) })
      else if (action === 'ignore') results.push({ id, ...ignoreMessage(id, reason || '批量忽略') })
      else if (action === 'retry') results.push({ id, ...(await retryMessage(id)) })
      else throw new Error('未知批量动作')
    } catch (err) {
      results.push({ id, error: err.message })
    }
  }
  res.json({ results })
})

api.post('/messages/:id/confirm', (req, res) => {
  const m = get('SELECT * FROM ingested_messages WHERE id = ?', [req.params.id])
  if (!m) return res.status(404).json({ error: '消息不存在' })
  const body = req.body || {}
  let draft = jsonParse(m.parse_result, null)
  if (!draft) {
    if (!body.overrides?.candidate_name || !body.overrides?.job_id) {
      return res.status(400).json({ error: '该消息没有解析结果，请先指定候选人与岗位' })
    }
    draft = {
      candidate: { id: null, name: body.overrides.candidate_name, confidence: 1 },
      job: { id: body.overrides.job_id, confidence: 1 },
      stage: null, round: null, result: null, scheduled_at: null, occurred_at: null, evaluation: null,
      issues: [], evidence_quote: m.content.slice(0, 70), field_confidence: {},
    }
  }
  try {
    const summary = writeMessage(m.id, { draft, overrides: body.overrides || {}, actor: '周敏' })
    res.json({ ok: true, summary })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

api.post('/messages/:id/ignore', (req, res) => {
  try {
    res.json(ignoreMessage(req.params.id, req.body?.reason))
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

api.post('/messages/:id/retry', async (req, res) => {
  try {
    res.json(await retryMessage(req.params.id))
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

api.post('/messages/:id/manual', (req, res) => {
  try {
    res.json(manualEntry(req.params.id))
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

api.post('/messages/:id/restore', async (req, res) => {
  try {
    res.json(await restoreMessage(req.params.id))
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

// ---------- tasks ----------
api.get('/tasks', (req, res) => {
  const status = req.query.status || 'pending'
  const type = req.query.type || ''
  const source = req.query.source || ''
  let sql = `SELECT t.*, m.content AS message_content, m.chat_name, c.name AS candidate_name, j.job_title
    FROM review_tasks t
    LEFT JOIN ingested_messages m ON m.id = t.source_message_id
    LEFT JOIN candidates c ON c.id = t.candidate_id
    LEFT JOIN candidate_applications a ON a.id = t.application_id
    LEFT JOIN jobs j ON j.id = a.job_id
    WHERE 1=1`
  const params = []
  if (status !== 'all') { sql += ' AND t.status = ?'; params.push(status) }
  if (type) { sql += ' AND t.task_type = ?'; params.push(type) }
  if (source) { sql += ' AND t.source = ?'; params.push(source) }
  sql += ' ORDER BY t.created_at DESC'
  res.json({ items: all(sql, params).map(taskRow) })
})

api.post('/tasks/:id/resolve', (req, res) => {
  const task = get('SELECT * FROM review_tasks WHERE id = ?', [req.params.id])
  if (!task) return res.status(404).json({ error: '任务不存在' })
  if (task.status !== 'pending') return res.status(400).json({ error: '任务已处理' })
  const { way, reason, value } = req.body || {}
  const resolution = way || (task.task_type === 'conflict' ? 'accept_system' : 'accept')
  tx(() => {
    if (task.task_type === 'missing_info' && resolution !== 'reject' && value) {
      if (task.field_name === 'interview_scheduled_at' && task.application_id) {
        const rec = get('SELECT * FROM interview_records WHERE application_id = ? ORDER BY scheduled_at DESC LIMIT 1', [task.application_id])
        if (rec) {
          run('UPDATE interview_records SET scheduled_at = ?, updated_at = ? WHERE id = ?', [value, now(), rec.id])
          createEvent({ candidateId: task.candidate_id, applicationId: task.application_id, jobId: rec.job_id || null, eventType: 'interview_scheduled', round: rec.round, occurredAt: value, evidence: `补齐面试时间：${reason || ''}` })
        }
      } else if (task.field_name === 'round' && task.application_id) {
        run('UPDATE interview_records SET round = ?, updated_at = ? WHERE application_id = ? AND round = ?', [value, now(), task.application_id, 'technical'])
      } else if (task.field_name === 'interviewer_name' && task.application_id) {
        run('UPDATE interview_records SET interviewer_names = ?, updated_at = ? WHERE application_id = ?', [value, now(), task.application_id])
      }
    }
    run(
      "UPDATE review_tasks SET status='resolved', resolution_way=?, resolution_reason=?, resolved_at=?, resolved_by=? WHERE id=?",
      [resolution, reason || null, now(), '周敏', task.id],
    )
    audit('周敏', 'resolve_task', 'task', task.id, task.field_name, null, value || resolution, reason)
  })
  res.json({ ok: true })
})

// ---------- tencent doc ----------
function docConflictRows() {
  return all(
    `SELECT t.*, c.name AS candidate_name, j.job_title FROM review_tasks t
     LEFT JOIN candidates c ON c.id = t.candidate_id
     LEFT JOIN candidate_applications a ON a.id = t.application_id
     LEFT JOIN jobs j ON j.id = a.job_id
     WHERE t.source='doc_sync' AND t.status='pending' ORDER BY t.doc_edited_at DESC`,
  ).map((t) => ({ ...taskRow(t), conflict_label: LABELS.conflict_type[t.conflict_type] || t.conflict_type }))
}

api.get('/tencent-doc/overview', (req, res) => {
  const doc = getSetting('tencent_doc', {})
  const sheets = SHEET_DEFS.map((s) => {
    const count = {
      jobs: get('SELECT COUNT(*) n FROM jobs').n,
      candidates: get('SELECT COUNT(*) n FROM candidates').n,
      applications: get('SELECT COUNT(*) n FROM candidate_applications').n,
      events: get('SELECT COUNT(*) n FROM recruitment_events').n,
      evaluations: get('SELECT COUNT(*) n FROM interview_evaluations').n,
      tasks: get("SELECT COUNT(*) n FROM review_tasks WHERE status='pending'").n,
    }[s.key]
    return { ...s, rows: count, last_sync_at: getSetting('last_sync_at') }
  })
  res.json({
    doc,
    sheets,
    scope: getSetting('doc_scope', {}),
    conflicts: docConflictRows(),
    logs: all('SELECT * FROM sync_logs ORDER BY created_at DESC LIMIT 12'),
    last_sync_at: getSetting('last_sync_at'),
  })
})

api.post('/tencent-doc/sync', (req, res) => {
  const ts = now()
  setSetting('last_sync_at', ts)
  const doc = { ...getSetting('tencent_doc', {}), last_sync_at: ts }
  setSetting('tencent_doc', doc)
  const records = get('SELECT COUNT(*) n FROM candidate_applications').n
  run(
    `INSERT INTO sync_logs(id,direction,sheet_name,records,success_count,fail_count,error_detail,retry_count,operator,rule_version,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
    [uid('SYN'), 'write_back', '全部 6 张子表', records, records, 0, null, 0, '周敏', effectiveScoring().version, ts],
  )
  audit('周敏', 'doc_sync', 'tencent_doc', doc.name || 'doc', null, null, null, '手动触发同步')
  res.json({ ok: true, synced_at: ts, conflicts: docConflictRows().length, records })
})

api.get('/tencent-doc/conflicts', (req, res) => res.json({ items: docConflictRows() }))
api.get('/tencent-doc/logs', (req, res) => res.json({ items: all('SELECT * FROM sync_logs ORDER BY created_at DESC LIMIT 50') }))

function applyDocValue(task, way, reason) {
  const t = task
  if (way === 'accept_system') return { changed: false }
  if (t.conflict_type === 'locked_field') return { changed: false, locked: true }
  if (t.conflict_type === 'new_row') {
    const name = String(t.doc_value || '').split('·')[0].trim()
    if (!name) return { changed: false }
    const exist = get('SELECT * FROM candidates WHERE name = ?', [name])
    if (exist) return { changed: false }
    const job = get("SELECT * FROM jobs WHERE job_title = '高级前端工程师'") || get("SELECT * FROM jobs WHERE job_status='recruiting'")
    const cid = uid('C')
    run(
      `INSERT INTO candidates(id,name,phone,email,current_company,city,source_type,owner_id,owner_name,tags,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
      [cid, name, null, null, null, '成都', 'doc_import', 'u_zhou', '周敏', json(['文档新增']), now(), now()],
    )
    if (job) {
      run(
        `INSERT INTO candidate_applications(id,candidate_id,job_id,resume_id,match_score,current_stage,application_status,owner_id,owner_name,last_event_at,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
        [uid('APP'), cid, job.id, null, null, 'resume_screen', 'active', 'u_zhou', '周敏', now(), now(), now()],
      )
    }
    return { changed: true, object: 'candidate', id: cid, note: '已按文档新增建档（简历待补充）' }
  }
  if (t.conflict_type === 'deleted_row') {
    if (t.application_id) {
      run("UPDATE candidate_applications SET application_status='withdrawn', updated_at=? WHERE id=?", [now(), t.application_id])
      createEvent({ candidateId: t.candidate_id, applicationId: t.application_id, jobId: null, eventType: 'withdrawn', occurredAt: now(), evidence: reason || '按文档删除行撤回' })
      return { changed: true }
    }
    return { changed: false }
  }
  if (t.field_name === 'phone' && t.candidate_id) {
    run('UPDATE candidates SET phone = ?, updated_at = ? WHERE id = ?', [t.doc_value, now(), t.candidate_id])
    return { changed: true }
  }
  if (t.field_name === 'owner_name' && t.application_id) {
    run('UPDATE candidate_applications SET owner_name = ?, updated_at = ? WHERE id = ?', [t.doc_value, now(), t.application_id])
    return { changed: true }
  }
  if (t.field_name === 'current_stage' && t.application_id) {
    const map = { 简历筛选: 'resume_screen', 电话初筛: 'phone_screen', 一面: 'interview_1', 二面: 'interview_2', 三面: 'interview_3', 'HR 面': 'hr_interview', Offer: 'offer', 待入职: 'onboarding', 已入职: 'hired' }
    const stage = map[String(t.doc_value).replace(/\s/g, '')] || map[String(t.doc_value)]
    if (stage) {
      run('UPDATE candidate_applications SET current_stage = ?, updated_at = ? WHERE id = ?', [stage, now(), t.application_id])
      createEvent({ candidateId: t.candidate_id, applicationId: t.application_id, jobId: null, eventType: 'stage_changed', occurredAt: now(), evidence: reason || '按腾讯文档修改采纳' })
      return { changed: true }
    }
    return { changed: false }
  }
  if (t.field_name === 'interview_result' && t.application_id) {
    const passed = /通过|过了/.test(String(t.doc_value)) && !/未通过|没过/.test(String(t.doc_value))
    const failed = /未通过|没过|不通过/.test(String(t.doc_value))
    if (passed || failed) {
      const round = /二面/.test(t.doc_value) ? 'second' : /一面/.test(t.doc_value) ? 'first' : /HR/.test(t.doc_value) ? 'hr' : 'unknown'
      const rec = get('SELECT * FROM interview_records WHERE application_id = ? AND round = ?', [t.application_id, round])
      if (rec) run('UPDATE interview_records SET result = ?, updated_at = ? WHERE id = ?', [passed ? 'passed' : 'failed', now(), rec.id])
      createEvent({ candidateId: t.candidate_id, applicationId: t.application_id, jobId: null, eventType: 'interview_result_recorded', round, result: passed ? 'passed' : 'failed', occurredAt: now(), evidence: reason || '按腾讯文档修改采纳' })
      return { changed: true }
    }
    return { changed: false }
  }
  return { changed: false }
}

api.post('/tencent-doc/conflicts/:id/resolve', (req, res) => {
  const task = get("SELECT * FROM review_tasks WHERE id = ? AND source='doc_sync'", [req.params.id])
  if (!task) return res.status(404).json({ error: '冲突不存在' })
  if (task.status !== 'pending') return res.status(400).json({ error: '该冲突已处理' })
  const { way = 'accept_system', reason } = req.body || {}
  if (!['accept_system', 'accept_doc', 'merge'].includes(way)) return res.status(400).json({ error: '未知处理方式' })
  let applied = { changed: false }
  tx(() => {
    applied = applyDocValue(task, way, reason)
    run(
      "UPDATE review_tasks SET status='resolved', resolution_way=?, resolution_reason=?, resolved_at=?, resolved_by=? WHERE id=?",
      [way, reason || null, now(), '周敏', task.id],
    )
    run(
      `INSERT INTO sync_logs(id,direction,sheet_name,records,success_count,fail_count,error_detail,retry_count,operator,object_ref,field_name,system_value,doc_value,conflict_type,resolution_result,resolved_by,resolved_at,rule_version,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [uid('SYN'), way === 'accept_system' ? 'write_back' : 'import', '文档冲突', 1, applied.changed ? 1 : 0, applied.changed ? 0 : 1,
        applied.locked ? '锁定字段，文档值不生效' : applied.changed ? null : '未变更系统值', 0, '周敏',
        task.conflict_id || task.id, task.field_name, task.system_value, task.doc_value, task.conflict_type,
        way === 'merge' ? '合并采纳' : way === 'accept_doc' ? '文档优先' : '系统优先', '周敏', now(),
        effectiveScoring().version, now()],
    )
    audit('周敏', 'resolve_doc_conflict', 'task', task.id, task.field_name, task.system_value, task.doc_value, reason)
  })
  res.json({ ok: true, applied })
})

api.post('/tencent-doc/conflicts/:id/rollback', (req, res) => {
  const task = get("SELECT * FROM review_tasks WHERE id = ? AND source='doc_sync'", [req.params.id])
  if (!task) return res.status(404).json({ error: '冲突不存在' })
  if (task.status !== 'resolved') return res.status(400).json({ error: '只能回滚已处理的冲突' })
  const { reason } = req.body || {}
  tx(() => {
    if (task.field_name === 'phone' && task.candidate_id) {
      run('UPDATE candidates SET phone = ?, updated_at = ? WHERE id = ?', [task.system_value === '（空）' ? null : task.system_value, now(), task.candidate_id])
    } else if (task.field_name === 'owner_name' && task.application_id) {
      run('UPDATE candidate_applications SET owner_name = ?, updated_at = ? WHERE id = ?', [task.system_value, now(), task.application_id])
    } else if (task.field_name === 'current_stage' && task.application_id) {
      const map = { 简历筛选: 'resume_screen', 一面: 'interview_1', 二面: 'interview_2', 'HR 面': 'hr_interview', Offer: 'offer', 已入职: 'hired' }
      const stage = map[String(task.system_value).replace(/\s/g, '')]
      if (stage) run('UPDATE candidate_applications SET current_stage = ?, updated_at = ? WHERE id = ?', [stage, now(), task.application_id])
    } else if (task.field_name === 'interview_result' && task.application_id) {
      const passed = /通过/.test(task.system_value) && !/未通过/.test(task.system_value)
      const round = /二面/.test(task.system_value) ? 'second' : 'first'
      run('UPDATE interview_records SET result = ?, updated_at = ? WHERE application_id = ? AND round = ?', [passed ? 'passed' : 'failed', now(), task.application_id, round])
    } else if (task.conflict_type === 'deleted_row' && task.application_id) {
      run("UPDATE candidate_applications SET application_status='active', updated_at=? WHERE id=?", [now(), task.application_id])
    }
    run("UPDATE review_tasks SET status='pending', rolled_back_at=?, resolution_reason=? WHERE id=?", [now(), reason || '15 分钟内回滚', task.id])
    run(
      `INSERT INTO sync_logs(id,direction,sheet_name,records,success_count,fail_count,retry_count,operator,object_ref,field_name,system_value,doc_value,conflict_type,resolution_result,resolved_by,resolved_at,rule_version,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [uid('SYN'), 'rollback', '文档冲突', 1, 1, 0, 0, '周敏', task.conflict_id || task.id, task.field_name,
        task.system_value, task.doc_value, task.conflict_type, '已回滚到系统值', '周敏', now(), effectiveScoring().version, now()],
    )
    audit('周敏', 'rollback_doc_conflict', 'task', task.id, task.field_name, task.doc_value, task.system_value, reason)
  })
  res.json({ ok: true })
})

api.get('/tencent-doc/export', (req, res) => {
  const key = req.query.sheet || 'applications'
  if (!SHEET_DEFS.some((s) => s.key === key)) return res.status(400).json({ error: '未知子表' })
  let headers = []
  let rows = []
  if (key === 'jobs') {
    headers = ['岗位名称', '部门', '招聘负责人', '用人经理', '招聘人数', '状态', 'JD 版本', '必备技能']
    rows = all('SELECT * FROM jobs ORDER BY id').map((j) => [j.job_title, j.department, j.recruiter_name, j.hiring_manager_name, j.headcount, LABELS.job_status[j.job_status], j.current_jd_version, jsonParse(j.required_skills, []).join(' / ')])
  } else if (key === 'candidates') {
    headers = ['姓名', '手机号（脱敏）', '邮箱', '当前公司', '来源', '归属 HR', '城市']
    rows = all('SELECT * FROM candidates ORDER BY created_at').map((c) => [c.name, c.phone, c.email, c.current_company, c.source_type, c.owner_name, c.city])
  } else if (key === 'applications') {
    headers = ['候选人', '岗位', '匹配度', 'JD 版本', '简历版本', '当前阶段', '状态', '最近更新']
    rows = all(`SELECT a.*, c.name, j.job_title, j.current_jd_version, r.version_no AS resume_version FROM candidate_applications a
      JOIN candidates c ON c.id=a.candidate_id JOIN jobs j ON j.id=a.job_id LEFT JOIN resumes r ON r.id=a.resume_id ORDER BY a.id`).map((a) => [a.name, a.job_title, a.match_score, a.current_jd_version, a.resume_version, LABELS.stage[a.current_stage], LABELS.application_status[a.application_status], a.updated_at?.slice(0, 10)])
  } else if (key === 'events') {
    headers = ['候选人', '岗位', '事件类型', '轮次', '结果', '发生时间', '证据']
    rows = all(`SELECT e.*, c.name, j.job_title FROM recruitment_events e LEFT JOIN candidates c ON c.id=e.candidate_id LEFT JOIN jobs j ON j.id=e.job_id ORDER BY e.occurred_at DESC`).map((e) => [e.name, e.job_title, LABELS.event_type[e.event_type], LABELS.interview_round[e.round] || '', LABELS.interview_result[e.result] || '', e.occurred_at, e.evidence])
  } else if (key === 'evaluations') {
    headers = ['候选人', '岗位', '轮次', '面试官', '综合评价', '建议', '评价时间', '状态']
    rows = all(`SELECT e.*, c.name, j.job_title FROM interview_evaluations e JOIN candidate_applications a ON a.id=e.application_id JOIN candidates c ON c.id=a.candidate_id JOIN jobs j ON j.id=a.job_id ORDER BY e.evaluated_at DESC`).map((e) => [e.name, e.job_title, LABELS.interview_round[e.round] || '', e.interviewer_name, e.overall_comment, LABELS.recommendation[e.recommendation], e.evaluated_at, LABELS.evaluation_review_status[e.review_status]])
  } else {
    headers = ['对象', '字段', '类型', 'AI 建议值', '状态', 'SLA', '责任人']
    rows = all(`SELECT t.*, c.name FROM review_tasks t LEFT JOIN candidates c ON c.id=t.candidate_id ORDER BY t.created_at DESC`).map((t) => [t.name || t.target_type || t.source, t.field_name, LABELS.task_type[t.task_type], t.ai_value || t.doc_value, t.status, t.sla_due_at, t.assigned_to])
  }
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map(esc).join(',')).join('\r\n')
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="recruitai-${key}.csv"`)
  res.send(csv)
})

// ---------- settings ----------
api.get('/settings', (req, res) => {
  const { scoring, version } = effectiveScoring()
  const { thresholds } = effectiveThresholds()
  res.json({
    scoring,
    rule_config_version: version,
    thresholds,
    integrations: getSetting('integrations', {}),
    notifications: getSetting('notifications', {}),
    doc_scope: getSetting('doc_scope', {}),
    tencent_doc: getSetting('tencent_doc', {}),
    mappings: all('SELECT m.*, j.job_title FROM chat_mappings m LEFT JOIN jobs j ON j.id=m.job_id ORDER BY m.chat_name').map((m) => ({ ...m, enabled: !!m.enabled })),
    roles: [
      { id: 'u_zhou', name: '周敏', role: 'HR', scope: '全部岗位 / 可编辑' },
      { id: 'u_li', name: '李耕', role: 'HR', scope: '产品 / 数据 / 算法' },
      { id: 'u_wang', name: '王臻', role: 'HR', scope: '质量 / 运营 / 设计 / 销售' },
      { id: 'hm_chen', name: '陈默', role: '用人经理', scope: '研发岗面试与评价' },
    ],
    audit: all('SELECT * FROM audit_log ORDER BY created_at DESC LIMIT 20'),
    versions: {
      schema_version: SCHEMA_VERSION, dictionary_version: DICTIONARY_VERSION,
      prompt_version: PROMPT_VERSION, rule_config_version: version,
    },
    provider: providerInfo(),
  })
})

api.patch('/settings/scoring', (req, res) => {
  const dimensions = req.body?.dimensions
  if (!Array.isArray(dimensions) || dimensions.length !== 5) return res.status(400).json({ error: '需要 5 个匹配维度' })
  const sum = dimensions.reduce((s, d) => s + Number(d.weight || 0), 0)
  if (Math.abs(sum - 1) > 0.001) return res.status(400).json({ error: `权重合计需为 100%，当前 ${(sum * 100).toFixed(1)}%` })
  setSetting('scoring_override', { dimensions: dimensions.map((d, i) => ({ ...(effectiveScoring().scoring.dimensions[i] || {}), name: d.name, weight: Number(d.weight) })) })
  const v = effectiveScoring().version
  setSetting('rule_version', v)
  audit('周敏', 'update_scoring', 'config', 'scoring', 'weights', null, json(dimensions), '更新匹配权重')
  res.json({ ok: true, rule_config_version: v })
})

api.patch('/settings/thresholds', (req, res) => {
  const body = req.body || {}
  const current = effectiveThresholds().thresholds
  const merged = { ...current, ...body, field_confidence: { ...current.field_confidence, ...(body.field_confidence || {}) } }
  setSetting('thresholds_override', merged)
  audit('周敏', 'update_thresholds', 'config', 'thresholds', null, null, json(merged), '更新阈值')
  res.json({ ok: true, thresholds: merged })
})

api.post('/settings/integrations/:key/test', (req, res) => {
  const key = req.params.key
  const integrations = getSetting('integrations', {})
  if (!integrations[key]) return res.status(404).json({ error: '集成不存在' })
  integrations[key] = { ...integrations[key], status: key === 'llm' ? 'mock' : 'connected', checked_at: now() }
  setSetting('integrations', integrations)
  audit('周敏', 'test_integration', 'integration', key, null, null, 'connected', '连通性自检')
  res.json({ ok: true, integration: integrations[key] })
})

api.patch('/settings/chat-mappings/:chatId', (req, res) => {
  const row = get('SELECT * FROM chat_mappings WHERE chat_id = ?', [req.params.chatId])
  if (!row) return res.status(404).json({ error: '群绑定不存在' })
  const { job_id, enabled } = req.body || {}
  run('UPDATE chat_mappings SET job_id = COALESCE(?, job_id), enabled = COALESCE(?, enabled) WHERE chat_id = ?',
    [job_id || null, enabled == null ? null : (enabled ? 1 : 0), row.chat_id])
  audit('周敏', 'update_mapping', 'chat_mapping', row.chat_id, 'job_id', row.job_id, job_id || row.job_id, '更新群岗位绑定')
  res.json({ ok: true })
})

// ---------- assistant (P1) ----------
api.post('/assistant/query', (req, res) => {
  const q = String(req.body?.q || '').trim()
  if (!q) return res.status(400).json({ error: '请输入问题' })
  const candidate = all('SELECT * FROM candidates').find((c) => q.includes(c.name))
  if (candidate) {
    const app = get(
      `SELECT a.*, j.job_title FROM candidate_applications a JOIN jobs j ON j.id=a.job_id WHERE a.candidate_id=? ORDER BY a.updated_at DESC LIMIT 1`,
      [candidate.id],
    )
    const tasks = all("SELECT * FROM review_tasks WHERE candidate_id=? AND status='pending'", [candidate.id])
    return res.json({
      type: 'candidate', title: `${candidate.name} · 当前进度`,
      lines: app ? [
        `应聘岗位：${app.job_title}`,
        `当前阶段：${LABELS.stage[app.current_stage]}`,
        `匹配度：${app.match_score ?? '待计算'}`,
        `待处理：${tasks.length} 项`,
      ] : ['暂无在办申请'],
      link: app ? `/candidates/${app.id}` : null,
    })
  }
  if (/待办|任务|今天/.test(q)) {
    const tasks = all("SELECT * FROM review_tasks WHERE status='pending' ORDER BY created_at DESC LIMIT 6")
    return res.json({ type: 'tasks', title: `当前待办 ${tasks.length} 项`, lines: tasks.map((t) => `${LABELS.task_type[t.task_type]} · ${t.field_name || '冲突'}：${t.reason || ''}`.slice(0, 80)), link: '/inbox' })
  }
  if (/高匹配|匹配|候选人/.test(q)) {
    const rows = all("SELECT a.*, c.name, j.job_title FROM candidate_applications a JOIN candidates c ON c.id=a.candidate_id JOIN jobs j ON j.id=a.job_id WHERE a.match_score>=80 ORDER BY a.match_score DESC LIMIT 5")
    return res.json({ type: 'matches', title: '高匹配候选人', lines: rows.map((r) => `${r.name} · ${r.job_title} · ${r.match_score} 分`), link: '/candidates' })
  }
  res.json({
    type: 'help', title: '可以这样问我',
    lines: ['林嘉树现在到哪一步了？', '今天有哪些待办？', '给我看看高匹配候选人', '帮我预约林嘉树的二面'],
  })
})
