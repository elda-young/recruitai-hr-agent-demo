// 静态演示模式：用打包进页面的快照模拟完整 API（公网预览用，无需后端）
import snapshot from './demo-data.json'
import { SIM_SCENARIOS } from './demoScenarios'

const S: any = JSON.parse(JSON.stringify(snapshot))
const clone = (v: any) => JSON.parse(JSON.stringify(v))
const now = () => new Date().toISOString()
const uid = (p: string) => `${p}-DEMO-${Math.random().toString(36).slice(2, 7)}`

function params(path: string) {
  const [p, q] = path.split('?')
  return { p, q: new URLSearchParams(q || '') }
}

const stageLabel = (s: string) => S.meta.labels.stage[s] || s
const taskLabel = (t: string) => S.meta.labels.task_type[t] || t
const fieldLabel = (f: string) => ({
  candidate_name: '候选人', job_title: '应聘岗位', current_stage: '当前阶段', interview_round: '面试轮次',
  interview_result: '面试结果', interview_scheduled_at: '面试时间', event_occurred_at: '事件发生时间',
  interviewer_name: '面试人', evaluation: '面试评价', round: '面试轮次', phone: '手机号', owner_name: '负责人',
}[f] || f)

function appById(id: string) {
  return S.applications.find((a: any) => a.id === id)
}
function appByPair(cid?: string | null, jid?: string | null) {
  return S.applications.find((a: any) => a.candidate_id === cid && a.job_id === jid)
}
function tasksOfMessage(id: string) {
  return S.tasks.filter((t: any) => t.source_message_id === id)
}
function enrichTask(t: any) {
  return {
    ...t,
    task_label: taskLabel(t.task_type),
    field_label: t.field_name ? fieldLabel(t.field_name) : null,
    conflict_label: S.meta.labels.conflict_type?.[t.conflict_type] || t.conflict_type,
    overdue_hours: 0,
    sla_state: 'normal',
  }
}
function enrichMessage(m: any) {
  const ts = tasksOfMessage(m.id)
  const pending = ts.filter((t: any) => t.status === 'pending')
  const draft = m.parse_result || null
  return {
    ...m,
    attachment: m.attachment || null,
    parse_result: draft,
    write_summary: m.write_summary || null,
    status_label: S.meta.labels.ingest_status[m.ingest_status] || m.ingest_status,
    source_label: S.meta.labels.message_source[m.source_type] || m.source_type,
    candidate_name: draft?.candidate?.name || null,
    job_title: draft?.job?.title || null,
    summary: draft?.summary || String(m.content || '').slice(0, 40),
    task_counts: {
      pending: pending.length,
      field_review: pending.filter((t: any) => t.task_type === 'field_review').length,
      missing_info: pending.filter((t: any) => t.task_type === 'missing_info').length,
      conflict: pending.filter((t: any) => t.task_type === 'conflict').length,
    },
  }
}

function filterApps(params: URLSearchParams) {
  const q = (params.get('q') || '').trim().toLowerCase()
  const jobId = params.get('job_id') || ''
  const stage = params.get('stage') || ''
  const min = params.get('min') ? Number(params.get('min')) : null
  const max = params.get('max') ? Number(params.get('max')) : null
  const evaluation = params.get('evaluation') || ''
  const flag = params.get('flag') || ''
  let rows = S.applications.filter((a: any) => {
    if (q && !(`${a.name} ${a.job_title}`.toLowerCase().includes(q))) return false
    if (jobId && a.job_id !== jobId) return false
    if (stage && a.current_stage !== stage) return false
    if (min != null && !(a.match_score >= min)) return false
    if (max != null && !(a.match_score <= max)) return false
    if (flag === 'high_review' && !a.high_review) return false
    if (evaluation === 'missing' && !(a.evaluation_gaps > 0)) return false
    if (evaluation === 'has' && !(a.evaluation_count > 0)) return false
    return true
  })
  const sort = params.get('sort') || 'score'
  if (sort === 'updated') rows = rows.slice().sort((x: any, y: any) => String(y.updated_at).localeCompare(String(x.updated_at)))
  else if (sort === 'stage') {
    const order = ['hired', 'offer', 'hr_interview', 'interview_2', 'interview_1', 'resume_screen']
    rows = rows.slice().sort((x: any, y: any) => (order.indexOf(x.current_stage) + 1 || 9) - (order.indexOf(y.current_stage) + 1 || 9) || (y.match_score || 0) - (x.match_score || 0))
  } else rows = rows.slice().sort((x: any, y: any) => (y.match_score ?? -1) - (x.match_score ?? -1) || String(y.updated_at).localeCompare(String(x.updated_at)))
  const page = Math.max(1, Number(params.get('page') || 1))
  const size = Math.max(1, Math.min(100, Number(params.get('size') || 20)))
  return { items: rows.slice((page - 1) * size, page * size), total: rows.length, page, size }
}

