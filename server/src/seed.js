// 演示数据种子：可复现（固定随机种子），覆盖 PRD 4.12.3 的演示口径。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { all, get, run, tx, uid, json, setSetting, audit, db } from './db.js'
import { LABELS } from './config/constants.js'
import { computeMatch } from './engine/matching.js'
import { ingestMessage, runParse } from './engine/pipeline.js'
import { shortHash } from './config/index.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const rand = mulberry32(20261215)
const pick = (arr) => arr[Math.floor(rand() * arr.length)]
const int = (min, max) => min + Math.floor(rand() * (max - min + 1))

const NOW = new Date()
const iso = (d) => new Date(d).toISOString()
const daysAgo = (n, hour = 10, minute = 0) => {
  const d = new Date(NOW)
  d.setDate(d.getDate() - n)
  d.setHours(hour, minute, 0, 0)
  return d
}
const daysAhead = (n, hour = 15, minute = 0) => {
  const d = new Date(NOW)
  d.setDate(d.getDate() + n)
  d.setHours(hour, minute, 0, 0)
  return d
}
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const isoLocal = (d) => `${ymd(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:00+08:00`
const plusHours = (isoStr, h) => iso(new Date(new Date(isoStr).getTime() + h * 3600_000))

const SURNAMES = '王李张刘陈杨黄赵吴周徐孙马朱胡郭何高林罗郑梁谢宋唐许韩冯邓曹彭曾肖田董袁潘蒋蔡余杜叶程苏魏吕丁沈任姚卢傅钟姜崔谭廖范汪陆金石戴贾韦夏邱方侯邹熊孟秦白江阎薛尹段雷黎史陶毛郝顾龚邵万钱严覃武戚莫孔向汤'.split('')
const GIVEN = ['子墨', '雨桐', '思远', '佳怡', '一鸣', '若曦', '明轩', '静宜', '嘉禾', '天佑', '文博', '晓彤', '凯文', '雅雯', '志远', '梦洁', '宇轩', '诗涵', '皓然', '清扬', '欣怡', '泽宇', '欣然', '书豪', '安琪', '博文', '晨曦', '大可', '思齐', '语嫣', '亦凡', '沐阳', '婉清', '逸飞', '雨薇', '子涵', '致远', '千寻', '北辰', '知远', '若初', '星野', '云舒', '望舒', '初见', '景行', '晚晴', '立诚', '修远', '思源']

function uniqueNames(n) {
  const set = new Set()
  while (set.size < n) set.add(pick(SURNAMES) + pick(GIVEN))
  return [...set]
}

