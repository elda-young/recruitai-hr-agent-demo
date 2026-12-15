// 招聘消息解析（演示引擎）。接口与落库结构按 PRD 4.2 / 附录 A。
// 生产可切换 LLM_PROVIDER=openai，本文件作为无密钥时的确定性兜底与回归基线。
import { all, get, jsonParse } from '../db.js'
import { LABELS } from '../config/constants.js'
import { parseTime } from './timeparse.js'

const ROUND_PATTERNS = [
  [/(HR\s*面|人事面|hr\s*面)/i, 'hr'],
  [/(三面|第三轮|3\s*面)/, 'third'],
  [/(二面|复面|复试|第二轮|2\s*面)/, 'second'],
  [/(一面|初面|首面|第一轮|1\s*面)/, 'first'],
  [/(技术面)/, 'technical'],
  [/(业务面)/, 'business'],
]

const STAGE_PATTERNS = [
  [/(已入职|正式入职|入职了|到岗)/, 'hired'],
  [/(待入职|背调|入职准备)/, 'onboarding'],
  [/(发\s*offer|发放\s*offer|offer\s*已发|录用通知|谈薪)/i, 'offer'],
  [/(HR\s*面|人事面)/i, 'hr_interview'],
  [/(三面|第三轮)/, 'interview_3'],
  [/(二面|复面|复试|第二轮)/, 'interview_2'],
  [/(一面|初面|首面|第一轮)/, 'interview_1'],
  [/(笔试|测评)/, 'written_test'],
  [/(电话沟通|电话初筛|电话面)/, 'phone_screen'],
  [/(简历筛选|筛简历|简历通过|简历看过了|简历先放着|看简历)/, 'resume_screen'],
]

const RESULT_PATTERNS = [
  [/(未通过|没通过|不通过|没过|挂了|不合适|淘汰|拒了)/, 'failed'],
  [/(通过|通过了|过了|OK|ok|可以进入|建议进入|进入下一轮)/, 'passed'],
  [/(待定|再看看|再观察|等通知|待确认|暂缓)/, 'pending'],
  [/(取消|不面了|先不面)/, 'cancelled'],
]

const EVAL_HINTS = /(不错|可以|一般|较好|较强|清晰|欠缺|不足|偏弱|较弱|很强|沟通|逻辑|技术|产品思维|需求分析|工程化|商业化|稳定性|基础|表现|建议|推荐|观察|潜力|经验)/g

const STAGE_TO_ROUND = {
  interview_1: 'first', interview_2: 'second', interview_3: 'third', hr_interview: 'hr',
}

function collect(text, patterns) {
  for (const [re, value] of patterns) {
    const m = text.match(re)
    if (m) return { value, matched: m[0] }
  }
  return null
}

function jobsWithAliases() {
  const jobs = all('SELECT * FROM jobs')
  const rows = []
  for (const job of jobs) {
    const aliases = new Set([job.job_title])
    const short = job.job_title.replace(/(高级|资深|初级|中级)/g, '').replace(/(工程师|专员|经理|设计师|分析师)$/g, '')
    if (short.length >= 2) aliases.add(short)
    const core = job.job_title.replace(/(高级|资深|初级|中级|工程师|专员|经理|分析师|设计师)/g, '')
    if (core.length >= 2) aliases.add(core)
    rows.push({ job, aliases: [...aliases].sort((a, b) => b.length - a.length) })
  }
  return rows
}

function detectJob(text, chatName) {
  const rows = jobsWithAliases()
  let best = null
  for (const row of rows) {
    for (const alias of row.aliases) {
      if (text.includes(alias) && (!best || alias.length > best.alias.length)) {
        best = { job: row.job, alias }
      }
    }
  }
  if (best) {
    return { id: best.job.id, title: best.job.job_title, confidence: 0.94, source: 'explicit', evidence: `原文提及「${best.alias}」` }
  }
  const map = get('SELECT * FROM chat_mappings WHERE chat_name = ? AND enabled = 1', [chatName])
  if (map) {
    const job = get('SELECT * FROM jobs WHERE id = ?', [map.job_id])
    if (job) {
      return { id: job.id, title: job.job_title, confidence: 0.88, source: 'chat_mapping', evidence: `群「${chatName}」绑定岗位「${job.job_title}」` }
    }
  }
  return { id: null, title: null, confidence: 0, source: 'none', evidence: '原文未提及岗位，群也未绑定岗位' }
}