function dashboardData() {
  const d = clone(S.dashboard)
  d.follow_ups = (d.follow_ups || []).slice().sort((a: any, b: any) =>
    (Number(b.days) || 0) - (Number(a.days) || 0) || (Number(b.pending_tasks) || 0) - (Number(a.pending_tasks) || 0))
  return d
}

function appDetail(id: string) {
  const base = S.appDetails[id]
  if (!base) throw new Error('申请不存在')
  const d = clone(base)
  d.application = { ...d.application, stage_label: stageLabel(d.application.current_stage) }
  d.tasks = S.tasks.filter((t: any) => t.application_id === id || t.candidate_id === d.candidate.id).map(enrichTask)
  return d
}

function docConflicts() {
  return S.tasks.filter((t: any) => t.source === 'doc_sync' && t.status === 'pending').map(enrichTask)
}

function docOverview() {
  const counts: any = {
    jobs: S.jobs.length,
    candidates: S.meta.counts.candidates,
    applications: S.applications.length,
    events: S.doc.sheets?.find((s: any) => s.key === 'events')?.rows || 0,
    evaluations: S.doc.sheets?.find((s: any) => s.key === 'evaluations')?.rows || 0,
    tasks: S.tasks.filter((t: any) => t.status === 'pending' && t.source === 'doc_sync').length,
  }
  return {
    ...S.doc,
    sheets: S.doc.sheets.map((s: any) => ({ ...s, rows: counts[s.key] ?? s.rows, last_sync_at: S.doc.last_sync_at })),
    conflicts: docConflicts(),
  }
}

function simulateMessage(preset?: any) {
  const p = preset || SIM_SCENARIOS[Math.floor(Math.random() * SIM_SCENARIOS.length)]
  const candidate = p.candidate || { id: null, name: null }
  const date = new Date().toISOString().slice(0, 10)
  const draft = {
    summary: p.summary || `${candidate.name || '未识别候选人'} · ${p.job?.title || '待选岗位'}`,
    candidate: candidate.id
      ? { id: candidate.id, name: candidate.name, confidence: 0.96, evidence: `原文点名「${candidate.name}」`, action: 'match' }
      : { id: null, name: candidate.name || null, confidence: candidate.name ? 0.9 : 0, evidence: candidate.name ? `原文点名「${candidate.name}」，系统无档案` : '未匹配到候选人', action: 'create' },
    other_candidates: [],
    job: p.job ? { id: p.job.id, title: p.job.title, confidence: 0.9, source: 'chat_mapping', evidence: `群「${p.chat}」绑定岗位` } : null,
    stage: p.stage || null,
    round: p.round || null,
    result: p.result || null,
    scheduled_at: p.scheduled_at || null,
    occurred_at: {
      timezone: 'Asia/Shanghai', raw_text: '模拟消息发送时间', normalized_date: date,
      normalized_time: null, precision: 'date_only', resolution: 'resolved', confidence: 0.9,
    },
    evaluation: p.evaluation || null,
    issues: p.issues || [],
    evidence_quote: p.content,
    field_confidence: {
      candidate_name: candidate.name ? 0.96 : 0,
      job_title: p.job ? 0.9 : 0,
      current_stage: p.stage?.confidence || 0,
      interview_round: p.round?.confidence || 0,
      interview_result: p.result?.confidence || 0,
      interview_scheduled_at: p.scheduled_at?.confidence || 0,
    },
    needs_review: true,
    review_reasons: (p.tasks || []).length ? ['存在待跟进项，需人工确认'] : ['模拟消息，请人工确认后写入'],
    detected_at: now(),
  }
  const n = S.messages.length + 1
  const msg = {
    id: `MSG-DEMO-${n}`, source_type: p.source || 'wecom_group', chat_id: p.chat_id || null,
    chat_name: p.chat || '招聘群', sender: p.sender || '周敏', sent_at: now(),
    content: p.content, msg_type: 'text', dedup_key: `demo:${Date.now()}:${n}`,
    ingest_status: 'review', parse_result: draft, parse_error: null, write_summary: null,
    attachment: null, ignored_at: null, created_at: now(),
  }
  const app = candidate.id && p.job?.id ? appByPair(candidate.id, p.job.id) : null
  const tasks = (p.tasks || []).map((t: any, i: number) => ({
    id: `TASK-DEMO-${Date.now()}-${i}`,
    task_type: t.task_type,
    source: 'inbox_msg',
    source_message_id: msg.id,
    candidate_id: candidate.id || null,
    application_id: app?.id || null,
    field_name: t.field_name,
    ai_value: t.ai_value || null,
    system_value: t.system_value || null,
    doc_value: null,
    conflict_type: t.conflict_type || null,
    confidence: 0.62,
    evidence: p.content,
    reason: t.reason,
    suggest: null,
    impact: null,
    status: 'pending',
    created_at: now(),
  }))
  S.messages.unshift(msg)
  if (tasks.length) S.tasks.unshift(...tasks)
  S.messageDetails[msg.id] = {
    message: enrichMessage(msg),
    tasks: tasks.map(enrichTask),
    application: app || null,
    can: { confirm: true, ignore: true, retry: false, manual: false, restore: false },
  }
  return msg
}

