// 消息 → 解析 → 分流 → 写入 → 任务闭环（PRD 4.2 / 8.3 / 8.6）
import { all, get, run, tx, json, jsonParse, uid, audit } from '../db.js'
import { LABELS, STAGE_ORDER } from '../config/constants.js'
import { STAGE_RULES } from '../config/index.js'
import { extractDraft } from './parse.js'
import { llmAvailable, llmExtract } from './llm.js'

const now = () => new Date().toISOString()
const plusHours = (iso, h) => new Date(new Date(iso).getTime() + h * 3600_000).toISOString()

const FIELD_LABELS = {
  candidate_name: '候选人', job_title: '应聘岗位', current_stage: '当前阶段',
  interview_round: '面试轮次', interview_result: '面试结果',
  interview_scheduled_at: '面试时间', event_occurred_at: '事件发生时间',
  interviewer_name: '面试人', overall_comment: '综合评价', recommendation: '面试建议',
  evaluation: '面试评价', round: '面试轮次',
}

export function fieldLabel(field) {
  return FIELD_LABELS[field] || field
}

function taskBase(message, draft) {
  let applicationId = null
  if (draft.candidate?.id && draft.job?.id) {
    const app = get('SELECT id FROM candidate_applications WHERE candidate_id = ? AND job_id = ?', [draft.candidate.id, draft.job.id])
    applicationId = app?.id || null
  }
  return {
    source: 'inbox_msg',
    source_message_id: message.id,
    candidate_id: draft.candidate?.id || null,
    application_id: applicationId,
    target_type: 'application',
    target_id: applicationId,
    sla_due_at: plusHours(now(), 24),
    assigned_to: message.sender || '周敏',
    status: 'pending',
    created_at: now(),
  }
}

