import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { parseTime } from '../src/engine/timeparse.js'
import { extractDraft } from '../src/engine/parse.js'

const PORT = 8791
const BASE = `http://127.0.0.1:${PORT}/api`
let child

async function waitHealth() {
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`${BASE}/health`)
      if (r.ok) return
    } catch {}
    await new Promise((r) => setTimeout(r, 150))
  }
  throw new Error('API did not start')
}

before(async () => {
  child = spawn(process.execPath, ['server/src/index.js'], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  await waitHealth()
})

after(() => {
  child?.kill()
})

test('中文面试时间归一化：明确日期时刻 resolved', () => {
  const r = parseTime('明天下午三点', '2026-12-15T10:00:00+08:00')
  assert.equal(r.normalized_date, '2026-12-16')
  assert.equal(r.normalized_time, '15:00')
  assert.equal(r.resolution, 'resolved')
  assert.equal(r.confidence, 0.95)
})

test('中文面试时间归一化：只有周四下午不补时刻', () => {
  const r = parseTime('周四下午', '2026-12-15T10:00:00+08:00')
  assert.equal(r.normalized_date, '2026-12-17')
  assert.equal(r.normalized_time, null)
  assert.equal(r.resolution, 'partial')
  assert.equal(r.precision, 'day_period')
})

test('模糊时间不臆造日期', () => {
  const r = parseTime('时间待定', '2026-12-15T10:00:00+08:00')
  assert.equal(r.normalized_date, null)
  assert.equal(r.resolution, 'ambiguous')
})

test('同一消息出现互斥面试结论时进入待跟进，不自动落库', () => {
  const draft = extractDraft({
    content: '张知远二面，王臻觉得通过，李耕觉得不通过，两人意见不一致，先别写入台账',
    chat_name: '招聘-前端',
    sender: '王臻',
    sent_at: '2026-12-15T10:00:00+08:00',
  })
  assert.equal(draft.candidate?.name, '张知远')
  assert.equal(draft.stage?.value, 'interview_2')
  assert.equal(draft.result, null)
  assert.equal(draft.needs_review, true)
  assert.ok(draft.issues.some((i) => i.issue_type === 'value_conflict' && i.field === 'interview_result'))
})

test('面试评价保留当前轮次，建议进入下一轮不会误判为已到 HR 面', () => {
  const draft = extractDraft({
    content: '高梓宁二面通过，技术基础扎实，建议推进下一轮。面评：综合评价 4.2/5，专业技能 4.5/5，项目深度 4/5，沟通协作 3.5/5',
    chat_name: '招聘-算法',
    sender: '李耕',
    sent_at: '2026-12-15T10:00:00+08:00',
  })
  assert.equal(draft.candidate?.name, '高梓宁')
  assert.equal(draft.stage?.value, 'interview_2')
  assert.equal(draft.result?.value, 'passed')
  assert.ok(draft.evaluation)
  assert.equal(draft.evaluation.overall_rating, 4.2)
  assert.equal(draft.evaluation.dimension_notes.length, 3)
  assert.deepEqual(draft.evaluation.dimension_notes.map((d) => d.dimension), ['专业技能', '项目深度', '沟通协作'])
  assert.equal(draft.needs_review, false)
})

test('约面只到下周年份时生成缺失时间待跟进', () => {
  const draft = extractDraft({
    content: '陈星澜一面那边说下周再约，具体时间还没定，面试官也没确认',
    chat_name: '招聘-数据',
    sender: '王臻',
    sent_at: '2026-12-15T10:00:00+08:00',
  })
  assert.equal(draft.stage?.value, 'interview_1')
  const issue = draft.issues.find((i) => i.field === 'interview_scheduled_at')
  assert.ok(issue)
  assert.equal(issue.issue_type, 'missing_value')
  assert.equal(draft.scheduled_at.raw_text, '下周')
})

test('工作台聚合返回 KPI、漏斗与待跟进', async () => {
  const r = await fetch(`${BASE}/dashboard`)
  assert.equal(r.status, 200)
  const d = await r.json()
  assert.ok(d.totals.jobs >= 1)
  assert.ok(d.totals.candidates >= 1)
  assert.ok(Array.isArray(d.funnel))
  assert.ok(d.funnel.length >= 5)
  assert.ok(Array.isArray(d.follow_ups))
  for (let i = 1; i < d.follow_ups.length; i++) {
    assert.ok(Number(d.follow_ups[i - 1].days) >= Number(d.follow_ups[i].days), 'follow_ups should be sorted by days descending')
  }
})

test('候选人列表支持筛选、排序与分页', async () => {
  const r = await fetch(`${BASE}/applications?sort=score&size=5&stage=interview_2`)
  assert.equal(r.status, 200)
  const d = await r.json()
  assert.ok(d.items.length <= 5)
  for (const a of d.items) {
    assert.equal(a.current_stage, 'interview_2')
    assert.ok(a.match_score == null || typeof a.match_score === 'number')
  }
})

test('候选人详情返回可渲染的候选人、申请与标签数组', async () => {
  const list = await (await fetch(`${BASE}/applications?size=1`)).json()
  const id = list.items[0]?.id
  assert.ok(id)
  const r = await fetch(`${BASE}/applications/${id}`)
  assert.equal(r.status, 200)
  const d = await r.json()
  assert.equal(d.application.id, id)
  assert.equal(d.candidate.id, d.application.candidate_id)
  assert.ok(Array.isArray(d.candidate.tags))
  assert.ok(Array.isArray(d.interviews))
  assert.ok(Array.isArray(d.evaluations))
  assert.ok(Array.isArray(d.events))
})

test('收件箱返回消息与待办计数', async () => {
  const r = await fetch(`${BASE}/messages?status=review`)
  assert.equal(r.status, 200)
  const d = await r.json()
  assert.ok(Array.isArray(d.items))
  assert.ok(d.counts.review >= 1)
  assert.ok(d.counts.open_tasks >= 1)
})

test('腾讯文档总览包含六张子表与冲突', async () => {
  const r = await fetch(`${BASE}/tencent-doc/overview`)
  assert.equal(r.status, 200)
  const d = await r.json()
  assert.equal(d.sheets.length, 6)
  assert.ok(Array.isArray(d.conflicts))
  assert.ok(d.doc.name.includes('RecruitAI'))
})

test('设置返回五维权重与集成状态', async () => {
  const r = await fetch(`${BASE}/settings`)
  assert.equal(r.status, 200)
  const d = await r.json()
  assert.equal(d.scoring.dimensions.length, 5)
  const sum = d.scoring.dimensions.reduce((s, x) => s + Number(x.weight), 0)
  assert.ok(Math.abs(sum - 100) < 0.01 || Math.abs(sum - 1) < 0.0001)
  assert.ok(d.integrations.wecom)
})