function ingestDemoMessage(body: any) {
  const content = String(body.content || '').trim()
  if (!content) throw new Error('消息内容必填')
  const today = new Date().toISOString().slice(0, 10)
  const app = S.applications.find((a: any) => content.includes(a.name))
  const cand = app ? { id: app.candidate_id, name: app.name } : null
  const stages = [
    ['二面', 'interview_2', '二面', 'second'],
    ['初面', 'interview_1', '一面', 'first'],
    ['一面', 'interview_1', '一面', 'first'],
    ['HR 面', 'hr_interview', 'HR 面', 'hr'],
    ['HR面', 'hr_interview', 'HR 面', 'hr'],
    ['offer', 'offer', 'Offer', 'other'],
  ] as const
  const hit = stages.find((x) => content.includes(x[0]))
  const result = /未通过|不通过|拒了/.test(content) ? 'failed' : /通过|过了/.test(content) ? 'passed' : null
  const draft = {
    summary: `${cand?.name || '未识别候选人'} · ${app?.job_title || '待选岗位'}${hit ? ` ${hit[2]}` : ''}`,
    candidate: cand
      ? { id: cand.id, name: cand.name, confidence: 0.96, evidence: `原文点名「${cand.name}」`, action: 'match' }
      : { id: null, name: null, confidence: 0, evidence: '未匹配到候选人', action: 'create' },
    other_candidates: [],
    job: app ? { id: app.job_id, title: app.job_title, confidence: 0.9, source: 'application', evidence: '候选人唯一在办申请' } : null,
    stage: hit ? { value: hit[1], label: hit[2], confidence: 0.9 } : null,
    round: hit ? { value: hit[3], label: hit[2], confidence: 0.9 } : null,
    result: result ? { value: result, label: result === 'passed' ? '通过' : '未通过', confidence: 0.88 } : null,
    scheduled_at: null,
    occurred_at: { timezone: 'Asia/Shanghai', raw_text: '手动录入', normalized_date: today, normalized_time: null, precision: 'date_only', resolution: 'resolved', confidence: 0.8 },
    evaluation: /评价|沟通|技术|不错|一般/.test(content) ? { summary: content, raw_comment: content, recommendation: '待评估' } : null,
    issues: cand ? [] : [{ field: 'candidate_name', message: '未匹配候选人，请人工确认' }],
    evidence_quote: content,
    field_confidence: { candidate_name: cand ? 0.96 : 0, job_title: app ? 0.9 : 0, current_stage: hit ? 0.9 : 0 },
    needs_review: true,
    review_reasons: ['手动录入/导入，需人工确认'],
    detected_at: now(),
  }
  const n = S.messages.length + 1
  const msg = {
    id: `MSG-DEMO-${n}`, source_type: body.source_type || 'manual', chat_id: null,
    chat_name: body.chat_name || '手动录入', sender: body.sender || '周敏', msg_type: 'text',
    sent_at: body.sent_at || now(), content, dedup_key: body.dedup_key || `demo:${Date.now()}:${n}`,
    ingest_status: 'review', parse_result: draft, parse_error: null, write_summary: null,
    attachment: null, ignored_at: null, created_at: now(),
  }
  S.messages.unshift(msg)
  S.messageDetails[msg.id] = { message: enrichMessage(msg), tasks: [], application: app || null, can: { confirm: true, ignore: true, retry: false, manual: false, restore: false } }
  return msg
}

