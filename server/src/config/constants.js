// 单一事实来源：枚举、标签、时间精度（PRD 3.8 / 5.6）
// Schema 枚举、/api/meta 前端字典、测试断言都从这里取。

export const ENUMS = {
  job_status: ['recruiting', 'paused', 'closed'],
  application_status: ['active', 'rejected', 'withdrawn', 'hired'],
  stage: [
    'not_mentioned', 'resume_screen', 'phone_screen', 'written_test',
    'interview_1', 'interview_2', 'interview_3', 'hr_interview',
    'offer', 'onboarding', 'hired', 'other', 'unknown',
  ],
  candidate_status: ['active', 'offer', 'hired', 'rejected', 'withdrawn', 'paused', 'unknown'],
  interview_round: ['first', 'second', 'third', 'hr', 'technical', 'business', 'other', 'unknown'],
  interview_result: ['passed', 'failed', 'pending', 'on_hold', 'cancelled', 'not_mentioned', 'unknown'],
  recommendation: ['strong_recommend', 'recommend', 'hold', 'not_recommend', 'unknown'],
  event_type: [
    'stage_changed', 'interview_result_recorded', 'interview_scheduled',
    'interview_completed', 'interview_cancelled', 'offer_updated', 'hired',
    'rejected', 'withdrawn', 'follow_up_created', 'other',
  ],
  time_purpose: ['event_occurred_at', 'interview_scheduled_at', 'follow_up_due_at', 'offer_deadline', 'other'],
  time_precision: ['date_time', 'date_only', 'time_only', 'day_period', 'unknown'],
  time_resolution: ['resolved', 'partial', 'ambiguous', 'unresolved'],
  match_status: ['matched', 'partial', 'not_found', 'not_met', 'unknown'],
  message_source: ['wecom_direct', 'wecom_group', 'manual', 'doc_import'],
  evaluation_source: ['wecom_direct', 'wecom_group', 'manual'],
  ingest_status: ['parsing', 'review', 'done', 'failed', 'ignored'],
  task_type: ['field_review', 'missing_info', 'conflict', 'doc_diff'],
  task_source: ['inbox_msg', 'doc_sync'],
  resolution_way: [
    'accept_system', 'accept_doc', 'merge', 'accept', 'reject', 'confirm_write',
    'batch', 'draft_created', 'ignored', 'rollback',
  ],
  conflict_type: ['stage_result', 'ownership', 'new_row', 'deleted_row', 'field_backfill', 'locked_field'],
  interview_status: ['scheduled', 'completed', 'cancelled'],
  evaluation_review_status: ['pending', 'confirmed', 'rejected'],
  resume_status: ['not_uploaded', 'pending', 'parsed', 'failed'],
  doc_sheet: ['jobs', 'candidates', 'applications', 'events', 'evaluations', 'tasks'],
}