const JOB_DEFS = [
  {
    id: 'J-FE', title: '高级前端工程师', dept: '研发部', recruiter: '周敏', hm: '陈默', hc: 2,
    skills: ['React', 'TypeScript', '工程化', '数据可视化'], preferred: ['Node.js', '微前端'],
    exp: '3-5 年', edu: '本科及以上', location: '成都', status: 'recruiting', jd: 'v3',
    industry: '企业服务 SaaS',
    responsibilities: ['负责招聘协同产品 Web 端架构与核心模块开发', '建设前端工程化体系与组件库，保障交付质量', '与产品、设计协作，持续优化招聘工作台体验'],
    dims: [['前端工程化', 35], ['业务理解', 25], ['性能与质量', 20], ['协作沟通', 20]],
  },
  {
    id: 'J-DA', title: '数据分析师', dept: '数据部', recruiter: '周敏', hm: '李耕', hc: 1,
    skills: ['SQL', 'Python', 'BI', '指标体系'], preferred: ['A/B 实验', '招聘分析'],
    exp: '2-4 年', edu: '本科及以上', location: '成都', status: 'recruiting', jd: 'v2',
    industry: '互联网',
    responsibilities: ['搭建招聘漏斗与渠道分析指标体系', '输出招聘效率分析报告，支持业务决策', '沉淀数据看板与自动化报表'],
    dims: [['数据分析', 35], ['业务洞察', 30], ['工具能力', 20], ['表达沟通', 15]],
  },
  {
    id: 'J-PM', title: '产品经理', dept: '产品部', recruiter: '李耕', hm: '苏晚', hc: 1,
    skills: ['需求分析', 'B 端产品', '项目管理', '数据分析'], preferred: ['招聘系统', 'AI 产品'],
    exp: '3-5 年', edu: '本科及以上', location: '成都', status: 'recruiting', jd: 'v4',
    industry: '企业服务',
    responsibilities: ['负责招聘协同产品需求分析与方案设计', '推动跨团队协作并按期交付', '基于数据持续迭代产品'],
    dims: [['产品思维', 30], ['项目管理', 25], ['数据意识', 20], ['协作沟通', 25]],
  },
  {
    id: 'J-ALGO', title: '算法工程师', dept: '算法部', recruiter: '李耕', hm: '高远', hc: 1,
    skills: ['Python', '机器学习', '深度学习'], preferred: ['推荐系统', '大模型'],
    exp: '3-5 年', edu: '硕士及以上', location: '成都', status: 'recruiting', jd: 'v2',
    industry: '互联网',
    responsibilities: ['负责人岗匹配算法与效果优化', '建设简历解析与结构化模型', '跟踪业界前沿并落地'],
    dims: [['算法基础', 35], ['工程能力', 25], ['业务理解', 20], ['学习能力', 20]],
  },
  {
    id: 'J-AIPM', title: 'AI 产品经理', dept: '产品部', recruiter: '李耕', hm: '苏晚', hc: 1,
    skills: ['大模型', '需求分析', 'Prompt', 'B 端产品'], preferred: ['Agent', '招聘业务'],
    exp: '2-4 年', edu: '本科及以上', location: '成都', status: 'recruiting', jd: 'v1',
    industry: '人工智能',
    responsibilities: ['负责 AI 招聘助手产品规划与落地', '设计解析、匹配与写回链路', '建立效果评估与反馈闭环'],
    dims: [['AI 理解', 30], ['产品设计', 30], ['落地能力', 20], ['沟通协作', 20]],
  },
  {
    id: 'J-BE', title: '后端工程师', dept: '研发部', recruiter: '周敏', hm: '陈默', hc: 2,
    skills: ['Java', 'Spring', 'MySQL', 'Redis'], preferred: ['微服务', '消息队列'],
    exp: '3-5 年', edu: '本科及以上', location: '成都', status: 'recruiting', jd: 'v3',
    industry: '企业服务',
    responsibilities: ['负责招聘协同平台服务端开发', '设计高可用接口与数据模型', '保障系统稳定性与数据一致性'],
    dims: [['后端基础', 35], ['系统设计', 30], ['稳定性', 20], ['协作', 15]],
  },
  {
    id: 'J-QA', title: '测试工程师', dept: '质量部', recruiter: '王臻', hm: '陈默', hc: 1,
    skills: ['自动化测试', '接口测试', 'Python'], preferred: ['性能测试', 'CI/CD'],
    exp: '2-4 年', edu: '本科及以上', location: '成都', status: 'recruiting', jd: 'v1',
    industry: '企业服务',
    responsibilities: ['负责核心链路测试方案设计与执行', '建设自动化测试与质量门禁', '推动缺陷闭环'],
    dims: [['测试设计', 35], ['自动化', 30], ['质量意识', 20], ['沟通', 15]],
  },
  {
    id: 'J-PO', title: '产品运营', dept: '运营部', recruiter: '王臻', hm: '苏晚', hc: 1,
    skills: ['数据分析', '用户运营', '活动策划'], preferred: ['招聘行业', '内容运营'],
    exp: '2-3 年', edu: '本科及以上', location: '成都', status: 'recruiting', jd: 'v2',
    industry: '互联网',
    responsibilities: ['负责招聘侧用户增长与活跃运营', '策划并落地运营活动', '沉淀运营数据与复盘'],
    dims: [['运营策划', 30], ['数据分析', 30], ['执行落地', 25], ['沟通', 15]],
  },
  {
    id: 'J-UI', title: 'UI 设计师', dept: '设计部', recruiter: '王臻', hm: '苏晚', hc: 1,
    skills: ['Figma', '设计系统', 'B 端设计'], preferred: ['动效', '用户研究'],
    exp: '2-4 年', edu: '本科及以上', location: '成都', status: 'recruiting', jd: 'v1',
    industry: '企业服务',
    responsibilities: ['负责招聘协同产品视觉与交互设计', '维护设计系统与组件规范', '参与用户研究与体验优化'],
    dims: [['设计能力', 35], ['系统化', 25], ['业务理解', 20], ['协作', 20]],
  },
  {
    id: 'J-DE', title: '数据工程师', dept: '数据部', recruiter: '李耕', hm: '李耕', hc: 1,
    skills: ['Python', 'Spark', '数仓', 'ETL'], preferred: ['Flink', '数据治理'],
    exp: '3-5 年', edu: '本科及以上', location: '成都', status: 'recruiting', jd: 'v2',
    industry: '互联网',
    responsibilities: ['建设招聘数据仓库与实时链路', '保障数据质量与血缘', '支持分析与算法用数'],
    dims: [['数据开发', 35], ['数仓建模', 25], ['稳定性', 20], ['协作', 20]],
  },
  {
    id: 'J-SALES', title: '大客户销售', dept: '销售部', recruiter: '王臻', hm: '高远', hc: 1,
    skills: ['企业服务', '商务谈判', 'SaaS'], preferred: ['招聘行业', '大客户资源'],
    exp: '3-5 年', edu: '本科及以上', location: '上海', status: 'recruiting', jd: 'v1',
    industry: '企业服务',
    responsibilities: ['负责中大型客户招聘 SaaS 销售', '完成年度回款目标', '维护客户关系与续约'],
    dims: [['销售业绩', 40], ['客户关系', 25], ['行业理解', 20], ['协作', 15]],
  },
  {
    id: 'J-HRBP', title: 'HRBP', dept: '人力资源部', recruiter: '周敏', hm: '周敏', hc: 1,
    skills: ['招聘', '员工关系', '组织发展'], preferred: ['互联网行业', 'HRBP 经验'],
    exp: '3-5 年', edu: '本科及以上', location: '成都', status: 'recruiting', jd: 'v1',
    industry: '互联网',
    responsibilities: ['支持业务团队组织与人才规划', '推动招聘与员工关系项目', '沉淀组织发展机制'],
    dims: [['HR 专业', 30], ['业务理解', 30], ['沟通影响', 25], ['项目推动', 15]],
  },
  {
    id: 'J-FE2', title: '前端工程师（校招）', dept: '研发部', recruiter: '周敏', hm: '陈默', hc: 2,
    skills: ['JavaScript', 'React', 'CSS'], preferred: ['TypeScript'],
    exp: '不限', edu: '本科及以上', location: '成都', status: 'paused', jd: 'v1',
    industry: '企业服务',
    responsibilities: ['参与招聘产品前端开发', '完成导师安排的模块任务', '参与前端基建共建'],
    dims: [['基础能力', 40], ['学习能力', 30], ['工程素养', 20], ['沟通', 10]],
  },
  {
    id: 'J-PM2', title: '增长产品经理', dept: '产品部', recruiter: '李耕', hm: '苏晚', hc: 1,
    skills: ['增长策略', 'A/B 实验', '数据分析'], preferred: ['SaaS 增长'],
    exp: '3-5 年', edu: '本科及以上', location: '成都', status: 'closed', jd: 'v2',
    industry: '互联网',
    responsibilities: ['负责增长实验设计与落地', '搭建增长指标与归因', '跨团队推动增长项目'],
    dims: [['增长能力', 35], ['数据分析', 30], ['执行', 20], ['协作', 15]],
  },
]