function detectCandidates(text) {
  const candidates = all('SELECT id, name FROM candidates')
  const hits = []
  for (const c of candidates) {
    if (text.includes(c.name)) hits.push({ ...c, index: text.indexOf(c.name) })
  }
  hits.sort((a, b) => a.index - b.index || b.name.length - a.name.length)
  const unique = []
  for (const hit of hits) {
    if (!unique.some((u) => u.id === hit.id)) unique.push(hit)
    if (unique.length >= 2) break
  }
  if (unique.length) {
    return unique.map((c, i) => ({
      id: c.id,
      name: c.name,
      confidence: i === 0 ? 0.98 : 0.9,
      evidence: `原文点名「${c.name}」`,
      index: c.index,
    }))
  }
  const m = text.match(/新增(?:候选人)?\s*([\u4e00-\u9fa5]{2,4})/)
  if (m) {
    return [{ id: null, name: m[1], confidence: 0.72, evidence: `推断新增候选人「${m[1]}」`, index: m.index }]
  }
  const m2 = text.match(/([\u4e00-\u9fa5]{2,4})(?:今天|昨天|明天|刚|的)?(?:一面|二面|三面|初面|复面|HR\s*面|面试)/)
  if (m2) {
    return [{ id: null, name: m2[1], confidence: 0.58, evidence: `按句式推断人名「${m2[1]}」`, index: m2.index }]
  }
  return []
}

function detectEvaluation(text, sender, round) {
  const hits = text.match(EVAL_HINTS) || []
  const hasEvalVerb = /(评价|建议|表现|觉得|印象|反馈|整体|能力|水平)/.test(text)
  const isEvaluation = hits.length >= 2 || (hits.length >= 1 && hasEvalVerb) || /建议(进入|考虑|推进)/.test(text)
  if (!isEvaluation) return null
  // 排除只有结果词的句子
  if (/(通过|过了|未通过|挂了|安排|取消)/.test(text) && hits.length < 2 && !hasEvalVerb) return null

  const interviewer = (text.match(/面试官\s*([\u4e00-\u9fa5]{2,4})/) || [])[1] || ''
  const strengths = []
  const gaps = []
  if (/(技术|工程化|基础|代码).{0,6}(可以|不错|强|扎实|好)/.test(text) || /(技术可以|工程化不错)/.test(text)) strengths.push('技术基础 / 工程化能力')
  if (/(产品思维|产品逻辑|需求分析).{0,6}(好|不错|清晰|强|可以)/.test(text)) strengths.push('产品思维 / 需求分析')
  if (/(沟通|表达).{0,6}(好|不错|清晰|流畅|可以)/.test(text)) strengths.push('沟通表达')
  if (/(商业化).{0,4}(欠缺|不足|弱|差点)/.test(text)) gaps.push('商业化经验偏弱')
  if (/(沟通).{0,4}(再观察|一般|偏弱|待观察|练练)/.test(text)) gaps.push('沟通表达需再观察')
  if (/(经验).{0,4}(不足|欠缺)/.test(text)) gaps.push('相关经验不足')
  if (!strengths.length && /(不错|可以|较好)/.test(text)) strengths.push('整体评价正向')

  let recommendation = 'unknown'
  if (/(强烈推荐|非常推荐|一定要)/.test(text)) recommendation = 'strong_recommend'
  else if (/(建议进入|建议推进|可以进入|推荐|不错|可以|通过)/.test(text)) recommendation = 'recommend'
  else if (/(待定|再观察|再看看|hold)/i.test(text)) recommendation = 'hold'
  else if (/(不建议|不合适|不推荐)/.test(text)) recommendation = 'not_recommend'

  const missingEval = /(评价稍后补|稍后补|回头补|补充评价)/.test(text)
  const overallMatch = text.match(/(?:综合|整体)(?:评价|评分|得分)?\s*([0-5](?:\.\d)?)\s*\/\s*5/)
  const numericDims = [...text.matchAll(/([\u4e00-\u9fa5A-Za-z]{2,8})\s*([0-5](?:\.\d)?)\s*\/\s*5/g)]
    .filter((m) => !/^(综合|整体)/.test(m[1]))
    .map((m) => ({ dimension: m[1], note: '面评原文评分', score: Number(m[2]) }))
  const dimensionNotes = numericDims.length
    ? numericDims
    : [
      ...strengths.map((s) => ({ dimension: s, note: '原文正向表述', score: 4 })),
      ...gaps.map((s) => ({ dimension: s, note: '原文负向表述', score: 2 })),
    ]
  const overallRating = overallMatch
    ? Number(overallMatch[1])
    : numericDims.length
      ? Math.round((numericDims.reduce((sum, d) => sum + d.score, 0) / numericDims.length) * 10) / 10
      : null
  return {
    interviewer_name: interviewer || sender || '',
    interviewer_source: interviewer ? 'explicit' : sender ? 'sender' : 'none',
    round: round || 'unknown',
    overall_comment: text.length > 120 ? text.slice(0, 120) + '…' : text,
    strengths,
    improvement_areas: gaps,
    evidence_examples: text.slice(0, 80),
    recommendation,
    overall_rating: overallRating,
    dimension_notes: dimensionNotes,
    confidence: missingEval ? 0.78 : 0.88,
    field_confidence: {
      round: round && round !== 'unknown' ? 0.93 : 0.4,
      interviewer_name: interviewer ? 0.95 : sender ? 0.86 : 0.3,
      overall_comment: 0.86,
      recommendation: recommendation === 'unknown' ? 0.5 : 0.82,
    },
    evidence: text.slice(0, 60),
  }
}

