// 可选真实模型适配器：配置 LLM_API_KEY 后走 OpenAI 兼容接口，失败自动回退规则引擎。
// 未配置时完全本地运行，界面上会明确标注「本地演示引擎」，不伪装成大模型。
import { extractDraft } from './parse.js'

export function providerInfo() {
  return {
    provider: llmAvailable() ? 'openai-compatible' : 'local-rule-engine',
    model: process.env.LLM_MODEL || (llmAvailable() ? 'deepseek-chat' : 'recruitai-rule-v1'),
    label: llmAvailable() ? '真实大模型' : '本地演示引擎',
    configured: llmAvailable(),
  }
}

export function llmAvailable() {
  return !!(process.env.LLM_API_KEY && process.env.LLM_BASE_URL)
}

const SYSTEM_PROMPT = `你是招聘协同系统的结构化抽取器。只输出 JSON，不要输出解释。
字段：candidate_name, job_title, stage(枚举 resume_screen/phone_screen/written_test/interview_1/interview_2/interview_3/hr_interview/offer/onboarding/hired/other/unknown), round(first/second/third/hr/technical/business/unknown), result(passed/failed/pending/on_hold/cancelled/not_mentioned/unknown), scheduled_date(YYYY-MM-DD|null), scheduled_time(HH:mm|null), scheduled_raw, evaluation{interviewer_name, overall_comment, strengths[], improvement_areas[], recommendation(strong_recommend/recommend/hold/not_recommend/unknown)}, evidence。
规则：不得编造原文没有的信息；时间缺失写 null；原文只给时段时 scheduled_time 必须为 null。`

export async function llmExtract(message) {
  const base = extractDraft(message)
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 12_000)
    const res = await fetch(`${process.env.LLM_BASE_URL.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${process.env.LLM_API_KEY}`,
      },
      body: JSON.stringify({
        model: process.env.LLM_MODEL || 'deepseek-chat',
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: `消息时间：${message.sent_at}\n群名：${message.chat_name || ''}\n发送人：${message.sender || ''}\n内容：${message.content}` },
        ],
      }),
    })
    clearTimeout(timer)
    if (!res.ok) throw new Error(`LLM ${res.status}`)
    const data = await res.json()
    const parsed = JSON.parse(data.choices?.[0]?.message?.content || '{}')
    const merged = { ...base }
    if (parsed.candidate_name) merged.candidate = { ...(base.candidate || {}), name: parsed.candidate_name, confidence: 0.97, evidence: '模型抽取' }
    if (parsed.stage && parsed.stage !== 'unknown') merged.stage = { value: parsed.stage, label: parsed.stage, confidence: 0.95 }
    if (parsed.round && parsed.round !== 'unknown') merged.round = { value: parsed.round, label: parsed.round, confidence: 0.95 }
    if (parsed.result && parsed.result !== 'not_mentioned') merged.result = { value: parsed.result, label: parsed.result, confidence: 0.95 }
    if (parsed.scheduled_date) {
      merged.scheduled_at = {
        ...(base.scheduled_at || {}),
        normalized_date: parsed.scheduled_date,
        normalized_time: parsed.scheduled_time || null,
        normalized_datetime: parsed.scheduled_time ? `${parsed.scheduled_date}T${parsed.scheduled_time}:00+08:00` : null,
        precision: parsed.scheduled_time ? 'date_time' : 'date_only',
        resolution: parsed.scheduled_time ? 'resolved' : 'partial',
        raw_text: parsed.scheduled_raw || base.scheduled_at?.raw_text,
        confidence: parsed.scheduled_time ? 0.96 : 0.8,
      }
    }
    if (parsed.evaluation) merged.evaluation = { ...(base.evaluation || {}), ...parsed.evaluation, confidence: 0.92 }
    merged.parse_engine = 'llm'
    merged.needs_review = merged.needs_review && !(parsed.candidate_name && parsed.stage)
    return merged
  } catch {
    return { ...base, warnings: [...(base.warnings || []), '大模型调用失败，已回退本地引擎'] }
  }
}
