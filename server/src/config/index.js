import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { ENUMS, TIME_ENUMS, STAGE_ORDER } from './constants.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, name), 'utf8'))
}

export const DEFAULT_SCORING = readJson('scoring.json')
export const DEFAULT_THRESHOLDS = readJson('thresholds.json')
export const STAGE_RULES = readJson('stage_rules.json')

export const SCHEMA_VERSION = 'v1.5'
export const DICTIONARY_VERSION = 'dict-1.5'
export const PROMPT_VERSION = 'pt-1.5'

export function shortHash(value) {
  return crypto.createHash('sha1').update(JSON.stringify(value)).digest('hex').slice(0, 8)
}

export function ruleVersion(scoring) {
  return `R${shortHash(scoring)}`
}

// 启动一致性自检（CFG-003）：不一致直接 fail fast
export function selfCheck() {
  const problems = []
  const weights = DEFAULT_SCORING.dimensions.map((d) => d.weight)
  const sum = weights.reduce((a, b) => a + b, 0)
  if (Math.abs(sum - 1) > 1e-6) problems.push(`匹配权重合计 ${sum} ≠ 100%`)
  for (const stage of STAGE_ORDER) {
    if (!ENUMS.stage.includes(stage)) problems.push(`阶段 ${stage} 不在 ENUMS.stage`)
    if (!STAGE_RULES.allowed[stage]) problems.push(`阶段 ${stage} 缺少流转规则`)
  }
  const statuses = Object.keys(DEFAULT_SCORING.status_points)
  for (const s of statuses) {
    if (!ENUMS.match_status.includes(s)) problems.push(`匹配状态 ${s} 不在 ENUMS.match_status`)
  }
  ;['interview_completed', 'interview_cancelled'].forEach((e) => {
    if (!ENUMS.event_type.includes(e)) problems.push(`事件类型 ${e} 未登记`)
  })
  if (problems.length) {
    const msg = `[启动自检失败] ${problems.join('；')}`
    console.error(msg)
    throw new Error(msg)
  }
  return true
}

export function meta() {
  return {
    enums: ENUMS,
    timeEnums: TIME_ENUMS,
    labels: null, // 由 api/meta 注入 LABELS，避免循环依赖
    stageOrder: STAGE_ORDER,
    scoring: DEFAULT_SCORING,
    thresholds: DEFAULT_THRESHOLDS,
    versions: {
      schema_version: SCHEMA_VERSION,
      dictionary_version: DICTIONARY_VERSION,
      prompt_version: PROMPT_VERSION,
      default_rule_config_version: ruleVersion(DEFAULT_SCORING),
    },
  }
}