function confirmMessage(id: string, overrides: any = {}) {
  const m = S.messages.find((x: any) => x.id === id)
  if (!m) throw new Error('消息不存在')
  const d = clone(m.parse_result || {})
  if (overrides.job_id) {
    const j = S.jobs.find((x: any) => x.id === overrides.job_id)
    if (j) d.job = { id: j.id, title: j.job_title, confidence: 1, source: 'manual', evidence: '人工选择' }
  }
  if (overrides.stage) d.stage = { value: overrides.stage, label: stageLabel(overrides.stage), confidence: 1 }
  if (overrides.round) d.round = { value: overrides.round, label: S.meta.labels.interview_round[overrides.round], confidence: 1 }
  if (overrides.result) d.result = { value: overrides.result, label: S.meta.labels.interview_result[overrides.result], confidence: 1 }
  if (overrides.schedule_date) {
    d.scheduled_at = { ...(d.scheduled_at || {}), normalized_date: overrides.schedule_date, normalized_time: overrides.schedule_time || null, resolution: overrides.schedule_time ? 'resolved' : 'partial', confidence: overrides.schedule_time ? 1 : 0.8 }
  }
  m.parse_result = d
  m.ingest_status = 'done'
  m.write_summary = { candidate: d.candidate?.name, stage: d.stage?.label, written_at: now() }
  const msgTasks = S.tasks.filter((t: any) => t.source_message_id === id)
  msgTasks.forEach((t: any) => { t.status = 'resolved'; t.resolved_at = now(); t.resolution_way = 'accept' })
  const app = appByPair(d.candidate?.id, d.job?.id)
  if (app && d.stage?.value) { app.current_stage = d.stage.value; app.stage_label = d.stage.label; app.updated_at = now() }
  if (app && d.evaluation) {
    const detail = S.appDetails[app.id]
    const exists = (detail?.evaluations || []).some((e: any) => e.source_message_id === id)
    if (detail && !exists) {
      const ev = {
        id: uid('EVA'), interview_id: null, application_id: app.id,
        interviewer_id: null, interviewer_name: d.evaluation.interviewer_name || '面试官',
        overall_comment: d.evaluation.summary || d.evaluation.raw_comment || '',
        strengths: d.evaluation.strengths || [],
        improvement_areas: d.evaluation.risks || [],
        evidence_examples: d.evidence_quote,
        recommendation: d.evaluation.recommendation || 'unknown',
        dimension_scores: (d.evaluation.dimensions || []).map((x: any) => ({ dimension: x.name, note: x.note, score: x.score })),
        source_type: 'wecom_group', source_message_id: id, review_status: 'confirmed',
        version_no: 1, evaluated_at: now(), submitted_at: now(), created_at: now(), updated_at: now(),
      }
      detail.evaluations = [ev, ...(detail.evaluations || [])]
      detail.application.evaluation_count = (detail.application.evaluation_count || 0) + 1
      app.evaluation_count = (app.evaluation_count || 0) + 1
    }
  }
  S.messageDetails[id] = { message: enrichMessage(m), tasks: msgTasks.map(enrichTask), application: app || null, can: { confirm: false, ignore: false, retry: false, manual: false, restore: false } }
  return { ok: true, summary: { candidate: d.candidate?.name, stage: d.stage?.label, tasks_open: 0 } }
}

