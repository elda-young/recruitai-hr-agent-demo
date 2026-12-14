// 人岗匹配：模型（此处为规则判定器）只给状态与证据，分数由后端加权求和（PRD 4.5 / 5.7）
import { all, get, json, jsonParse, run, uid, effectiveScoring, effectiveThresholds } from '../db.js'
import { LABELS } from '../config/constants.js'

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, '')
const DEGREE_RANK = { 大专: 1, 专科: 1, 本科: 2, 学士: 2, 硕士: 3, 研究生: 3, 博士: 4, MBA: 3 }

function skillTokens(resume) {
  const skills = resume?.skills || {}
  const pool = [
    ...(skills.technical || []), ...(skills.tools || []), ...(skills.languages || []),
    ...(resume?.certificates || []),
  ]
  return pool.map(norm).filter(Boolean)
}

function skillMatch(required, resume) {
  const tokens = skillTokens(resume)
  const req = norm(required)
  if (!req) return 'not_found'
  if (tokens.some((t) => t.includes(req) || req.includes(t))) return 'matched'
  const synonym = {
    react: ['react', 'react.js', 'next.js', 'vue'],
    typescript: ['typescript', 'ts', 'javascript'],
    python: ['python', 'pandas', 'numpy'],
    sql: ['sql', 'mysql', 'postgres', 'clickhouse', 'hive'],
    '大模型': ['llm', '大模型', 'gpt', 'prompt', 'rag'],
    '数据分析': ['数据分析', 'bi', 'tableau', 'powerbi', 'sql'],
    '用户研究': ['用户研究', '访谈', '问卷', '可用性'],
    '项目管理': ['项目管理', 'pmp', 'scrum', '敏捷'],
    figma: ['figma', 'sketch', '设计系统'],
    java: ['java', 'spring', 'jvm'],
    go: ['go', 'golang'],
    kubernetes: ['kubernetes', 'k8s', 'docker'],
    '机器学习': ['机器学习', 'ml', 'xgboost', 'lightgbm'],
    '深度学习': ['深度学习', 'pytorch', 'tensorflow', 'transformer'],
  }
  for (const [key, list] of Object.entries(synonym)) {
    if ((req.includes(norm(key)) || norm(key).includes(req)) && tokens.some((t) => list.some((x) => t.includes(norm(x))))) {
      return 'partial'
    }
  }
  return 'not_found'
}

function yearsFromJob(text) {
  const m = String(text || '').match(/(\d+)\s*[-–~至]\s*(\d+)/)
  if (m) return { min: Number(m[1]), max: Number(m[2]) }
  const m2 = String(text || '').match(/(\d+)\s*年/)
  if (m2) return { min: Number(m2[1]), max: Number(m2[1]) + 3 }
  if (/不限|无要求/.test(String(text || ''))) return { min: 0, max: 99 }
  return null
}

function degreeRank(degree) {
  const d = String(degree || '')
  for (const [k, v] of Object.entries(DEGREE_RANK)) if (d.includes(k)) return v
  return null
}