function detectTime(text, anchor) {
  const candidates = []
  const patterns = [
    /(?:^|[，,。；;\s])((?:今天|明天|后天|昨天|前天|本周|这周|下周|下下周)?(?:周|星期|礼拜)?[一二三四五六日天]?(?:上午|下午|晚上|中午|早上)?(?:\d{1,2}[:：]\d{2}|\d{1,2}\s*点(?:\s*半|\d{1,2}\s*分)?)?)/g,
  ]
  // 优先抓显式时间短语，避免吞掉整句
  const coarseWeek = text.match(/(下下周|下周|这周|本周)/)
  if (coarseWeek && !/(?:周|星期|礼拜)[一二三四五六日天]/.test(text)) {
    return parseTime(coarseWeek[0], anchor)
  }
  const phrase = text.match(/((?:20\d{2}年)?\d{1,2}月\d{1,2}[日号]|(?:今天|明天|后天|昨天|前天|本周|这周|下周|下下周)?(?:周|星期|礼拜)[一二三四五六日天]?(?:上午|下午|晚上|中午|早上)?(?:\d{1,2}[:：]\d{2}|\d{1,2}\s*点(?:\s*半|\d{1,2}\s*分)?)?|(?:今天|明天|后天|昨天|前天)(?:上午|下午|晚上|中午|早上)?(?:\d{1,2}[:：]\d{2}|\d{1,2}\s*点)?|(?:上午|下午|晚上|中午)\s*\d{1,2}\s*点|近期|月底|待定)/)
  if (phrase) candidates.push(phrase[0])
  if (!candidates.length && /(周二或周三|周三或周四|周[一二三四五六日天]或周[一二三四五六日天])/.test(text)) {
    candidates.push(text.match(/周[一二三四五六日天]或周[一二三四五六日天]/)[0])
  }
  void patterns
  const raw = candidates[0] || ''
  if (!raw) return null
  return parseTime(raw, anchor)
}

