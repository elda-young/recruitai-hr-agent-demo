export type SimScenario = {
  key: string
  label: string
  desc: string
  tags: string[]
  content: string
  chat: string
  chat_id: string
  source: 'wecom_group' | 'wecom_direct'
  sender: string
  candidate: { id: string | null; name: string | null }
  job: { id: string; title: string }
  stage: { value: string; label: string; confidence: number }
  round: { value: string; label: string; confidence: number } | null
  result: { value: string; label: string; confidence: number } | null
  scheduled_at: {
    timezone: string
    raw_text: string
    normalized_date: string | null
    normalized_time: string | null
    normalized_datetime?: string | null
    precision: string
    resolution: string
    confidence: number
  } | null
  evaluation: {
    summary: string
    raw_comment: string
    recommendation: string
    overall_rating: number
    interviewer_name: string
    dimensions: { name: string; score: number; note: string }[]
    strengths: string[]
    risks: string[]
  } | null
  issues: { field: string; message: string }[]
  tasks: {
    task_type: 'missing_info' | 'conflict'
    field_name: string
    reason: string
    ai_value?: string
    system_value?: string
    conflict_type?: string
  }[]
  summary: string
}

const day = (offset: number) => {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
const today = () => day(0)

export const SIM_SCENARIOS: SimScenario[] = [
  {
    key: 'schedule',
    label: '二面安排',
    desc: '林嘉树 · 高级前端工程师',
    tags: ['面试安排', '时间已明确'],
    content: '林嘉树二面安排在明天下午 15:00，面试官王臻，麻烦同步到系统',
    chat: '招聘-前端',
    chat_id: 'wr_group_fe',
    source: 'wecom_group',
    sender: '张薇',
    candidate: { id: 'C-1042', name: '林嘉树' },
    job: { id: 'J-FE', title: '高级前端工程师' },
    stage: { value: 'interview_2', label: '二面', confidence: 0.92 },
    round: { value: 'second', label: '二面', confidence: 0.94 },
    result: null,
    scheduled_at: {
      timezone: 'Asia/Shanghai', raw_text: '明天下午三点', normalized_date: day(1), normalized_time: '15:00',
      normalized_datetime: `${day(1)}T15:00:00+08:00`, precision: 'date_time', resolution: 'resolved', confidence: 0.93,
    },
    evaluation: null,
    issues: [],
    tasks: [],
    summary: '林嘉树 · 高级前端工程师 二面',
  },
  {
    key: 'evaluation_pass',
    label: '面试评价 · 通过',
    desc: '高梓宁 · 算法工程师',
    tags: ['面评', '建议进入 HR 面'],
    content: '高梓宁二面通过，技术基础扎实，项目讲得清楚，沟通略偏内向，建议推进下一轮。面评：综合评价 4.2/5，专业技能 4.5/5，项目深度 4/5，沟通协作 3.5/5',
    chat: '招聘-算法',
    chat_id: 'wr_group_algo',
    source: 'wecom_group',
    sender: '李耕',
    candidate: { id: 'C-0995', name: '高梓宁' },
    job: { id: 'J-ALGO', title: '算法工程师' },
    stage: { value: 'interview_2', label: '二面', confidence: 0.92 },
    round: { value: 'second', label: '二面', confidence: 0.94 },
    result: { value: 'passed', label: '通过', confidence: 0.92 },
    scheduled_at: null,
    evaluation: {
      summary: '技术基础扎实，项目表达清楚；沟通略偏内向，建议进入 HR 面继续观察。',
      raw_comment: '技术基础扎实，项目讲得清楚，沟通略偏内向，建议进入 HR 面。',
      recommendation: 'recommend',
      overall_rating: 4.2,
      interviewer_name: '李耕',
      dimensions: [
        { name: '专业技能', score: 4.5, note: '算法与工程基础扎实' },
        { name: '项目深度', score: 4, note: '能讲清指标与取舍' },
        { name: '沟通协作', score: 3.5, note: '表达偏内向，需 HR 面观察' },
      ],
      strengths: ['技术基础扎实', '项目链路完整'],
      risks: ['沟通偏内向', '跨团队协作经验待确认'],
    },
    issues: [],
    tasks: [],
    summary: '高梓宁 · 算法工程师 二面通过',
  },
  {
    key: 'evaluation_fail',
    label: '面试评价 · 未通过',
    desc: '钟云舒 · 高级前端工程师',
    tags: ['面评', '不建议推进'],
    content: '钟云舒一面未通过，前端基础还可以，但项目深度和工程化经验不足，建议暂不推进。面评：技术基础 3/5，项目深度 2.5/5，沟通 3.5/5',
    chat: '招聘-前端',
    chat_id: 'wr_group_fe',
    source: 'wecom_group',
    sender: '王臻',
    candidate: { id: 'C-2023', name: '钟云舒' },
    job: { id: 'J-FE', title: '高级前端工程师' },
    stage: { value: 'interview_1', label: '一面', confidence: 0.9 },
    round: { value: 'first', label: '一面', confidence: 0.94 },
    result: { value: 'failed', label: '未通过', confidence: 0.9 },
    scheduled_at: null,
    evaluation: {
      summary: '基础能力尚可，但项目复杂度与工程化经验不足，暂不建议推进。',
      raw_comment: '前端基础还可以，但项目深度和工程化经验不足，建议暂不推进。',
      recommendation: 'not_recommend',
      overall_rating: 3,
      interviewer_name: '王臻',
      dimensions: [
        { name: '技术基础', score: 3, note: '常规前端知识可用' },
        { name: '项目深度', score: 2.5, note: '复杂项目经历不足' },
        { name: '沟通表达', score: 3.5, note: '表达清楚，但追问深度有限' },
      ],
      strengths: ['基础前端知识完整'],
      risks: ['复杂项目经验不足', '工程化体系经验偏少'],
    },
    issues: [],
    tasks: [],
    summary: '钟云舒 · 高级前端工程师 一面未通过',
  },
  {
    key: 'offer_pending',
    label: 'Offer 待确认',
    desc: '苏晓棠 · 产品经理',
    tags: ['Offer', '薪资待确认'],
    content: '苏晓棠 offer 已发，base 上海，薪资还在确认，最晚周五回复',
    chat: '招聘-产品',
    chat_id: 'wr_group_pm',
    source: 'wecom_direct',
    sender: '李耕',
    candidate: { id: 'C-1130', name: '苏晓棠' },
    job: { id: 'J-PM', title: '产品经理' },
    stage: { value: 'offer', label: 'Offer', confidence: 0.91 },
    round: { value: 'hr', label: 'HR 面', confidence: 0.8 },
    result: null,
    scheduled_at: null,
    evaluation: null,
    issues: [{ field: 'offer_salary', message: '薪资方案未确认，等待候选人回复' }],
    tasks: [{ task_type: 'missing_info', field_name: 'offer_salary', reason: 'Offer 已发出，但薪资方案未确认，需要 HR 补录' }],
    summary: '苏晓棠 · 产品经理 Offer',
  },
  {
    key: 'missing_info',
    label: '信息缺失',
    desc: '陈星澜 · 数据分析师',
    tags: ['待跟进', '时间未定'],
    content: '陈星澜一面那边说下周再约，具体时间还没定，面试官也没确认',
    chat: '招聘-数据',
    chat_id: 'wr_group_da',
    source: 'wecom_direct',
    sender: '王臻',
    candidate: { id: 'C-0871', name: '陈星澜' },
    job: { id: 'J-DA', title: '数据分析师' },
    stage: { value: 'interview_1', label: '一面', confidence: 0.87 },
    round: { value: 'first', label: '一面', confidence: 0.9 },
    result: null,
    scheduled_at: {
      timezone: 'Asia/Shanghai', raw_text: '下周再约', normalized_date: null, normalized_time: null,
      precision: 'unknown', resolution: 'ambiguous', confidence: 0.4,
    },
    evaluation: null,
    issues: [
      { field: 'interview_scheduled_at', message: '只说了下周，无法确定具体日期' },
      { field: 'interviewer_name', message: '面试官未确认' },
    ],
    tasks: [
      { task_type: 'missing_info', field_name: 'interview_scheduled_at', reason: '原文只说“下周再约”，未给出可落库日期' },
      { task_type: 'missing_info', field_name: 'interviewer_name', reason: '未提及面试官，需要 HR 补充' },
    ],
    summary: '陈星澜 · 数据分析师 一面待定',
  },
  {
    key: 'conflict',
    label: '面试结论冲突',
    desc: '张知远 · 两位面试官意见不一致',
    tags: ['待跟进', '结果冲突'],
    content: '张知远二面，王臻觉得通过，李耕觉得不通过，两人意见不一致，先别写入台账',
    chat: '招聘-前端',
    chat_id: 'wr_group_fe',
    source: 'wecom_group',
    sender: '王臻',
    candidate: { id: 'C-2049', name: '张知远' },
    job: { id: 'J-FE', title: '高级前端工程师' },
    stage: { value: 'interview_2', label: '二面', confidence: 0.9 },
    round: { value: 'second', label: '二面', confidence: 0.94 },
    result: null,
    scheduled_at: null,
    evaluation: null,
    issues: [{ field: 'interview_result', message: '两位面试官结论互斥：通过 / 不通过' }],
    tasks: [{ task_type: 'conflict', field_name: 'interview_result', reason: '同轮次两位面试官结论互斥，需要人工裁决', ai_value: '通过 / 不通过', system_value: '未写入', conflict_type: 'stage_result' }],
    summary: '张知远 · 高级前端工程师 二面结论冲突',
  },
  {
    key: 'referral',
    label: '内推新候选人',
    desc: '周子墨 · 前端方向',
    tags: ['新候选人', '简历待上传'],
    content: '内推一位前端，新增候选人周子墨，8 年经验，目前在看出海业务机会，简历稍后发你',
    chat: '招聘-前端',
    chat_id: 'wr_group_fe',
    source: 'wecom_group',
    sender: '张薇',
    candidate: { id: null, name: '周子墨' },
    job: { id: 'J-FE', title: '高级前端工程师' },
    stage: { value: 'resume_screen', label: '简历筛选', confidence: 0.86 },
    round: null,
    result: null,
    scheduled_at: null,
    evaluation: null,
    issues: [{ field: 'resume', message: '简历尚未上传，需要补充' }],
    tasks: [{ task_type: 'missing_info', field_name: 'resume', reason: '内推消息只有基本信息，简历附件未到' }],
    summary: '周子墨 · 高级前端工程师 内推',
  },
]

export const SIM_SCENARIO_BY_KEY = Object.fromEntries(SIM_SCENARIOS.map((s) => [s.key, s]))
export const simScenarioDate = today