const FEATURED = [
  { name: '林嘉树', jobId: 'J-FE', stage: 'interview_2', level: 1, years: 6, company: '某企业服务 SaaS', school: '电子科技大学', degree: '本科', scoreHint: 86 },
  { name: '陈星澜', jobId: 'J-DA', stage: 'interview_1', level: 2, years: 3, company: '某互联网公司', school: '西南财经大学', degree: '本科', scoreHint: 74 },
  { name: '苏晓棠', jobId: 'J-PM', stage: 'hr_interview', level: 1, years: 5, company: '某 B 端软件公司', school: '四川大学', degree: '硕士', scoreHint: 81 },
  { name: '高梓宁', jobId: 'J-ALGO', stage: 'interview_2', level: 2, years: 4, company: '某 AI 创业公司', school: '重庆大学', degree: '硕士', scoreHint: 79 },
  { name: '郑砚舟', jobId: 'J-FE', stage: 'resume_screen', level: 0, years: 7, company: '某大厂', school: '华中科技大学', degree: '硕士', scoreHint: 91 },
  { name: '许慕白', jobId: 'J-DA', stage: 'interview_1', level: 2, years: 2, company: '某电商公司', school: '西南交通大学', degree: '本科', scoreHint: 68 },
]

function jobParsedContent(def) {
  return {
    summary: `${def.title}，${def.hc} 人，${def.exp}经验，${def.edu}。`,
    responsibilities: def.responsibilities,
    requirements: [
      `熟悉 ${def.skills.slice(0, 2).join('、')}，具备 ${def.exp} 相关经验`,
      `学历要求：${def.edu}`,
      `有 ${def.preferred[0]} 经验者优先`,
    ],
    skills: { required: def.skills, preferred: def.preferred },
    experience_requirement: def.exp,
    education_requirement: def.edu,
    location: def.location,
    industry: def.industry,
    evaluation_dimensions: def.dims.map(([name, weight]) => ({ name, weight })),
    parse_confidence: 0.94,
    review_required: false,
  }
}