export async function demoRequest(path: string, method = 'GET', body: any = {}) {
  const { p, q } = params(path)
  await new Promise((r) => setTimeout(r, 60))

  if (method === 'GET') {
    if (p === '/meta') return S.meta
    if (p === '/dashboard') return dashboardData()
    if (p === '/jobs') {
      let items = S.jobs
      const st = q.get('status') || 'all'
      if (st !== 'all') items = items.filter((j: any) => j.job_status === st)
      const kw = (q.get('q') || '').toLowerCase()
      if (kw) items = items.filter((j: any) => j.job_title.toLowerCase().includes(kw))
      return { items, total: items.length }
    }
    if (/^\/jobs\/[^/]+$/.test(p)) return S.jobDetails[p.split('/')[2]]
    if (p === '/applications') return filterApps(q)
    if (/^\/applications\/[^/]+\/match-history$/.test(p)) {
      const d = appDetail(p.split('/')[2])
      return { items: d.match_history || [] }
    }
    if (/^\/applications\/[^/]+$/.test(p)) return appDetail(p.split('/')[2])
    if (p === '/messages') {
      let rows = S.messages.slice().sort((a: any, b: any) => String(b.sent_at).localeCompare(String(a.sent_at)))
      const status = q.get('status') || 'all'
      const view = q.get('view') || ''
      const source = q.get('source') || ''
      const range = q.get('range') || 'all'
      const kw = (q.get('q') || '').toLowerCase()
      if (status !== 'all') rows = rows.filter((m: any) => m.ingest_status === status)
      if (view === 'todo') rows = rows.filter((m: any) => m.ingest_status === 'review' || tasksOfMessage(m.id).some((t: any) => t.status === 'pending' && ['missing_info', 'conflict'].includes(t.task_type)))
      if (source) rows = rows.filter((m: any) => m.source_type === source)
      if (kw) rows = rows.filter((m: any) => `${m.content} ${m.chat_name} ${m.sender}`.toLowerCase().includes(kw))
      if (range === 'today') rows = rows.filter((m: any) => String(m.sent_at).slice(0, 10) === new Date().toISOString().slice(0, 10))
      const items = rows.map(enrichMessage)
      const count = (fn: (m: any) => boolean) => S.messages.filter(fn).length
      return {
        items, total: items.length,
        counts: {
          all: S.messages.length,
          review: count((m) => m.ingest_status === 'review'),
          done: count((m) => m.ingest_status === 'done'),
          failed: count((m) => m.ingest_status === 'failed'),
          ignored: count((m) => m.ingest_status === 'ignored'),
          parsing: count((m) => m.ingest_status === 'parsing'),
          todo: S.messages.filter((m: any) => m.ingest_status === 'review' || tasksOfMessage(m.id).some((t: any) => t.status === 'pending' && ['missing_info', 'conflict'].includes(t.task_type))).length,
          open_tasks: S.tasks.filter((t: any) => t.status === 'pending' && t.source === 'inbox_msg').length,
        },
        chats: [],
      }
    }
    if (/^\/messages\/[^/]+$/.test(p)) {
      const id = p.split('/')[2]
      if (!S.messageDetails[id]) throw new Error('消息不存在')
      const d = S.messageDetails[id]
      d.message = enrichMessage(S.messages.find((m: any) => m.id === id))
      d.tasks = tasksOfMessage(id).map(enrichTask)
      return d
    }
    if (p === '/tasks') {
      let items = S.tasks.map(enrichTask).map((t: any) => {
        const m = S.messages.find((x: any) => x.id === t.source_message_id)
        const a = t.application_id ? appById(t.application_id) : null
        return { ...t, message_content: m?.content || null, chat_name: m?.chat_name || null, candidate_name: a?.name || t.candidate_name || null, job_title: a?.job_title || null }
      })
      const st = q.get('status') || 'pending'
      if (st !== 'all') items = items.filter((t: any) => t.status === st)
      const source = q.get('source') || ''
      if (source) items = items.filter((t: any) => t.source === source)
      const type = q.get('type') || ''
      if (type) items = items.filter((t: any) => t.task_type === type)
      return { items }
    }
    if (p === '/tencent-doc/overview') return docOverview()
    if (p === '/tencent-doc/logs') return { items: S.doc.logs || [] }
    if (p === '/tencent-doc/conflicts') return { items: docConflicts() }
    if (p === '/settings') return S.settings
    throw new Error(`静态演示未实现 GET ${p}`)
  }

  if (p === '/messages/simulate') {
    const m = simulateMessage(body.preset)
    return { id: m.id, status: 'review' }
  }
  if (p === '/messages/ingest') {
    const m = ingestDemoMessage(body)
    return { id: m.id, status: 'review' }
  }
  if (p === '/messages/batch') {
    const results = (body.ids || []).map((id: string) => {
      try {
        if (body.action === 'confirm') return { id, ...confirmMessage(id) }
        if (body.action === 'ignore') { const m = S.messages.find((x: any) => x.id === id); if (m) m.ingest_status = 'ignored'; return { id, ok: true } }
        return { id, ok: true }
      } catch (e: any) { return { id, error: e.message } }
    })
    return { results }
  }
  if (/^\/messages\/[^/]+\/confirm$/.test(p)) return confirmMessage(p.split('/')[2], body.overrides || {})
  if (/^\/messages\/[^/]+\/ignore$/.test(p)) {
    const m = S.messages.find((x: any) => x.id === p.split('/')[2]); if (m) m.ingest_status = 'ignored'
    return { ok: true }
  }
  if (/^\/messages\/[^/]+\/(retry|manual|restore)$/.test(p)) {
    const m = S.messages.find((x: any) => x.id === p.split('/')[2]); if (m) m.ingest_status = 'review'
    return { ok: true, status: 'review' }
  }
  if (/^\/tasks\/[^/]+\/resolve$/.test(p)) {
    const t = S.tasks.find((x: any) => x.id === p.split('/')[2])
    if (t) { t.status = 'resolved'; t.resolved_at = now(); t.resolution_way = body.way || 'accept'; t.resolution_reason = body.reason || null }
    return { ok: true }
  }
  if (/^\/tencent-doc\/conflicts\/[^/]+\/resolve$/.test(p)) {
    const t = S.tasks.find((x: any) => x.id === p.split('/')[3])
    if (t) { t.status = 'resolved'; t.resolution_way = body.way || 'accept_system'; t.resolution_reason = body.reason || null; t.resolved_at = now() }
    S.doc.logs = S.doc.logs || []
    S.doc.logs.unshift({ id: uid('SYN'), direction: body.way === 'accept_system' ? 'write_back' : 'import', sheet_name: '文档冲突', success_count: 1, fail_count: 0, operator: '周敏', object_ref: t?.conflict_id, field_name: t?.field_name, system_value: t?.system_value, doc_value: t?.doc_value, resolution_result: body.way === 'accept_system' ? '系统优先' : '文档优先', resolved_by: '周敏', created_at: now() })
    return { ok: true }
  }
  if (/^\/tencent-doc\/conflicts\/[^/]+\/rollback$/.test(p)) {
    const t = S.tasks.find((x: any) => x.id === p.split('/')[3])
    if (t) { t.status = 'pending'; t.resolution_way = null; t.resolved_at = null }
    return { ok: true }
  }
  if (p === '/tencent-doc/sync') {
    const ts = now()
    S.doc.last_sync_at = ts
    S.doc.doc.last_sync_at = ts
    S.doc.logs = S.doc.logs || []
    S.doc.logs.unshift({ id: uid('SYN'), direction: 'write_back', sheet_name: '全部 6 张子表', success_count: S.applications.length, fail_count: 0, operator: '周敏', created_at: ts })
    return { ok: true, synced_at: ts, conflicts: docConflicts().length, records: S.applications.length }
  }
  if (p === '/settings/scoring') {
    body.dimensions.forEach((d: any, i: number) => { if (S.settings.scoring.dimensions[i]) S.settings.scoring.dimensions[i].weight = d.weight })
    S.settings.versions.rule_config_version = `R-demo-${Math.random().toString(36).slice(2, 6)}`
    return { ok: true, rule_config_version: S.settings.versions.rule_config_version }
  }
  if (p === '/settings/thresholds') {
    S.settings.thresholds = { ...S.settings.thresholds, ...body, field_confidence: { ...S.settings.thresholds.field_confidence, ...(body.field_confidence || {}) } }
    return { ok: true, thresholds: S.settings.thresholds }
  }
  if (/^\/settings\/integrations\/[^/]+\/test$/.test(p)) {
    const key = p.split('/')[3]
    const it = S.settings.integrations[key]
    if (it) { it.status = key === 'llm' ? 'mock' : 'connected'; it.checked_at = now() }
    return { ok: true, integration: it }
  }
  if (/^\/settings\/chat-mappings\/[^/]+$/.test(p)) {
    const chatId = decodeURIComponent(p.split('/')[3])
    const m = S.settings.mappings.find((x: any) => x.chat_id === chatId)
    if (m && body.job_id) { m.job_id = body.job_id; const j = S.jobs.find((x: any) => x.id === body.job_id); m.job_title = j?.job_title }
    return { ok: true }
  }
  if (/^\/jobs\/[^/]+\/jd\/parse$/.test(p)) {
    const d = S.jobDetails[p.split('/')[2]]
    const parsed = d?.current_jd?.parsed_content || {}
    return { parsed: { ...parsed, parse_confidence: 0.94, review_required: false, issues: [] }, extracted_by: 'static-demo' }
  }
  if (/^\/jobs\/[^/]+\/jd\/confirm$/.test(p)) {
    const id = p.split('/')[2]
    const d = S.jobDetails[id]
    if (d) {
      const n = Number(String(d.job.current_jd_version).replace(/\D/g, '')) + 1
      d.job.current_jd_version = `v${n}`
      d.versions.unshift({ id: uid('JDV'), job_id: id, jd_version: `v${n}`, parsed_content: body.parsed, confirmed_by: '周敏', confirmed_at: now(), created_at: now() })
      d.current_jd = d.versions[0]
    }
    return { jd_version: `v${(d?.versions?.length || 1)}` }
  }
  if (p === '/jobs') {
    const id = uid('JOB')
    const job = { id, job_title: body.job_title, department: body.department, recruiter_name: '周敏', hiring_manager_name: '待定', headcount: body.headcount || 1, job_status: 'recruiting', current_jd_version: 'v1', required_skills: body.required_skills || [], preferred_skills: [], experience_requirement: body.experience_requirement, education_requirement: body.education_requirement, location: body.location, applications: 0, high_matches: 0, interviewing: 0, avg_score: 0, status_label: '招聘中' }
    S.jobs.unshift(job)
    S.jobDetails[id] = { job, current_jd: { jd_version: 'v1', parsed_content: null }, versions: [], counts: { applications: 0, high_matches: 0, avg_score: 0 }, stage_counts: S.meta.stageOrder.map((s: string) => ({ stage: s, label: S.meta.labels.stage[s], count: 0 })) }
    return { id }
  }
  if (/^\/candidates\/[^/]+\/resumes$/.test(p)) {
    return { id: uid('RES'), resume: { parse_confidence: 0.86, missing_fields: [] } }
  }
  if (/^\/applications\/[^/]+\/match$/.test(p)) {
    const d = S.appDetails[p.split('/')[2]]
    return d?.match || { match_score: 80, dimensions: [] }
  }
  if (p === '/assistant/query') {
    const qtext = String(body.q || '')
    const app = S.applications.find((a: any) => qtext.includes(a.name))
    if (app) {
      const pending = S.tasks.filter((t: any) => t.application_id === app.id && t.status === 'pending').length
      return { type: 'candidate', title: `${app.name} · 当前进度`, lines: [`应聘岗位：${app.job_title}`, `当前阶段：${stageLabel(app.current_stage)}`, `匹配度：${app.match_score ?? '待计算'}`, `待处理：${pending} 项`], link: `/candidates/${app.id}` }
    }
    if (/待办|任务|今天/.test(qtext)) {
      const list = S.tasks.filter((t: any) => t.status === 'pending').slice(0, 6)
      return { type: 'tasks', title: `当前待办 ${list.length} 项`, lines: list.map((t: any) => `${taskLabel(t.task_type)} · ${fieldLabel(t.field_name)}：${t.reason || ''}`.slice(0, 80)), link: '/inbox' }
    }
    return { type: 'help', title: '可以这样问我', lines: ['林嘉树现在到哪一步了？', '今天有哪些待办？', '给我看看高匹配候选人', '帮我预约林嘉树的二面'] }
  }
  throw new Error(`静态演示未实现 ${method} ${p}`)
}

export function demoExportCsv(sheet: string) {
  const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`
  let headers: string[] = []
  let rows: any[][] = []
  if (sheet === 'applications' || sheet === 'candidates') {
    headers = ['候选人', '岗位', '匹配度', '当前阶段', '状态', '负责人', '最近更新']
    rows = S.applications.map((a: any) => [a.name, a.job_title, a.match_score, stageLabel(a.current_stage), a.status_label, a.owner_name, String(a.updated_at).slice(0, 10)])
  } else if (sheet === 'jobs') {
    headers = ['岗位名称', '部门', '招聘负责人', '招聘人数', '状态', 'JD 版本']
    rows = S.jobs.map((j: any) => [j.job_title, j.department, j.recruiter_name, j.headcount, j.status_label, j.current_jd_version])
  } else {
    headers = ['对象', '字段', '类型', 'AI 建议值', '状态']
    rows = S.tasks.map((t: any) => [t.target_type, fieldLabel(t.field_name), taskLabel(t.task_type), t.ai_value || t.doc_value, t.status])
  }
  return '\uFEFF' + [headers, ...rows].map((r) => r.map(esc).join(',')).join('\r\n')
}