export function extractDraft(message) {
  const text = message.content || ''
  const anchor = message.sent_at
  const detected = detectCandidates(text)
  let job = detectJob(text, message.chat_name)
  if (!job.id && detected[0]?.id) {
    const apps = all(
      `SELECT a.*, j.job_title FROM candidate_applications a JOIN jobs j ON j.id = a.job_id
       WHERE a.candidate_id = ? ORDER BY a.updated_at DESC`,
      [detected[0].id],
    )
    if (apps.length === 1) {
      job = { id: apps[0].job_id, title: apps[0].job_title, confidence: 0.9, source: 'single_application', evidence: `候选人仅有一个在办申请：${apps[0].job_title}` }
    } else if (apps.length > 1) {
      const rank = { resume_screen: 1, phone_screen: 2, written_test: 3, interview_1: 4, interview_2: 5, interview_3: 6, hr_interview: 7, offer: 8, onboarding: 9, hired: 10 }
      const best = [...apps].sort((a, b) => (rank[b.current_stage] || 0) - (rank[a.current_stage] || 0))[0]
      job = { id: best.job_id, title: best.job_title, confidence: 0.72, source: 'inferred_application', evidence: `候选人有多条申请，按最靠后阶段推断为「${best.job_title}」` }
    }
  }
  const roundHit = collect(text, ROUND_PATTERNS)
  const stageHit = collect(text, STAGE_PATTERNS)
  const resultHit = collect(text, RESULT_PATTERNS)

  const cancelled = /(取消|不面了|先不面)/.test(text)
  const timeRef = detectTime(text, anchor)
  const evaluation = roundHit || /(评价|建议进入|技术可以|沟通)/.test(text)
    ? detectEvaluation(text, message.sender, roundHit?.value)
    : null

  let result = resultHit?.value === 'cancelled' ? null : resultHit?.value || (cancelled ? 'cancelled' : null)
  const round = roundHit?.value || 'unknown'
  const stage = stageHit?.value || (round !== 'unknown' ? STAGE_TO_ROUND[round] || null : null)

  // 同一句里既有“通过”又有“不通过”：视为面试官结论冲突，不自动落库
  const negativeHits = text.match(/未通过|没通过|不通过|没过|挂了|不合适|淘汰|拒了/g) || []
  const positiveText = text.replace(/未通过|没通过|不通过|没过|挂了|不合适|淘汰|拒了/g, '')
  const resultConflict = negativeHits.length > 0 && /(通过|过了|可以进入|建议进入|进入下一轮)/.test(positiveText)
  if (resultConflict) result = null

  const issues = []
  const warnings = []
  const reviewReasons = []
  const fieldConfidence = {}

  if (resultConflict) {
    issues.push({
      issue_type: 'value_conflict',
      field: 'interview_result',
      values: ['通过', '不通过'],
      evidence: '同一消息内出现两位面试官的互斥结论',
      suggestion: '保留双方意见，由 HR 裁决后再写入台账',
    })
    reviewReasons.push('面试结论冲突，需人工裁决')
  }

  if (!detected.length) {
    reviewReasons.push('候选人未识别，需人工指定')
  } else {
    fieldConfidence.candidate_name = detected[0].confidence
    if (detected.length > 1) reviewReasons.push(`本条消息出现 ${detected.length} 位候选人，需确认归属`)
  }
  fieldConfidence.job_title = job.confidence || null
  if (job.source === 'inferred_application') reviewReasons.push('岗位由候选人在办申请推断，需人工确认')
  fieldConfidence.current_stage = stage ? (stageHit ? 0.9 : 0.72) : null
  fieldConfidence.interview_round = round !== 'unknown' ? (roundHit ? 0.92 : 0.6) : null
  fieldConfidence.interview_result = result ? (resultHit ? 0.9 : 0.65) : null

  // 安排事件：缺具体时间 -> missing_info；只到日期/时段 -> field_review + missing_info
  const isSchedule = /(安排在|约在|约到|约复面|约初面|约面|再约|约时间|改到|改期到|定在|面试时间定)/.test(text)
  let scheduleTime = null
  if (isSchedule) {
    scheduleTime = timeRef || parseTime('', anchor)
    fieldConfidence.interview_scheduled_at = scheduleTime.confidence
    if (scheduleTime.resolution !== 'resolved') {
      issues.push({
        issue_type: 'missing_value',
        field: 'interview_scheduled_at',
        evidence: scheduleTime.raw_text || '原文未给出面试时间',
        suggestion: scheduleTime.raw_text
          ? `补齐具体时刻：原文只到「${scheduleTime.raw_text}」`
          : '补齐面试的具体日期与时刻',
      })
    }
  }
  const occurredTime = result
    ? (timeRef || {
      raw_text: '',
      normalized_date: String(message.sent_at).slice(0, 10),
      normalized_time: null,
      normalized_datetime: message.sent_at,
      precision: 'date_time',
      resolution: 'resolved',
      confidence: 0.9,
      timezone: 'Asia/Shanghai',
      assumption: '原文未提时间，按消息发送时间归档',
    })
    : null
  if (occurredTime) fieldConfidence.event_occurred_at = occurredTime.confidence

  // 评价缺失项
  if (evaluation) {
    fieldConfidence.evaluation = evaluation.confidence
    if (!evaluation.round || evaluation.round === 'unknown') {
      issues.push({
        issue_type: 'missing_value', field: 'round',
        evidence: evaluation.evidence, suggestion: '补齐这条评价对应的面试轮次',
      })
      reviewReasons.push('评价缺面试轮次')
    } else if (!['first', 'second', 'third', 'hr'].includes(evaluation.round)) {
      issues.push({
        issue_type: 'missing_value', field: 'round',
        evidence: evaluation.evidence, suggestion: `「${LABELS.interview_round[evaluation.round]}」未映射到具体轮次，需确认`,
      })
      reviewReasons.push('评价轮次未映射')
    }
    if (!evaluation.interviewer_name) {
      issues.push({
        issue_type: 'missing_value', field: 'interviewer_name',
        evidence: evaluation.evidence, suggestion: '补齐评价人',
      })
      reviewReasons.push('评价缺面试人')
    }
    if (evaluation.confidence < 0.85) {
      reviewReasons.push('评价字段置信度偏低，需人工确认')
    }
  }

  // 字段值有值但低置信 -> field_review
  for (const [field, conf] of Object.entries(fieldConfidence)) {
    if (conf != null && conf < 0.85) {
      const hasValue = {
        candidate_name: detected.length > 0,
        job_title: !!job.id,
        current_stage: !!stage,
        interview_round: round !== 'unknown',
        interview_result: !!result,
        interview_scheduled_at: !!scheduleTime?.raw_text && scheduleTime.resolution !== 'unresolved',
        event_occurred_at: !!occurredTime,
        evaluation: !!evaluation,
      }[field]
      if (hasValue) reviewReasons.push(`字段「${field}」置信度 ${conf.toFixed(2)} < 0.85`)
    }
  }

  // 冲突检测：同申请同轮次结果互斥 / 改期时间互斥
  if (detected.length) {
    const app = job.id
      ? get('SELECT * FROM candidate_applications WHERE candidate_id = ? AND job_id = ?', [detected[0].id, job.id])
      : null
    if (app && round !== 'unknown' && result && ['passed', 'failed', 'pending', 'on_hold'].includes(result)) {
      const prior = get(
        `SELECT * FROM interview_records WHERE application_id = ? AND round = ? AND result IS NOT NULL
         ORDER BY updated_at DESC LIMIT 1`,
        [app.id, round],
      )
      if (prior && prior.result && prior.result !== result) {
        issues.push({
          issue_type: 'value_conflict',
          field: 'interview_result',
          values: [LABELS.interview_result[prior.result] || prior.result, LABELS.interview_result[result] || result],
          evidence: `系统已有「${LABELS.interview_result[prior.result]}」，本条为「${LABELS.interview_result[result]}」`,
          suggestion: '保留双记录，由 HR 就地裁决',
        })
        reviewReasons.push('同轮次结果与系统记录冲突')
      }
    }
    if (app && round !== 'unknown' && scheduleTime?.normalized_datetime) {
      const prior = get(
        'SELECT * FROM interview_records WHERE application_id = ? AND round = ? LIMIT 1',
        [app.id, round],
      )
      if (prior?.scheduled_at && prior.scheduled_at !== scheduleTime.normalized_datetime) {
        issues.push({
          issue_type: 'value_conflict',
          field: 'interview_scheduled_at',
          values: [prior.scheduled_at, scheduleTime.normalized_datetime],
          evidence: '同轮次出现两个安排时间，可能是改期',
          suggestion: '保留旧安排，新时间由 HR 确认',
        })
        reviewReasons.push('同轮次安排时间冲突')
      }
    }
  }

  // 是否是纯进度 / 纯评价 / 两者兼有
  const hasEvent = !!(stage || result || isSchedule)
  const summaryBits = []
  const seenBits = new Set()
  const pushBit = (v) => { if (v && !seenBits.has(v)) { seenBits.add(v); summaryBits.push(v) } }
  if (detected.length) pushBit(detected[0].name)
  if (job.title) pushBit(`· ${job.title}`)
  if (stage) pushBit(LABELS.stage[stage])
  if (round !== 'unknown') pushBit(LABELS.interview_round[round])
  if (result) pushBit(LABELS.interview_result[result])
  if (evaluation) pushBit('面试评价')
  const summary = summaryBits.join(' ') || '未识别到招聘事件'

  const needsReview = reviewReasons.length > 0 || !detected.length || (!!job.id && !stage && !result && !evaluation && !isSchedule)

  return {
    summary,
    candidate: detected[0]
      ? { id: detected[0].id, name: detected[0].name, confidence: detected[0].confidence, evidence: detected[0].evidence, action: detected[0].id ? 'update' : 'create' }
      : null,
    other_candidates: detected.slice(1).map((c) => ({ id: c.id, name: c.name, confidence: c.confidence })),
    job,
    stage: stage ? { value: stage, label: LABELS.stage[stage], confidence: fieldConfidence.current_stage } : null,
    round: round !== 'unknown' ? { value: round, label: LABELS.interview_round[round], confidence: fieldConfidence.interview_round } : null,
    result: result ? { value: result, label: LABELS.interview_result[result], confidence: fieldConfidence.interview_result } : null,
    scheduled_at: isSchedule ? scheduleTime : null,
    occurred_at: occurredTime,
    evaluation,
    issues,
    evidence: text,
    evidence_quote: text.length > 70 ? text.slice(0, 70) + '…' : text,
    field_confidence: fieldConfidence,
    needs_review: !!needsReview,
    review_reasons: [...new Set(reviewReasons)],
    warnings,
    has_event: hasEvent,
    detected_at: new Date().toISOString(),
  }
}

export function hydrateMessage(row) {
  return {
    ...row,
    attachment: jsonParse(row.attachment, null),
    parse_result: jsonParse(row.parse_result, null),
    write_summary: jsonParse(row.write_summary, null),
  }
}