export function evaluateDimensions(job, resume) {
  const resumeObj = typeof resume === 'string' ? jsonParse(resume, {}) : resume || {}
  const required = jsonParse(job.required_skills, [])
  const preferred = jsonParse(job.preferred_skills, [])
  const dims = []

  // 1 核心技能
  const skillEvidence = []
  const skillGaps = []
  const statuses = []
  const allReq = [...required, ...preferred.slice(0, 2)]
  for (const skill of allReq) {
    const st = skillMatch(skill, resumeObj)
    statuses.push(st)
    if (st === 'matched') skillEvidence.push(`简历技能包含「${skill}」`)
    else if (st === 'partial') skillEvidence.push(`简历出现与「${skill}」相近的技术栈`)
    else skillGaps.push(`简历未提及「${skill}」，待确认`)
  }
  if (!allReq.length) statuses.push('unknown')
  const skillScore = Math.round(statuses.reduce((a, s) => a + ({ matched: 100, partial: 72, not_found: 40, not_met: 0, unknown: 50 }[s]), 0) / statuses.length)
  dims.push({
    key: 'skills', dimension: '核心技能', score: skillScore,
    status: statuses.includes('not_met') ? 'not_met' : statuses.every((s) => s === 'matched') ? 'matched' : statuses.some((s) => s === 'partial' || s === 'matched') ? 'partial' : 'not_found',
    evidence: skillEvidence.slice(0, 4), gaps: skillGaps.slice(0, 3),
  })

  // 2 相关工作经验
  const req = yearsFromJob(job.experience_requirement)
  const years = Number(resumeObj.experience_years ?? 0)
  let expStatus = 'not_found'
  let expEvidence = []
  let expGaps = []
  if (req && years > 0) {
    if (years >= req.min) { expStatus = 'matched'; expEvidence = [`简历工作年限约 ${years} 年，满足 ${job.experience_requirement}`] }
    else if (years >= req.min - 1) { expStatus = 'partial'; expEvidence = [`简历工作年限约 ${years} 年，略低于 ${job.experience_requirement}`]; expGaps = ['年限略低于 JD 要求'] }
    else { expStatus = 'not_met'; expGaps = [`简历 ${years} 年经验，低于 JD 要求 ${job.experience_requirement}`] }
  } else if (years > 0) { expStatus = 'unknown'; expEvidence = [`简历工作年限约 ${years} 年`] }
  const expScore = { matched: 100, partial: 70, not_found: 40, not_met: 0, unknown: 50 }[expStatus]
  dims.push({ key: 'experience', dimension: '相关工作经验', score: expScore, status: expStatus, evidence: expEvidence, gaps: expGaps })

  // 3 项目经历
  const projects = resumeObj.projects || []
  const jobWords = [...required, ...preferred, ...String(job.job_title || '').split(/[/\s]/)].map(norm).filter((w) => w.length >= 2)
  const relevant = projects.filter((p) => {
    const text = norm(`${p.name} ${p.description} ${(p.highlights || []).join(' ')}`)
    return jobWords.some((w) => text.includes(w)) || /(招聘|人力|saas|b端|中台|ai|大模型|数据)/i.test(text)
  })
  let projStatus = 'not_found'
  let projEvidence = []
  let projGaps = []
  if (projects.length) {
    if (relevant.length >= 2) { projStatus = 'matched'; projEvidence = relevant.slice(0, 2).map((p) => `项目「${p.name}」与岗位业务相近`) }
    else if (relevant.length === 1) { projStatus = 'partial'; projEvidence = [`项目「${relevant[0].name}」与岗位部分相关`]; projGaps = ['缺少第二个可对标的项目'] }
    else { projStatus = 'partial'; projEvidence = [`简历有 ${projects.length} 段项目，但业务相似度有限`]; projGaps = ['项目与岗位业务相关性不足'] }
  } else { projGaps = ['简历未提供项目经历'] }
  const projScore = { matched: 100, partial: 70, not_found: 40, not_met: 0, unknown: 50 }[projStatus]
  dims.push({ key: 'projects', dimension: '项目经历', score: projScore, status: projStatus, evidence: projEvidence, gaps: projGaps })

  // 4 行业经验
  const industryText = norm(`${resumeObj.industry || ''} ${(resumeObj.experiences || []).map((e) => e.company).join(' ')}`)
  const industryHit = ['互联网', 'saas', '企业服务', '招聘', '人力', '金融', '电商', 'ai'].filter((k) => industryText.includes(norm(k)))
  const indStatus = industryHit.length >= 2 ? 'matched' : industryHit.length === 1 ? 'partial' : 'not_found'
  dims.push({
    key: 'industry', dimension: '行业经验', score: { matched: 100, partial: 70, not_found: 40 }[indStatus], status: indStatus,
    evidence: industryHit.length ? [`简历行业背景含「${industryHit.join('、')}」`] : [],
    gaps: industryHit.length ? [] : ['未见明确的相关行业经历'],
  })

  // 5 学历与资质
  const eduList = resumeObj.education || []
  const topDegree = eduList.map((e) => degreeRank(e.degree)).filter(Boolean).sort((a, b) => b - a)[0]
  const needDegree = degreeRank(job.education_requirement) || 0
  let eduStatus = 'not_found'
  let eduEvidence = []
  let eduGaps = []
  if (topDegree) {
    if (topDegree >= needDegree) { eduStatus = 'matched'; eduEvidence = [`最高学历 ${eduList[0]?.degree || ''}，满足 ${job.education_requirement || '岗位要求'}`] }
    else { eduStatus = 'not_met'; eduGaps = [`学历 ${eduList[0]?.degree || ''} 低于要求`] }
  } else { eduGaps = ['简历未明确学历'] }
  dims.push({
    key: 'education', dimension: '学历与资质', score: { matched: 100, partial: 70, not_found: 40, not_met: 0 }[eduStatus], status: eduStatus,
    evidence: eduEvidence, gaps: eduGaps,
  })

  return dims
}