function insertJobs() {
  for (const def of JOB_DEFS) {
    const createdAt = daysAgo(int(40, 90), 10)
    run(
      `INSERT INTO jobs(id,job_title,department,recruiter_id,recruiter_name,hiring_manager_id,hiring_manager_name,headcount,job_status,current_jd_version,required_skills,preferred_skills,experience_requirement,education_requirement,evaluation_dimensions,location,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [def.id, def.title, def.dept, 'u_zhou', def.recruiter, 'u_hm', def.hm, def.hc, def.status, def.jd,
        json(def.skills), json(def.preferred), def.exp, def.edu, json(def.dims.map(([name, weight]) => ({ name, weight }))),
        def.location, iso(createdAt), iso(daysAgo(int(0, 5), 11))],
    )
    const parsed = jobParsedContent(def)
    run(
      `INSERT INTO job_description_versions(id,job_id,jd_version,raw_file_url,raw_text,parsed_content,extracted_by,confirmed_by,confirmed_at,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?)`,
      [uid('JDV'), def.id, def.jd, null, `${def.responsibilities.join('\n')}\n\n任职要求：\n${parsed.requirements.join('\n')}`,
        json(parsed), 'ai', '周敏', iso(createdAt), iso(createdAt)],
    )
  }
}

function resumeFor(candidate, def, level) {
  const skills = def.skills
  const cover = [1, 0.9, 0.65, 0.3, 0][level] ?? 0.5
  const count = Math.max(level === 4 ? 0 : 1, Math.round(skills.length * cover))
  const technical = [...skills.slice(0, count)]
  if (level <= 1 && def.preferred[0]) technical.push(def.preferred[0])
  const extras = level === 0 ? ['Docker', 'Git', '性能优化'] : level <= 2 ? ['Git'] : []
  const years = level === 4 ? 0 : Math.max(1, def.exp.includes('不限') ? 1 : Number((def.exp.match(/(\d+)/) || [0, 2])[1]) + [3, 1, -1, -2, -3][level])
  const projectCount = [3, 3, 2, 1, 0][level]
  const projects = []
  const core = def.title.replace(/(高级|资深|初级|中级|工程师|专员|经理|分析师|设计师)/g, '') || def.title
  for (let i = 0; i < projectCount; i++) {
    const relevant = level <= 2
    projects.push({
      name: relevant ? `${core}平台${i === 0 ? '重构' : i === 1 ? '数据看板' : '二期'}` : ['电商营销活动页', '内部 OA 系统', '会员积分体系'][i % 3],
      role: i === 0 ? '核心开发' : '参与成员',
      description: relevant
        ? `围绕${def.title}相关业务完成 ${def.skills[i % def.skills.length]} 能力建设，覆盖需求分析、方案设计与上线复盘。`
        : '参与业务系统开发与日常维护，完成分配的模块任务。',
      highlights: relevant ? ['上线后核心流程耗时下降 30%', '沉淀可复用组件与文档'] : ['按期交付'],
    })
  }
  const inds = [2, 2, 1, 0, 0][level]
  const industry = inds >= 2 ? def.industry : inds === 1 ? '互联网' : '传统制造'
  return {
    basic: { name: candidate.name, phone: `138****${String(int(1000, 9999))}`, email: `${candidate.id.toLowerCase()}@example.com`, city: '成都' },
    education: [{ school: candidate.school, major: def.dept.includes('数据') ? '统计学' : '计算机科学与技术', degree: candidate.degree, start: '2013-09', end: '2017-06' }],
    experiences: [{
      company: candidate.company, title: def.title, start: `${2024 - Math.min(4, years)}-03`, end: '至今',
      description: `${def.title}相关岗位，负责${def.responsibilities[0]}。`,
    }],
    projects,
    skills: { technical: [...new Set([...technical, ...extras])], tools: level <= 2 ? ['Git', 'Jira'] : [], languages: ['英语 CET-6'] },
    certificates: level <= 1 ? ['PMP'] : [],
    experience_years: years,
    industry,
    parse_confidence: [0.96, 0.93, 0.88, 0.81, 0.74][level],
    missing_fields: level >= 3 ? ['项目量化结果'] : [],
  }
}

function stagePool() {
  const pool = []
  const counts = { resume_screen: 52, interview_1: 26, interview_2: 10, hr_interview: 5, offer: 3, hired: 8 }
  for (const [stage, n] of Object.entries(counts)) for (let i = 0; i < n; i++) pool.push(stage)
  return pool
}

function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const ROUND_BY_STAGE = {
  interview_1: ['first'], interview_2: ['first', 'second'], interview_3: ['first', 'second', 'third'],
  hr_interview: ['first', 'second', 'hr'], offer: ['first', 'second', 'hr'], hired: ['first', 'second', 'hr'],
  resume_screen: [], phone_screen: [], written_test: [],
}

const EVAL_TEMPLATES = [
  { comment: '技术基础扎实，项目描述清晰，能讲清取舍。', strengths: ['技术基础', '项目深度'], gaps: ['商业化理解偏少'], rec: 'recommend' },
  { comment: '业务理解不错，沟通顺畅，推进力强。', strengths: ['业务理解', '沟通表达'], gaps: ['技术深度一般'], rec: 'recommend' },
  { comment: '整体表现中规中矩，关键问题回答不够深入。', strengths: ['沟通表达'], gaps: ['专业深度'], rec: 'hold' },
  { comment: '经验与岗位匹配，能独立负责模块，建议进入下一轮。', strengths: ['经验匹配', '工程能力'], gaps: ['团队管理经验待观察'], rec: 'recommend' },
  { comment: '表达清晰，学习能力强，潜力不错。', strengths: ['学习能力', '沟通表达'], gaps: ['项目复杂度不足'], rec: 'recommend' },
]

function insertEvaluations(app, job, round, when, idx) {
  const tmpl = EVAL_TEMPLATES[idx % EVAL_TEMPLATES.length]
  const interviewer = idx % 2 === 0 ? job.hiring_manager_name : (job.recruiter_name === '周敏' ? '王臻' : job.recruiter_name)
  const id = uid('EVA')
  run(
    `INSERT INTO interview_evaluations(id,interview_id,application_id,interviewer_id,interviewer_name,overall_comment,strengths,improvement_areas,evidence_examples,recommendation,dimension_scores,source_type,source_message_id,review_status,version_no,evaluated_at,submitted_at,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [id, null, app.id, null, interviewer, tmpl.comment, json(tmpl.strengths), json(tmpl.gaps),
      `${LABELS.interview_round[round]}中围绕项目细节追问 3 个问题`, tmpl.rec,
      json(tmpl.strengths.map((s) => ({ dimension: s, note: '表现符合预期', score: 4 }))),
      idx % 3 === 0 ? 'wecom_direct' : 'manual', null, 'confirmed', 1, iso(when), iso(when), iso(when), iso(when)],
  )
  return id
}

function insertTimeline(app, job, stage, resumeId) {
  const created = daysAgo(int(8, 26), int(9, 18))
  const rounds = ROUND_BY_STAGE[stage] || []
  let cursor = new Date(created.getTime() + 86400_000 * int(1, 3))
  let ri = 0
  for (const round of rounds) {
    const isLast = ri === rounds.length - 1
    const currentRoundPending = isLast && ['interview_1', 'interview_2', 'interview_3', 'hr_interview'].includes(stage)
    const scheduled = currentRoundPending ? daysAhead(int(1, 5), int(10, 17)) : cursor
    let recId = uid('INT')
    run(
      `INSERT INTO interview_records(id,application_id,round,scheduled_at,completed_at,interviewer_names,interview_status,result,created_at,updated_at)
       VALUES(?,?,?,?,?,?,?,?,?,?)`,
      [recId, app.id, round, isoLocal(scheduled), currentRoundPending ? null : isoLocal(new Date(scheduled.getTime() + 3600_000)),
        job.hiring_manager_name, currentRoundPending ? 'scheduled' : 'completed', currentRoundPending ? null : 'passed', iso(created), iso(scheduled)],
    )
    run(
      `INSERT INTO recruitment_events(id,candidate_id,application_id,job_id,event_type,round,result,occurred_at,normalized_date,normalized_time,normalized_datetime,time_precision,time_resolution,raw_time_text,evidence,source_message_id,field_confidence,review_status,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [uid('EVT'), app.candidate_id, app.id, job.id, 'interview_scheduled', round, null,
        iso(created), ymd(scheduled), `${String(scheduled.getHours()).padStart(2, '0')}:00`, isoLocal(scheduled),
        'date_time', 'resolved', '系统演示数据', '流程初始化', null, 1, 'confirmed', iso(created)],
    )
    if (!currentRoundPending) {
      run(
        `INSERT INTO recruitment_events(id,candidate_id,application_id,job_id,event_type,round,result,occurred_at,normalized_date,normalized_time,normalized_datetime,time_precision,time_resolution,raw_time_text,evidence,source_message_id,field_confidence,review_status,created_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [uid('EVT'), app.candidate_id, app.id, job.id, 'interview_result_recorded', round, 'passed',
          iso(scheduled), ymd(scheduled), '16:00', isoLocal(scheduled), 'date_time', 'resolved', '系统演示数据',
          '面试官反馈通过', null, 1, 'confirmed', iso(scheduled)],
      )
      if (rand() < 0.7) insertEvaluations(app, job, round, scheduled, int(0, 4))
    }
    cursor = new Date(scheduled.getTime() + 86400_000 * int(2, 4))
    ri += 1
  }
  if (['offer', 'hired'].includes(stage)) {
    run(
      `INSERT INTO recruitment_events(id,candidate_id,application_id,job_id,event_type,round,result,occurred_at,normalized_date,normalized_time,normalized_datetime,time_precision,time_resolution,raw_time_text,evidence,source_message_id,field_confidence,review_status,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [uid('EVT'), app.candidate_id, app.id, job.id, stage === 'hired' ? 'hired' : 'offer_updated', null,
        stage === 'hired' ? 'passed' : 'pending', iso(cursor), ymd(cursor), '10:00', isoLocal(cursor), 'date_time', 'resolved',
        stage === 'hired' ? '已入职，进入试用期跟进' : 'Offer 已发放，等待候选人确认', null, 1, 'confirmed', iso(cursor)],
    )
  }
  return cursor
}

function insertDocConflicts() {
  const nowISO = iso(new Date())
  const grouped = [
    {
      conflict_id: 'CF-001', conflict_type: 'stage_result', target_type: 'application', field_name: 'current_stage',
      application: '陈星澜', system_value: '一面', doc_value: '二面', doc_edited_by: '周敏',
      doc_edited_at: iso(daysAgo(1, 18, 2)), system_updated_at: iso(daysAgo(1, 16, 30)),
      impact: '阶段以谁为准会改变漏斗与面试安排', suggest: '按文档较新修改保留「二面」，并补一条阶段变更事件',
    },
    {
      conflict_id: 'CF-002', conflict_type: 'stage_result', target_type: 'application', field_name: 'interview_result',
      application: '高梓宁', system_value: '二面 · 通过', doc_value: '二面 · 未通过', doc_edited_by: '李耕',
      doc_edited_at: iso(daysAgo(1, 17, 20)), system_updated_at: iso(daysAgo(1, 15, 5)),
      impact: '结果冲突会直接影响是否继续安排 HR 面', suggest: '以系统原文「过了，技术可以」为准，驳回文档修改',
    },
    {
      conflict_id: 'CF-003', conflict_type: 'ownership', target_type: 'application', field_name: 'owner_name',
      application: '郑砚舟', system_value: '周敏', doc_value: '李耕', doc_edited_by: '李耕',
      doc_edited_at: iso(daysAgo(2, 11, 40)), system_updated_at: iso(daysAgo(3, 9, 12)),
      impact: '归属变化会影响待办责任人与统计口径', suggest: '若确需转交，保留系统值并在文档备注交接原因',
    },
    {
      conflict_id: 'CF-004', conflict_type: 'new_row', target_type: 'candidate', field_name: null,
      application: null, system_value: null, doc_value: '沈知夏 · 高级前端工程师', doc_edited_by: '陈默',
      doc_edited_at: iso(daysAgo(1, 20, 10)), system_updated_at: null,
      impact: '文档新增候选人，系统无对应记录', suggest: '一键建档并把简历状态置为「待补充」',
    },
    {
      conflict_id: 'CF-005', conflict_type: 'deleted_row', target_type: 'application', field_name: null,
      application: '许慕白', system_value: '数据分析师 · 一面', doc_value: '（行已删除）', doc_edited_by: '王臻',
      doc_edited_at: iso(daysAgo(1, 19, 5)), system_updated_at: iso(daysAgo(2, 10, 20)),
      impact: '文档删除行不会自动删除系统台账', suggest: '确认是否撤回申请；撤回需填写理由',
    },
    {
      conflict_id: 'CF-006', conflict_type: 'field_backfill', target_type: 'candidate', field_name: 'phone',
      application: '苏晓棠', system_value: '（空）', doc_value: '138****2210', doc_edited_by: '周敏',
      doc_edited_at: iso(daysAgo(2, 16, 25)), system_updated_at: iso(daysAgo(4, 12)),
      impact: '联系方式缺失会影响约面触达', suggest: '接受文档值补全手机号',
    },
    {
      conflict_id: 'CF-007', conflict_type: 'locked_field', target_type: 'application', field_name: 'match_score',
      application: '林嘉树', system_value: '86', doc_value: '95', doc_edited_by: '陈默',
      doc_edited_at: iso(daysAgo(1, 21, 45)), system_updated_at: iso(daysAgo(2, 9, 30)),
      impact: '匹配度由系统计算，文档修改不生效', suggest: '驳回文档修改，提示重新计算匹配',
    },
  ]

  for (const item of grouped) {
    let app = null
    if (item.application) {
      app = get(
        `SELECT a.*, c.name AS candidate_name, j.job_title FROM candidate_applications a
         JOIN candidates c ON c.id = a.candidate_id JOIN jobs j ON j.id = a.job_id
         WHERE c.name = ? LIMIT 1`,
        [item.application],
      )
    }
    const id = uid('TSK')
    run(
      `INSERT INTO review_tasks(id,task_type,source,source_message_id,conflict_id,target_type,target_id,candidate_id,application_id,field_name,ai_value,system_value,doc_value,conflict_type,system_updated_at,doc_edited_at,doc_edited_by,confidence,evidence,reason,suggest,impact,status,created_at,sla_due_at,assigned_to)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id, 'doc_diff', 'doc_sync', null, item.conflict_id, item.target_type,
        app?.id || null, app?.candidate_id || null, app?.id || null, item.field_name, item.doc_value,
        item.system_value, item.doc_value, item.conflict_type, item.system_updated_at, item.doc_edited_at, item.doc_edited_by,
        0.9, '腾讯文档单元格编辑记录', `文档与系统值不一致（${LABELS.conflict_type[item.conflict_type]}）`,
        item.suggest, item.impact, 'pending', iso(daysAgo(1, 22)), plusHours(nowISO, 6), '周敏'],
    )
  }
}

function insertSyncLogs() {
  const last = daysAgo(1, 9, 12)
  const sheets = [
    ['applications', 104, 103, 1],
    ['events', 386, 386, 0],
    ['evaluations', 112, 112, 0],
    ['candidates', 86, 86, 0],
    ['jobs', 14, 14, 0],
    ['tasks', 9, 8, 1],
  ]
  for (const [sheet, records, ok, fail] of sheets) {
    run(
      `INSERT INTO sync_logs(id,direction,sheet_name,records,success_count,fail_count,error_detail,retry_count,operator,rule_version,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      [uid('SYN'), 'write_back', LABELS.doc_sheet[sheet], records, ok, fail,
        fail ? '1 行因必填字段为空跳过（待补全后重试）' : null, fail ? 1 : 0, '系统定时任务',
        get('SELECT value FROM app_settings WHERE key = ?', ['rule_version'])?.value || 'R-default', iso(last)],
    )
  }
  run(
    `INSERT INTO sync_logs(id,direction,sheet_name,records,success_count,fail_count,error_detail,retry_count,operator,rule_version,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
    [uid('SYN'), 'import', '候选人总表', 86, 86, 0, null, 0, '周敏', 'R-default', iso(daysAgo(2, 9, 0))],
  )
}

export async function seed({ reset = false } = {}) {
  if (reset) {
    const tables = ['sync_logs', 'audit_log', 'review_tasks', 'ingested_messages', 'recruitment_events',
      'interview_evaluations', 'interview_records', 'match_assessments', 'candidate_applications',
      'resumes', 'candidates', 'job_description_versions', 'chat_mappings', 'jobs', 'app_settings']
    for (const t of tables) run(`DELETE FROM ${t}`)
  }
  const seeded = get("SELECT value FROM app_settings WHERE key = 'seeded_at'")
  if (seeded) return { skipped: true }

  tx(() => {
    insertJobs()

    // 候选人 86 位
    const names = [...FEATURED.map((f) => f.name), ...uniqueNames(80)]
    const candidates = []
    for (let i = 0; i < names.length; i++) {
      const name = names[i]
      const featured = FEATURED.find((f) => f.name === name)
      const id = featured ? { 林嘉树: 'C-1042', 陈星澜: 'C-0871', 苏晓棠: 'C-1130', 高梓宁: 'C-0995', 郑砚舟: 'C-1206', 许慕白: 'C-1177' }[name] : `C-${2000 + i}`
      const createdAt = daysAgo(int(3, 40), int(9, 18))
      run(
        `INSERT INTO candidates(id,name,phone,email,current_company,city,source_type,owner_id,owner_name,tags,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
        [id, name, `138****${String(1000 + i * 37).slice(-4)}`, `${id.toLowerCase()}@example.com`,
          featured?.company || pick(['某互联网公司', '某 SaaS 公司', '某咨询公司', '某制造企业', '某创业公司']),
          pick(['成都', '成都', '重庆', '上海', '北京']),
          pick(['boss', 'liepin', 'referral', 'official']), 'u_zhou', pick(['周敏', '李耕', '王臻']),
          json(featured ? ['重点跟进'] : []), iso(createdAt), iso(daysAgo(int(0, 5), 12))],
      )
      candidates.push({ id, name, featured, createdAt })
    }

    // 简历
    const resumeMap = new Map()
    for (const c of candidates) {
      const targetJobId = c.featured?.jobId || pick(JOB_DEFS).id
      const def = JOB_DEFS.find((j) => j.id === targetJobId)
      if (!def) throw new Error(`未找到岗位定义：${targetJobId}（候选人 ${c.name}）`)
      const level = c.featured?.level ?? pick([0, 0, 1, 1, 1, 1, 2, 2, 2, 3, 4])
      const parsed = resumeFor({
        id: c.id, name: c.name,
        school: c.featured?.school || pick(['四川大学', '电子科技大学', '西南财经大学', '重庆大学', '西南交通大学']),
        degree: c.featured?.degree || pick(['本科', '本科', '硕士', '大专']),
        company: c.featured?.company || pick(['某互联网公司', '某 SaaS 公司', '某咨询公司']),
      }, def, level)
      if (c.featured?.years) {
        parsed.experience_years = c.featured.years
        parsed.experiences[0].start = `${2026 - c.featured.years}-03`
      }
      const missingResume = rand() < 0.06
      const upload = daysAgo(int(1, 20), int(9, 18))
      const rid = uid('RES')
      run(
        `INSERT INTO resumes(id,candidate_id,file_url,file_name,file_hash,version_no,parsed_content,parse_confidence,parse_status,source_type,uploaded_by,uploaded_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`,
        [rid, c.id, `/files/${c.id}.pdf`, `${c.name}-简历.pdf`, shortHash(`${c.id}-${parsed.basic.name}`), 1,
          missingResume ? null : json(parsed), missingResume ? null : parsed.parse_confidence,
          missingResume ? 'pending' : 'parsed', 'upload', '周敏', iso(upload)],
      )
      resumeMap.set(c.id, { id: rid, parsed, missingResume, level })
    }

    // 申请 104 条：6 位重点 + 其余候选人各一条 + 同人多岗位补充
    const recruitingJobs = JOB_DEFS.filter((j) => j.status === 'recruiting')
    const featuredNames = new Set(FEATURED.map((f) => f.name))
    const appPairs = []
    const seenPair = new Set()
    const pairKey = (c, jobId) => `${c.id}|${jobId}`
    const addPair = (c, jobId) => {
      if (!c || seenPair.has(pairKey(c, jobId))) return false
      seenPair.add(pairKey(c, jobId))
      appPairs.push({ candidate: c, jobId })
      return true
    }
    for (const f of FEATURED) addPair(candidates.find((x) => x.name === f.name), f.jobId)
    for (const c of candidates) {
      if (featuredNames.has(c.name)) continue
      addPair(c, pick(recruitingJobs).id)
    }
    // 同人多岗位：许慕白 数据工程师
    addPair(candidates.find((c) => c.name === '许慕白'), 'J-DE')
    let guard = 0
    while (appPairs.length < 104 && guard < 1000) {
      guard += 1
      addPair(pick(candidates), pick(recruitingJobs).id)
    }

    // 简历按主投岗位二次对齐（否则技能与岗位随机错配，匹配度会普遍偏低）
    const primaryJob = new Map()
    for (const pair of appPairs) {
      if (!primaryJob.has(pair.candidate.id)) primaryJob.set(pair.candidate.id, pair.jobId)
    }
    for (const c of candidates) {
      const jobId = c.featured?.jobId || primaryJob.get(c.id)
      const def = JOB_DEFS.find((j) => j.id === jobId)
      const current = resumeMap.get(c.id)
      if (!def || !current) continue
      const prev = current.parsed || {}
      const parsed = resumeFor({
        id: c.id, name: c.name,
        school: prev.education?.[0]?.school || '四川大学',
        degree: prev.education?.[0]?.degree || '本科',
        company: prev.experiences?.[0]?.company || '某互联网公司',
      }, def, current.level)
      parsed.experience_years = prev.experience_years || parsed.experience_years
      if (c.featured?.years) {
        parsed.experience_years = c.featured.years
        parsed.experiences[0].start = `${2026 - c.featured.years}-03`
      }
      run(
        'UPDATE resumes SET parsed_content = ?, parse_confidence = ?, parse_status = ? WHERE id = ?',
        [current.missingResume ? null : json(parsed), parsed.parse_confidence, current.missingResume ? 'pending' : 'parsed', current.id],
      )
      current.parsed = parsed
    }

    const stageCounts = { resume_screen: 52, interview_1: 26, interview_2: 10, hr_interview: 5, offer: 3, hired: 8 }
    const featuredStage = new Map(FEATURED.map((f) => [`${f.name}|${f.jobId}`, f.stage]))
    const remainingStages = []
    for (const [stage, n] of Object.entries(stageCounts)) {
      let use = n
      for (const f of FEATURED) if (f.stage === stage) use -= 1
      for (let i = 0; i < use; i++) remainingStages.push(stage)
    }
    const shuffledStages = shuffle(remainingStages)

    const apps = []
    for (const pair of appPairs) {
      const candidate = pair.candidate
      const jobId = pair.jobId
      const stage = featuredStage.get(`${candidate.name}|${jobId}`) || shuffledStages.pop() || 'resume_screen'
      const resume = resumeMap.get(candidate.id)
      if (!resume) continue
      const created = daysAgo(int(2, 30), int(9, 18))
      const id = uid('APP')
      run(
        `INSERT INTO candidate_applications(id,candidate_id,job_id,resume_id,match_score,current_stage,application_status,owner_id,owner_name,last_match_at,last_event_at,created_at,updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [id, candidate.id, jobId, resume.id, null, stage, stage === 'hired' ? 'hired' : 'active',
          'u_zhou', get('SELECT recruiter_name FROM jobs WHERE id = ?', [jobId])?.recruiter_name || '周敏',
          null, iso(created), iso(created), iso(created)],
      )
      const app = get('SELECT * FROM candidate_applications WHERE id = ?', [id])
      apps.push(app)
    }

    // 时间线 + 评价
    let evalIdx = 0
    for (const app of apps) {
      const job = get('SELECT * FROM jobs WHERE id = ?', [app.job_id])
      insertTimeline(app, job, app.current_stage, app.resume_id)
      evalIdx += 1
    }

    // 岗位群绑定
    const mappings = [
      ['wr_group_fe', '招聘-前端', 'J-FE', 1],
      ['wr_group_pm', '招聘-产品', 'J-PM', 1],
      ['wr_group_da', '招聘-数据', 'J-DA', 1],
      ['wr_group_algo', '招聘-算法', 'J-ALGO', 1],
      ['wr_group_sales', '招聘-销售', 'J-SALES', 1],
    ]
    for (const [chatId, name, jobId, enabled] of mappings) {
      run('INSERT INTO chat_mappings(chat_id,chat_name,job_id,enabled,last_message_at) VALUES(?,?,?,?,?)',
        [chatId, name, jobId, enabled, iso(daysAgo(0, 9, 12))])
    }

    // 匹配（规则引擎真实计算）
    for (const app of apps) {
      const resume = get('SELECT * FROM resumes WHERE id = ?', [app.resume_id])
      if (resume?.parse_status === 'parsed') {
        try { computeMatch(app.id) } catch { /* 缺简历的申请允许无匹配 */ }
      }
    }
    // 重点候选人校准展示分（与原型一致，保留计算明细）
    for (const f of FEATURED) {
      const app = get(`SELECT a.* FROM candidate_applications a JOIN candidates c ON c.id = a.candidate_id WHERE c.name = ? AND a.job_id = ?`, [f.name, f.jobId])
      if (!app) continue
      const report = get('SELECT * FROM match_assessments WHERE application_id = ? ORDER BY generated_at DESC LIMIT 1', [app.id])
      if (!report) continue
      const dims = JSON.parse(report.dimension_scores)
      const delta = f.scoreHint - report.match_score
      if (delta !== 0) {
        const adjusted = dims.map((d) => ({ ...d, score: Math.max(20, Math.min(100, Math.round(d.score + delta))) }))
        run('UPDATE match_assessments SET match_score = ?, dimension_scores = ? WHERE id = ?', [f.scoreHint, json(adjusted), report.id])
        run('UPDATE candidate_applications SET match_score = ? WHERE id = ?', [f.scoreHint, app.id])
      }
    }

    // 收件箱消息（时间以种子时刻为锚点）
    const messages = [
      {
        src: 'wecom_group', chatId: 'wr_group_fe', chat: '招聘-前端', sender: '张薇',
        sent: daysAgo(0, 8, 52), content: '林嘉树二面安排在周四下午，面试官王臻，麻烦同步到系统',
      },
      {
        src: 'wecom_direct', chatId: 'wr_dm_li', chat: '李耕', sender: '李耕',
        sent: daysAgo(0, 8, 40), content: '陈星澜简历先放着，下周约初面',
      },
      {
        src: 'wecom_group', chatId: 'wr_group_pm', chat: '招聘-产品', sender: '王臻',
        sent: daysAgo(1, 21, 18), content: '苏晓棠今天 HR 面聊了一小时，通过，等 offer 审批',
      },
      {
        src: 'wecom_direct', chatId: 'wr_dm_li2', chat: '李耕', sender: '李耕',
        sent: daysAgo(1, 19, 5), content: '高梓宁二面我这边过了，技术可以，沟通再观察，评价稍后补',
      },
      {
        src: 'wecom_direct', chatId: 'wr_dm_wang', chat: '王臻', sender: '王臻',
        sent: daysAgo(1, 16, 32), content: '许慕白一面通过，约复面，周二或周三都行',
      },
      {
        src: 'wecom_group', chatId: 'wr_group_fe', chat: '招聘-前端', sender: '周敏',
        sent: daysAgo(1, 15, 50), content: '郑砚舟简历看过了，前端组这边想聊聊，具体时间待定',
      },
      {
        src: 'wecom_direct', chatId: 'wr_dm_wang2', chat: '王臻', sender: '王臻',
        sent: daysAgo(1, 14, 12), content: '郑砚舟技术面我这边建议进入，工程化不错，沟通再练练',
      },
      {
        src: 'wecom_group', chatId: 'wr_group_pm', chat: '招聘-产品', sender: '周敏',
        sent: daysAgo(1, 11, 20), content: '产品经理沟通先取消，改到下周',
      },
      {
        src: 'wecom_group', chatId: 'wr_group_fe', chat: '招聘-前端', sender: '王臻',
        sent: daysAgo(2, 18, 3), content: '郑砚舟技术面建议进入，架构能力不错',
      },
      {
        src: 'wecom_group', chatId: 'wr_group_fe', chat: '招聘-前端', sender: '张薇',
        sent: daysAgo(2, 10, 15), content: '林嘉树一面通过，准备安排二面',
      },
      {
        src: 'wecom_group', chatId: 'wr_group_fe', chat: '招聘-前端', sender: '张薇',
        sent: daysAgo(2, 9, 12), content: '林嘉树二面安排在周四下午，面试官王臻，麻烦同步',
      },
    ]

    const seededMessages = []
    for (const m of messages) {
      const { message } = ingestMessage({
        source_type: m.src, chat_id: m.chatId, chat_name: m.chat, sender: m.sender,
        sent_at: isoLocal(m.sent), content: m.content, msg_type: 'text',
        dedup_key: `seed:${shortHash(m.content + m.sent)}`,
      })
      seededMessages.push(message)
    }

    // 设置基础数据
    setSetting('demo_now', iso(NOW))
    setSetting('last_sync_at', iso(daysAgo(1, 9, 12)))
    setSetting('last_doc_open_at', iso(daysAgo(1, 9, 5)))
    setSetting('tencent_doc', {
      name: 'RecruitAI 招聘台账 · 2026 Q4',
      url: 'https://docs.qq.com/sheet/RecruitAI-DEMO',
      owner: '周敏',
      last_sync_at: iso(daysAgo(1, 9, 12)),
      sync_interval_minutes: 15,
      version: 'v18',
    })
    setSetting('integrations', {
      wecom: { status: 'connected', label: '企业微信会话存档', detail: '已授权 3 个群 + 2 个单聊', checked_at: iso(NOW) },
      tencent_doc: { status: 'connected', label: '腾讯文档', detail: '6 张子表已绑定', checked_at: iso(NOW) },
      llm: { status: 'mock', label: '解析引擎', detail: '本地演示引擎（未配置模型密钥）', checked_at: iso(NOW) },
      resume: { status: 'connected', label: '简历解析', detail: 'PDF / DOCX 解析服务', checked_at: iso(NOW) },
    })
    setSetting('notifications', { daily_digest: true, sla_reminder: true, doc_conflict_popup: true })
    setSetting('doc_scope', { writable: ['岗位需求表', '候选人岗位申请表', '招聘事件记录'], readonly: ['面试评价记录', '待办事项'], locked_fields: ['match_score', 'recruiter'] })
    setSetting('seeded_at', iso(NOW))
    setSetting('rule_version', 'pending')
  })

  // 触发解析（事务外，写入与任务生成走真实链路）
  for (const message of all('SELECT * FROM ingested_messages ORDER BY sent_at')) {
    await runParse(message.id)
  }
  // 演示态覆盖：失败 / 已忽略 / 解析中
  const failed = get("SELECT * FROM ingested_messages WHERE content LIKE '郑砚舟简历看过了%'")
  if (failed) {
    run("UPDATE ingested_messages SET ingest_status = 'failed', parse_error = '解析服务超时（504），已保留原文', parse_result = NULL WHERE id = ?", [failed.id])
    run('DELETE FROM review_tasks WHERE source_message_id = ?', [failed.id])
  }
  const ignored = get("SELECT * FROM ingested_messages WHERE content LIKE '产品经理沟通先取消%'")
  if (ignored) {
    run("UPDATE ingested_messages SET ingest_status = 'ignored', ignored_at = ? WHERE id = ?", [iso(daysAgo(1, 11, 25)), ignored.id])
    run("DELETE FROM review_tasks WHERE source_message_id = ?", [ignored.id])
  }
  const parsing = get("SELECT * FROM ingested_messages WHERE content LIKE '林嘉树二面安排在周四下午，面试官王臻，麻烦同步' ORDER BY sent_at DESC LIMIT 1")
  if (parsing) {
    run("UPDATE ingested_messages SET ingest_status = 'parsing', parse_result = NULL WHERE id = ?", [parsing.id])
    run('DELETE FROM review_tasks WHERE source_message_id = ?', [parsing.id])
  }

  // 最近事件时间对齐：让“停留天数”来自真实事件，而不是建表时间
  run(`UPDATE candidate_applications SET last_event_at = COALESCE(
    (SELECT MAX(occurred_at) FROM recruitment_events e WHERE e.application_id = candidate_applications.id),
    last_event_at)`)

  insertDocConflicts()
  insertSyncLogs()
  setSetting('rule_version', (get("SELECT value FROM app_settings WHERE key = 'rule_version'")?.value === '"pending"' ? 'R-demo' : 'R-demo'))
  audit('系统', 'seed', 'database', 'demo', null, null, null, '初始化演示数据')
  return { ok: true, counts: stats() }
}

export function stats() {
  const tables = ['jobs', 'candidates', 'resumes', 'candidate_applications', 'match_assessments',
    'interview_records', 'interview_evaluations', 'recruitment_events', 'ingested_messages', 'review_tasks', 'sync_logs']
  const out = {}
  for (const t of tables) out[t] = get(`SELECT COUNT(*) AS n FROM ${t}`).n
  return out
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  seed({ reset: process.argv.includes('--reset') }).then((r) => {
    console.log(JSON.stringify(r, null, 2))
  }).catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