export const LABELS = {
  job_status: { recruiting: '招聘中', paused: '暂停', closed: '已关闭' },
  application_status: { active: '进行中', rejected: '已拒绝', withdrawn: '已撤回', hired: '已入职' },
  stage: {
    not_mentioned: '未提及', resume_screen: '简历筛选', phone_screen: '电话初筛',
    written_test: '笔试', interview_1: '一面', interview_2: '二面', interview_3: '三面',
    hr_interview: 'HR 面', offer: 'Offer', onboarding: '待入职', hired: '已入职',
    other: '其他阶段', unknown: '未知',
  },
  interview_round: {
    first: '一面', second: '二面', third: '三面', hr: 'HR 面',
    technical: '技术面', business: '业务面', other: '其他', unknown: '未知',
  },
  interview_result: {
    passed: '通过', failed: '未通过', pending: '待定', on_hold: '暂缓',
    cancelled: '已取消', not_mentioned: '未提及', unknown: '未知',
  },
  recommendation: {
    strong_recommend: '强烈建议', recommend: '建议进入', hold: '待定',
    not_recommend: '不建议', unknown: '未知',
  },
  event_type: {
    stage_changed: '阶段变更', interview_result_recorded: '面试结果',
    interview_scheduled: '面试安排', interview_completed: '面试完成',
    interview_cancelled: '安排取消', offer_updated: 'Offer 更新', hired: '已入职',
    rejected: '淘汰', withdrawn: '撤回', follow_up_created: '生成跟进', other: '其他',
  },
  ingest_status: { parsing: '解析中', review: '待确认', done: '已写入', failed: '失败', ignored: '已忽略' },
  task_type: { field_review: '字段值', missing_info: '信息缺失', conflict: '结果冲突', doc_diff: '文档差异' },
  message_source: { wecom_direct: '单聊', wecom_group: '群聊', manual: '手动录入', doc_import: '导入' },
  evaluation_source: { wecom_direct: '单聊', wecom_group: '群聊', manual: '手动录入' },
  conflict_type: {
    stage_result: '阶段与结果', ownership: '岗位归属', new_row: '文档新增行',
    deleted_row: '文档删除行', field_backfill: '可补全字段', locked_field: '禁止文档改写',
  },
  interview_status: { scheduled: '已安排', completed: '已完成', cancelled: '已取消' },
  evaluation_review_status: { pending: '待确认', confirmed: '已确认', rejected: '已驳回' },
  match_status: { matched: '匹配', partial: '部分匹配', not_found: '简历未提及', not_met: '不满足', unknown: '无法判断' },
  resume_status: { not_uploaded: '未上传', pending: '待解析', parsed: '已解析', failed: '解析失败' },
  doc_sheet: {
    jobs: '岗位需求表', candidates: '候选人总表', applications: '候选人岗位申请表',
    events: '招聘事件记录', evaluations: '面试评价记录', tasks: '待办事项',
  },
}

export const TIME_ENUMS = {
  purpose: ENUMS.time_purpose,
  precision: ENUMS.time_precision,
  resolution: ENUMS.time_resolution,
}

export const STAGE_ORDER = [
  'resume_screen', 'phone_screen', 'written_test', 'interview_1',
  'interview_2', 'interview_3', 'hr_interview', 'offer', 'onboarding', 'hired',
]

// 阶段语义色：灰 / 蓝 / 琥珀 / 绿 / 红（PRD 8.1.4）
export function stageTone(stage) {
  if (['offer'].includes(stage)) return 'offer'
  if (['onboarding', 'hired'].includes(stage)) return 'hired'
  if (['interview_1', 'interview_2', 'interview_3', 'hr_interview', 'phone_screen', 'written_test'].includes(stage)) return 'interview'
  if (['resume_screen'].includes(stage)) return 'screen'
  return 'screen'
}

export const ROLE = { id: 'u_zhou', name: '周敏', role: 'HR', canEdit: true }

export const SHEET_DEFS = [
  {
    key: 'jobs', name: '岗位需求表', pk: 'job_id',
    fields: ['岗位名称', '部门', '招聘负责人', '用人经理', '招聘人数', '状态', 'JD 版本', '必备技能'],
  },
  {
    key: 'candidates', name: '候选人总表', pk: 'candidate_id',
    fields: ['姓名', '手机号（脱敏）', '邮箱', '当前公司', '来源', '归属 HR', '简历链接'],
  },
  {
    key: 'applications', name: '候选人岗位申请表', pk: 'application_id',
    fields: ['候选人', '岗位', '匹配度', 'JD 版本', '简历版本', '当前阶段', '状态', '最近更新'],
  },
  {
    key: 'events', name: '招聘事件记录', pk: 'event_id',
    fields: ['候选人', '岗位', '事件类型', '轮次', '结果', '发生时间', '证据'],
  },
  {
    key: 'evaluations', name: '面试评价记录', pk: 'evaluation_id',
    fields: ['候选人', '岗位', '轮次', '面试官', '综合评价', '建议', '评价时间', '状态'],
  },
  {
    key: 'tasks', name: '待办事项', pk: 'task_id',
    fields: ['对象', '字段', '类型', 'AI 建议值', '状态', 'SLA', '责任人'],
  },
]