export function computeMatch(applicationId, options = {}) {
  const app = get('SELECT * FROM candidate_applications WHERE id = ?', [applicationId])
  if (!app) throw new Error('申请不存在')
  const job = get('SELECT * FROM jobs WHERE id = ?', [app.job_id])
  const candidate = get('SELECT * FROM candidates WHERE id = ?', [app.candidate_id])
  let resumeId = options.resume_id || app.resume_id
  if (!resumeId) {
    const latest = get('SELECT * FROM resumes WHERE candidate_id = ? ORDER BY version_no DESC LIMIT 1', [app.candidate_id])
    resumeId = latest?.id
  }
  const resume = resumeId ? get('SELECT * FROM resumes WHERE id = ?', [resumeId]) : null
  if (!resume) throw new Error('该申请没有可用简历，无法生成匹配')
  const resumeObj = jsonParse(resume.parsed_content, {})
  const { scoring, version } = effectiveScoring()
  const { thresholds } = effectiveThresholds()

  const dims = evaluateDimensions(job, resumeObj)
  const weighted = dims.map((d, i) => {
    const weight = scoring.dimensions[i]?.weight ?? 0.2
    return { ...d, weight, weighted: d.score * weight }
  })
  const matchScore = Math.round(weighted.reduce((a, d) => a + d.weighted, 0))
  const notFoundCount = dims.filter((d) => d.status === 'not_found').length
  const reviewRequired = matchScore >= (thresholds.high_match_line || 80) && notFoundCount >= (scoring.high_score_unverified_min || 3)
  const strengths = dims.filter((d) => d.score >= 80).map((d) => `${d.dimension}：${d.evidence[0] || '满足要求'}`)
  const gaps = dims.filter((d) => d.score < 80).flatMap((d) => d.gaps.length ? d.gaps : [`${d.dimension}证据不足`])

  const report = {
    application_id: app.id,
    job_id: job.id,
    candidate_id: candidate.id,
    resume_id: resume.id,
    jd_version: job.current_jd_version,
    match_score: matchScore,
    dimensions: weighted,
    strengths: strengths.slice(0, 4),
    gaps: gaps.slice(0, 4),
    not_found_count: notFoundCount,
    review_required: reviewRequired,
    review_reasons: reviewRequired ? [`高分待核：${notFoundCount} 个维度简历未提及`] : [],
    rule_config_version: version,
    generated_by: 'rule_engine',
    generated_at: new Date().toISOString(),
  }

  const id = uid('MAT')
  run(
    `INSERT INTO match_assessments(id,application_id,candidate_id,job_id,resume_id,jd_version,match_score,dimension_scores,strengths,gaps,rule_config_version,review_required,generated_by,generated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [id, app.id, candidate.id, job.id, resume.id, job.current_jd_version, matchScore, json(weighted),
      json(report.strengths), json(report.gaps), version, reviewRequired ? 1 : 0, 'rule_engine', report.generated_at],
  )
  run(
    'UPDATE candidate_applications SET match_score = ?, resume_id = ?, last_match_at = ? WHERE id = ?',
    [matchScore, resume.id, report.generated_at, app.id],
  )
  return { id, ...report }
}

export function latestReport(applicationId) {
  const row = get(
    'SELECT * FROM match_assessments WHERE application_id = ? ORDER BY generated_at DESC LIMIT 1',
    [applicationId],
  )
  if (!row) return null
  return {
    ...row,
    dimensions: jsonParse(row.dimension_scores, []),
    strengths: jsonParse(row.strengths, []),
    gaps: jsonParse(row.gaps, []),
    review_required: !!row.review_required,
  }
}

export function matchHistory(applicationId) {
  return all('SELECT * FROM match_assessments WHERE application_id = ? ORDER BY generated_at DESC', [applicationId]).map((row) => ({
    ...row, dimensions: jsonParse(row.dimension_scores, []), strengths: jsonParse(row.strengths, []), gaps: jsonParse(row.gaps, []),
  }))
}

export const MATCH_LABEL = LABELS