function insertTask(row) {
  const id = uid('TSK')
  run(
    `INSERT INTO review_tasks(id,task_type,source,source_message_id,conflict_id,target_type,target_id,candidate_id,application_id,field_name,ai_value,system_value,doc_value,conflict_type,system_updated_at,doc_edited_at,doc_edited_by,confidence,evidence,reason,suggest,impact,status,resolution_way,resolution_reason,created_at,sla_due_at,resolved_at,rolled_back_at,assigned_to,resolved_by,batch_id)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [id, row.task_type, row.source, row.source_message_id || null, row.conflict_id || null,
      row.target_type || null, row.target_id || null, row.candidate_id || null, row.application_id || null,
      row.field_name || null, row.ai_value ?? null, row.system_value ?? null, row.doc_value ?? null,
      row.conflict_type || null, row.system_updated_at || null, row.doc_edited_at || null, row.doc_edited_by || null,
      row.confidence ?? null, row.evidence || null, row.reason || null, row.suggest || null, row.impact || null,
      row.status || 'pending', row.resolution_way || null, row.resolution_reason || null,
      row.created_at || now(), row.sla_due_at || null, row.resolved_at || null, row.rolled_back_at || null,
      row.assigned_to || null, row.resolved_by || null, row.batch_id || null],
  )
  return id
}

function clearMessageTasks(messageId) {
  run("DELETE FROM review_tasks WHERE source_message_id = ? AND status = 'pending'", [messageId])
}

export function createTasks(message, draft) {
  const base = taskBase(message, draft)
  const created = []
  const msgShort = message.content.length > 60 ? message.content.slice(0, 60) + '…' : message.content

  // 同一消息内同类型同字段只建一条任务
  const seenTask = new Set()
  const duplicated = (type, field) => {
    const key = `${type}:${field}`
    if (seenTask.has(key)) return true
    seenTask.add(key)
    return false
  }

  // 字段值可疑（field_review）：有值、置信度 < 0.85，且不是岗位
  for (const [field, conf] of Object.entries(draft.field_confidence || {})) {
    if (conf == null || conf >= 0.85) continue
    if (field === 'job_title') continue // AUD-010：岗位不建任务
    if (field === 'interview_scheduled_at' && draft.scheduled_at?.resolution !== 'resolved') continue // 只到时段/未解析时统一走 missing_info，避免重复任务
    let aiValue = null
    if (field === 'candidate_name') aiValue = draft.candidate?.name
    else if (field === 'current_stage') aiValue = draft.stage?.label
    else if (field === 'interview_round') aiValue = draft.round?.label
    else if (field === 'interview_result') aiValue = draft.result?.label
    else if (field === 'interview_scheduled_at') aiValue = draft.scheduled_at?.raw_text
    else if (field === 'event_occurred_at') aiValue = draft.occurred_at?.raw_text
    else if (field === 'evaluation') aiValue = '面试评价（置信度偏低）'
    if (aiValue == null) continue
    if (duplicated('field_review', field)) continue
    created.push(insertTask({
      ...base,
      task_type: 'field_review',
      field_name: field,
      ai_value: aiValue,
      confidence: conf,
      evidence: draft.evidence_quote,
      reason: `字段「${fieldLabel(field)}」置信度 ${conf.toFixed(2)}，低于自动写入线 0.85`,
      suggest: '核对原文后接受建议值或手动修正',
      impact: `影响「${draft.candidate?.name || '候选人'} · ${draft.job.title || '岗位待定'}」的台账写入`,
    }))
  }

  // 缺失与冲突申报
  for (const issue of draft.issues || []) {
    if (issue.issue_type === 'missing_value') {
      if (duplicated('missing_info', issue.field)) continue
      created.push(insertTask({
        ...base,
        task_type: 'missing_info',
        field_name: issue.field,
        ai_value: null,
        confidence: draft.field_confidence?.[issue.field] ?? null,
        evidence: issue.evidence || draft.evidence_quote,
        reason: issue.suggestion || `缺少必填字段「${fieldLabel(issue.field)}」`,
        suggest: `补齐「${fieldLabel(issue.field)}」后关闭`,
        impact: '缺该字段无法完整落库或无法计算 SLA',
      }))
    } else if (issue.issue_type === 'value_conflict') {
      if (duplicated('conflict', issue.field)) continue
      created.push(insertTask({
        ...base,
        task_type: 'conflict',
        field_name: issue.field,
        ai_value: (issue.values || [])[1] || null,
        system_value: (issue.values || [])[0] || null,
        confidence: draft.field_confidence?.[issue.field] ?? null,
        evidence: issue.evidence || draft.evidence_quote,
        reason: `同一对象同一字段出现互斥值：${(issue.values || []).join(' / ')}`,
        suggest: issue.suggestion || '保留双记录，就地接受建议值或驳回',
        impact: '影响该申请的结果与漏斗统计，需在收件箱待跟进裁决',
      }))
    }
  }
  return created
}

function stageIndex(stage) {
  return STAGE_ORDER.indexOf(stage)
}

export function validateStage(from, to, reason) {
  if (!to) return { ok: true }
  if (from === to) return { ok: true }
  const allowed = STAGE_RULES.allowed[from] || []
  if (!allowed.includes(to)) return { ok: false, message: `不允许从「${LABELS.stage[from] || from}」流转到「${LABELS.stage[to] || to}」` }
  const skip = stageIndex(to) - stageIndex(from) > 1
  if (skip && STAGE_RULES.require_reason_on_skip && !String(reason || '').trim()) {
    return { ok: false, message: '跳级流转必须填写理由' }
  }
  return { ok: true, skip }
}

function ensureInterviewRecord(appId, round, patch) {
  const r = round && round !== 'unknown' ? round : 'first'
  let record = get('SELECT * FROM interview_records WHERE application_id = ? AND round = ?', [appId, r])
  if (!record) {
    const id = uid('INT')
    run(
      `INSERT INTO interview_records(id,application_id,round,scheduled_at,completed_at,interviewer_names,interview_status,result,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?)`,
      [id, appId, r, patch.scheduled_at || null, patch.completed_at || null, patch.interviewer_names || null,
        patch.interview_status || 'scheduled', patch.result || null, now(), now()],
    )
    return get('SELECT * FROM interview_records WHERE id = ?', [id])
  }
  run(
    `UPDATE interview_records SET scheduled_at = COALESCE(?, scheduled_at), completed_at = COALESCE(?, completed_at),
       interviewer_names = COALESCE(?, interviewer_names), interview_status = COALESCE(?, interview_status),
       result = COALESCE(?, result), updated_at = ? WHERE id = ?`,
    [patch.scheduled_at || null, patch.completed_at || null, patch.interviewer_names || null,
      patch.interview_status || null, patch.result || null, now(), record.id],
  )
  return get('SELECT * FROM interview_records WHERE id = ?', [record.id])
}

function buildDatetime(date, time) {
  if (!date) return null
  const t = time && /^\d{2}:\d{2}$/.test(time) ? time : null
  return `${date}T${t || '00:00'}:00+08:00`
}

function combinedDraft(draft, overrides) {
  const d = JSON.parse(JSON.stringify(draft || {}))
  if (overrides.candidate_name) {
    d.candidate = { ...(d.candidate || {}), name: overrides.candidate_name }
  }
  if (overrides.job_id) {
    const job = get('SELECT * FROM jobs WHERE id = ?', [overrides.job_id])
    if (job) d.job = { id: job.id, title: job.job_title, confidence: 1, source: 'manual', evidence: '人工选择' }
  }
  if (overrides.stage) d.stage = { value: overrides.stage, label: LABELS.stage[overrides.stage], confidence: 1 }
  if (overrides.round) d.round = { value: overrides.round, label: LABELS.interview_round[overrides.round], confidence: 1 }
  if (overrides.result) d.result = { value: overrides.result, label: LABELS.interview_result[overrides.result], confidence: 1 }
  if (overrides.schedule_date) {
    const dt = buildDatetime(overrides.schedule_date, overrides.schedule_time)
    d.scheduled_at = {
      ...(d.scheduled_at || {}),
      normalized_date: overrides.schedule_date,
      normalized_time: overrides.schedule_time || null,
      normalized_datetime: dt,
      precision: overrides.schedule_time ? 'date_time' : 'date_only',
      resolution: overrides.schedule_time ? 'resolved' : 'partial',
      raw_text: d.scheduled_at?.raw_text || '人工补录',
      confidence: overrides.schedule_time ? 1 : 0.8,
    }
  } else if (overrides.schedule_time && d.scheduled_at?.normalized_date) {
    d.scheduled_at.normalized_time = overrides.schedule_time
    d.scheduled_at.normalized_datetime = buildDatetime(d.scheduled_at.normalized_date, overrides.schedule_time)
    d.scheduled_at.precision = 'date_time'
    d.scheduled_at.resolution = 'resolved'
    d.scheduled_at.confidence = 1
  }
  if (overrides.occurred_date) {
    d.occurred_at = {
      ...(d.occurred_at || {}),
      normalized_date: overrides.occurred_date,
      normalized_time: overrides.occurred_time || null,
      normalized_datetime: buildDatetime(overrides.occurred_date, overrides.occurred_time),
      precision: overrides.occurred_time ? 'date_time' : 'date_only',
      resolution: 'resolved',
      raw_text: d.occurred_at?.raw_text || '人工补录',
      confidence: 1,
    }
  }
  if (overrides.evaluation) {
    d.evaluation = { ...(d.evaluation || {}), ...overrides.evaluation }
  }
  return d
}

function resolveTaskState(messageId, draft, appId) {
  const tasks = all("SELECT * FROM review_tasks WHERE source_message_id = ? AND status = 'pending'", [messageId])
  const closed = []
  const open = []
  for (const task of tasks) {
    if (task.task_type === 'conflict') { open.push(task); continue }
    let resolved = task.task_type === 'field_review'
    if (task.task_type === 'missing_info') {
      if (task.field_name === 'interview_scheduled_at') resolved = draft.scheduled_at?.resolution === 'resolved'
      else if (task.field_name === 'round') resolved = draft.round && draft.round.value !== 'unknown' && ['first', 'second', 'third', 'hr'].includes(draft.round.value)
      else if (task.field_name === 'interviewer_name') resolved = !!draft.evaluation?.interviewer_name
      else if (task.field_name === 'event_occurred_at') resolved = !!draft.occurred_at?.normalized_date
      else resolved = false
    }
    if (resolved) {
      run(
        "UPDATE review_tasks SET status = 'resolved', resolution_way = ?, resolved_at = ?, resolved_by = ?, application_id = COALESCE(application_id, ?) WHERE id = ?",
        ['confirm_write', now(), '周敏', appId, task.id],
      )
      closed.push({ ...task, status: 'resolved', resolution_way: 'confirm_write' })
    } else {
      run('UPDATE review_tasks SET application_id = COALESCE(application_id, ?) WHERE id = ?', [appId, task.id])
      open.push(task)
    }
  }
  return { closed, open }
}

export function writeMessage(messageId, options = {}) {
  const message = get('SELECT * FROM ingested_messages WHERE id = ?', [messageId])
  if (!message) throw new Error('消息不存在')
  if (message.ingest_status === 'done' && !options.force) {
    return { already_done: true, summary: jsonParse(message.write_summary, null) }
  }
  const baseDraft = options.draft || jsonParse(message.parse_result, null)
  if (!baseDraft) throw new Error('缺少解析结果，无法写入')
  const draft = combinedDraft(baseDraft, options.overrides || {})
  const actor = options.actor || '周敏'
  const auto = !!options.auto

  return tx(() => {
    // 1 候选人
    let candidate = null
    if (draft.candidate?.id) candidate = get('SELECT * FROM candidates WHERE id = ?', [draft.candidate.id])
    if (!candidate && draft.candidate?.name) {
      candidate = get('SELECT * FROM candidates WHERE name = ? LIMIT 1', [draft.candidate.name])
    }
    if (!candidate && draft.candidate?.name) {
      const id = uid('C')
      run(
        `INSERT INTO candidates(id,name,phone,email,current_company,city,source_type,owner_id,owner_name,tags,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
        [id, draft.candidate.name, null, null, null, null, message.source_type, 'u_zhou', '周敏', json(['消息建档']), now(), now()],
      )
      candidate = get('SELECT * FROM candidates WHERE id = ?', [id])
      audit(actor, 'create_candidate', 'candidate', id, 'name', null, draft.candidate.name, `来自消息 ${message.id}`)
    }
    if (!candidate) throw new Error('候选人未确定：请在确认表单选择或输入候选人')

    // 2 岗位
    if (!draft.job?.id) throw new Error('岗位未确定：请在确认表单选择岗位')
    const job = get('SELECT * FROM jobs WHERE id = ?', [draft.job.id])
    if (!job) throw new Error('岗位不存在')
    if (job.job_status === 'closed') throw new Error('岗位已关闭，不能写入新进展')

    // 3 申请
    let application = get('SELECT * FROM candidate_applications WHERE candidate_id = ? AND job_id = ?', [candidate.id, job.id])
    const fields = []
    if (!application) {
      const id = uid('APP')
      run(
        `INSERT INTO candidate_applications(id,candidate_id,job_id,resume_id,match_score,current_stage,application_status,owner_id,owner_name,last_match_at,last_event_at,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [id, candidate.id, job.id, null, null, 'resume_screen', 'active', job.recruiter_id, job.recruiter_name, null, message.sent_at, now(), now()],
      )
      application = get('SELECT * FROM candidate_applications WHERE id = ?', [id])
      fields.push({ name: '岗位申请', old: '无', new: `${job.job_title}` })
      audit(actor, 'create_application', 'application', id, 'job_id', null, job.id, `来自消息 ${message.id}`)
    }
    if (!application.resume_id) {
      const resume = get('SELECT * FROM resumes WHERE candidate_id = ? ORDER BY version_no DESC LIMIT 1', [candidate.id])
      if (resume) run('UPDATE candidate_applications SET resume_id = ? WHERE id = ?', [resume.id, application.id])
    }

    const oldStage = application.current_stage
    const targetStage = draft.stage?.value || null
    // 只允许前向流转：原文提到更早阶段（如「简历先放着」）视为背景描述，不回退阶段
    const forward = !!targetStage && stageIndex(targetStage) > stageIndex(oldStage)
    const stageResult = forward ? validateStage(oldStage, targetStage, draft.stage?.reason || options.reason) : { ok: true, skip: false }
    if (!stageResult.ok) throw new Error(stageResult.message)

    const occurredISO = draft.occurred_at?.normalized_datetime || draft.occurred_at?.normalized_date
      ? (draft.occurred_at.normalized_datetime || `${draft.occurred_at.normalized_date}T00:00:00+08:00`)
      : message.sent_at
    let evaluationsWritten = 0
    let interviewId = null
    const destinations = []

    // 4 面试安排 / 取消
    if (draft.scheduled_at && (draft.round || draft.stage)) {
      const round = draft.round?.value || (targetStage ? { interview_1: 'first', interview_2: 'second', interview_3: 'third', hr_interview: 'hr' }[targetStage] : 'first')
      const cancelled = draft.result?.value === 'cancelled'
      const scheduledDatetime = draft.scheduled_at.normalized_datetime || null
      const rec = ensureInterviewRecord(application.id, round, {
        scheduled_at: scheduledDatetime,
        interview_status: cancelled ? 'cancelled' : 'scheduled',
        interviewer_names: draft.evaluation?.interviewer_name || null,
      })
      interviewId = rec.id
      const evtId = uid('EVT')
      run(
        `INSERT INTO recruitment_events(id,candidate_id,application_id,job_id,event_type,round,result,occurred_at,normalized_date,normalized_time,normalized_datetime,time_precision,time_resolution,raw_time_text,evidence,source_message_id,field_confidence,review_status,created_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [evtId, candidate.id, application.id, job.id, cancelled ? 'interview_cancelled' : 'interview_scheduled',
          round, null, message.sent_at,
          draft.scheduled_at.normalized_date, draft.scheduled_at.normalized_time, scheduledDatetime,
          draft.scheduled_at.precision, draft.scheduled_at.resolution, draft.scheduled_at.raw_text,
          draft.evidence_quote, message.id, draft.scheduled_at.confidence, auto ? 'confirmed' : 'confirmed', now()],
      )
      destinations.push('面试安排')
      fields.push({
        name: cancelled ? '面试安排' : `${LABELS.interview_round[round] || '面试'}安排`,
        old: '未安排', new: scheduledDatetime ? scheduledDatetime.slice(0, 16).replace('T', ' ') : (draft.scheduled_at.raw_text || '待确认'),
      })
    }

    // 5 面试结果
    if (draft.result && draft.result.value && draft.result.value !== 'cancelled') {
      const round = draft.round?.value || (targetStage ? { interview_1: 'first', interview_2: 'second', interview_3: 'third', hr_interview: 'hr' }[targetStage] : 'unknown')
      const rec = ensureInterviewRecord(application.id, round, {
        result: draft.result.value,
        interview_status: 'completed',
        completed_at: occurredISO,
      })
      interviewId = rec.id
      const evtId = uid('EVT')
      run(
        `INSERT INTO recruitment_events(id,candidate_id,application_id,job_id,event_type,round,result,occurred_at,normalized_date,normalized_time,normalized_datetime,time_precision,time_resolution,raw_time_text,evidence,source_message_id,field_confidence,review_status,created_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [evtId, candidate.id, application.id, job.id, 'interview_result_recorded', round, draft.result.value,
          occurredISO, draft.occurred_at?.normalized_date || null, draft.occurred_at?.normalized_time || null,
          draft.occurred_at?.normalized_datetime || null, draft.occurred_at?.precision || 'date_only',
          draft.occurred_at?.resolution || 'resolved', draft.occurred_at?.raw_text || null,
          draft.evidence_quote, message.id, draft.result.confidence || 0.9, 'confirmed', now()],
      )
      destinations.push('招聘事件')
      fields.push({ name: `${LABELS.interview_round[round] || '面试'}结果`, old: rec.result && rec.result !== draft.result.value ? LABELS.interview_result[rec.result] : '未记录', new: LABELS.interview_result[draft.result.value] })
    }

    // 6 阶段变更
    if (forward) {
      const evtId = uid('EVT')
      run(
        `INSERT INTO recruitment_events(id,candidate_id,application_id,job_id,event_type,round,result,occurred_at,normalized_date,normalized_time,normalized_datetime,time_precision,time_resolution,raw_time_text,evidence,source_message_id,field_confidence,review_status,reason,created_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [evtId, candidate.id, application.id, job.id, 'stage_changed', draft.round?.value || null, null,
          occurredISO, draft.occurred_at?.normalized_date || null, draft.occurred_at?.normalized_time || null,
          draft.occurred_at?.normalized_datetime || null, draft.occurred_at?.precision || 'date_only',
          draft.occurred_at?.resolution || 'resolved', draft.occurred_at?.raw_text || null,
          draft.evidence_quote, message.id, draft.stage.confidence || 0.9, 'confirmed',
          stageResult.skip ? (options.reason || draft.stage.reason || '原文明确跳级') : null, now()],
      )
      run('UPDATE candidate_applications SET current_stage = ?, updated_at = ? WHERE id = ?', [targetStage, now(), application.id])
      destinations.push('申请台账')
      fields.push({ name: '当前阶段', old: LABELS.stage[oldStage] || oldStage, new: LABELS.stage[targetStage] || targetStage })
    }
    if (draft.result?.value === 'failed') {
      run("UPDATE candidate_applications SET application_status = 'rejected', updated_at = ? WHERE id = ?", [now(), application.id])
      fields.push({ name: '申请状态', old: LABELS.application_status[application.application_status], new: '已拒绝' })
    } else if (targetStage === 'hired') {
      run("UPDATE candidate_applications SET application_status = 'hired', updated_at = ? WHERE id = ?", [now(), application.id])
      fields.push({ name: '申请状态', old: LABELS.application_status[application.application_status], new: '已入职' })
    } else if (draft.result?.value === 'passed' && application.application_status === 'rejected') {
      run("UPDATE candidate_applications SET application_status = 'active', updated_at = ? WHERE id = ?", [now(), application.id])
    }

    // 7 面试评价
    if (draft.evaluation) {
      const ev = draft.evaluation
      const round = (ev.round && ev.round !== 'unknown') ? ev.round : (draft.round?.value || 'unknown')
      let rec = interviewId
        ? get('SELECT * FROM interview_records WHERE id = ?', [interviewId])
        : get('SELECT * FROM interview_records WHERE application_id = ? AND round = ?', [application.id, round])
      if (!rec) rec = ensureInterviewRecord(application.id, round, { interviewer_names: ev.interviewer_name || null })
      const dedupe = get(
        `SELECT e.* FROM interview_evaluations e JOIN interview_records i ON i.id = e.interview_id
         WHERE e.application_id = ? AND i.round = ? AND e.interviewer_name = ? AND e.source_message_id = ?`,
        [application.id, round, ev.interviewer_name || '', message.id],
      )
      if (!dedupe) {
        const evalId = uid('EVA')
        run(
          `INSERT INTO interview_evaluations(id,interview_id,application_id,interviewer_id,interviewer_name,overall_comment,strengths,improvement_areas,evidence_examples,recommendation,dimension_scores,source_type,source_message_id,review_status,version_no,evaluated_at,submitted_at,created_at,updated_at)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [evalId, rec.id, application.id, null, ev.interviewer_name || null, ev.overall_comment || null,
            json(ev.strengths || []), json(ev.improvement_areas || []), ev.evidence_examples || null,
            ev.recommendation || 'unknown', json(ev.dimension_notes || []), message.source_type, message.id,
            'confirmed', 1, ev.evaluated_at || occurredISO, now(), now(), now()],
        )
        evaluationsWritten += 1
        destinations.push('面试评价')
        fields.push({ name: '面试评价', old: '无', new: `${ev.interviewer_name || '未署名'} · ${LABELS.recommendation[ev.recommendation] || '建议未知'}` })
      }
    }

    run('UPDATE candidate_applications SET last_event_at = ?, updated_at = ? WHERE id = ?', [message.sent_at, now(), application.id])

    // 8 任务闭环
    const { closed, open } = resolveTaskState(message.id, draft, application.id)

    const summary = {
      object: { candidate_id: candidate.id, candidate_name: candidate.name, job_id: job.id, job_title: job.job_title, application_id: application.id },
      fields,
      evaluations: evaluationsWritten,
      destinations: [...new Set(destinations)],
      closed_tasks: closed.map((t) => ({ id: t.id, task_type: t.task_type, field_name: t.field_name })),
      open_tasks: open.map((t) => ({ id: t.id, task_type: t.task_type, field_name: t.field_name })),
      written_at: now(),
      written_by: actor,
      auto,
    }
    run(
      "UPDATE ingested_messages SET ingest_status = 'done', written_at = ?, parse_result = ?, write_summary = ? WHERE id = ?",
      [now(), json(draft), json(summary), message.id],
    )
    audit(actor, auto ? 'auto_write_message' : 'confirm_write_message', 'message', message.id, null,
      message.ingest_status, 'done', `写入申请 ${application.id}`)
    return summary
  })
}

export async function runParse(messageId, options = {}) {
  const message = get('SELECT * FROM ingested_messages WHERE id = ?', [messageId])
  if (!message) throw new Error('消息不存在')
  run("UPDATE ingested_messages SET ingest_status = 'parsing', parse_error = NULL, parsed_at = ? WHERE id = ?", [now(), messageId])
  try {
    let draft
    let engine = 'local-rule-engine'
    if (llmAvailable()) {
      draft = await llmExtract(message)
      engine = 'llm'
    } else {
      draft = extractDraft(message)
    }
    clearMessageTasks(messageId)
    createTasks(message, draft)
    run('UPDATE ingested_messages SET parse_result = ?, parse_engine = ?, parsed_at = ? WHERE id = ?', [json(draft), engine, now(), messageId])
    if (draft.needs_review || options.reviewOnly) {
      run("UPDATE ingested_messages SET ingest_status = 'review' WHERE id = ?", [messageId])
      return { status: 'review', draft }
    }
    const summary = writeMessage(messageId, { draft, auto: true, actor: '系统自动写入' })
    return { status: 'done', draft, summary }
  } catch (err) {
    run("UPDATE ingested_messages SET ingest_status = 'failed', parse_error = ? WHERE id = ?", [String(err.message || err), messageId])
    return { status: 'failed', error: String(err.message || err) }
  }
}

export function ingestMessage(payload, options = {}) {
  const id = payload.id || uid('MSG')
  const dedup = payload.dedup_key || `hash:${Buffer.from(`${payload.content}`).toString('base64').slice(0, 32)}`
  const existing = get('SELECT * FROM ingested_messages WHERE dedup_key = ?', [dedup])
  if (existing) return { message: existing, duplicate: true }
  run(
    `INSERT INTO ingested_messages(id,source_type,chat_id,chat_name,sender,sent_at,content,msg_type,attachment,dedup_key,ingest_status,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
    [id, payload.source_type || 'manual', payload.chat_id || null, payload.chat_name || null, payload.sender || '周敏',
      payload.sent_at || now(), payload.content, payload.msg_type || 'text', json(payload.attachment || null),
      dedup, 'parsing', now()],
  )
  return { message: get('SELECT * FROM ingested_messages WHERE id = ?', [id]), duplicate: false }
}

export function ignoreMessage(messageId, reason, actor = '周敏') {
  const msg = get('SELECT * FROM ingested_messages WHERE id = ?', [messageId])
  if (!msg) throw new Error('消息不存在')
  tx(() => {
    run("UPDATE ingested_messages SET ingest_status = 'ignored', ignored_at = ? WHERE id = ?", [now(), messageId])
    run(
      "UPDATE review_tasks SET status = 'resolved', resolution_way = 'ignored', resolution_reason = ?, resolved_at = ?, resolved_by = ? WHERE source_message_id = ? AND status = 'pending' AND task_type != 'conflict'",
      [reason || '责任人忽略', now(), actor, messageId],
    )
    audit(actor, 'ignore_message', 'message', messageId, null, msg.ingest_status, 'ignored', reason)
  })
  return { ok: true }
}

export function restoreMessage(messageId) {
  run("UPDATE ingested_messages SET ingest_status = 'parsing', ignored_at = NULL WHERE id = ?", [messageId])
  return runParse(messageId)
}

export function retryMessage(messageId) {
  const msg = get('SELECT * FROM ingested_messages WHERE id = ?', [messageId])
  if (!msg) throw new Error('消息不存在')
  if (msg.ingest_status !== 'failed') throw new Error('只有失败态可以重试')
  return runParse(messageId)
}

export function manualEntry(messageId) {
  const msg = get('SELECT * FROM ingested_messages WHERE id = ?', [messageId])
  if (!msg) throw new Error('消息不存在')
  if (msg.ingest_status !== 'failed') throw new Error('只有失败态可以转手动')
  run("UPDATE ingested_messages SET ingest_status = 'review', parse_result = ? WHERE id = ?", [json(null), messageId])
  return { ok: true }
}

export function messageTasks(messageId) {
  return all('SELECT * FROM review_tasks WHERE source_message_id = ? ORDER BY created_at', [messageId])
}
