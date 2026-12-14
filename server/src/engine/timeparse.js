// 招聘时间归一化（PRD 4.9）：锚点优先取消息 sent_at；只识别到时段时禁止补时刻。
const TZ = 'Asia/Shanghai'
const WEEKDAYS = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 }

const pad = (n) => String(n).padStart(2, '0')
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

function offsetDate(base, days) {
  const d = new Date(base.getTime())
  d.setDate(d.getDate() + days)
  return d
}

function startOfWeek(base) {
  const d = new Date(base.getTime())
  const day = d.getDay() === 0 ? 7 : d.getDay()
  return offsetDate(d, 1 - day)
}

const CN_DIGITS = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }

function cnNum(token) {
  const t = String(token || '').replace(/\s/g, '')
  if (!t) return null
  if (/^\d+$/.test(t)) return Number(t)
  if (t === '十') return 10
  if (t.includes('十')) {
    const [a, b] = t.split('十')
    const tens = a ? CN_DIGITS[a] : 1
    const ones = b ? CN_DIGITS[b] : 0
    if (tens == null || ones == null) return null
    return tens * 10 + ones
  }
  return CN_DIGITS[t] ?? null
}

function to24Hour(hour, period) {
  let h = hour
  if (period === 'afternoon' || period === 'evening') {
    if (h < 12) h += 12
    else if (h === 12 && period === 'evening') h = 0
  } else if (period === 'noon' && h < 11) {
    h += 12
  } else if (period === 'early_morning' && h === 12) {
    h = 0
  }
  return ((h % 24) + 24) % 24
}

function parseClock(text, period) {
  let m = text.match(/(\d{1,2})[:：](\d{2})/)
  if (m) {
    return { time: `${pad(to24Hour(Number(m[1]), period))}:${m[2]}`, matched: m[0], precision: 'date_time' }
  }
  m = text.match(/(\d{1,2}|[零一二两三四五六七八九十]{1,3})\s*点\s*(半|一刻|三刻|(?:\d{1,2}|[零一二两三四五六七八九十]{1,3})\s*分)?/)
  if (m) {
    const hour = cnNum(m[1])
    if (hour == null) return null
    let minute = 0
    if (m[2] === '半') minute = 30
    else if (m[2] === '一刻') minute = 15
    else if (m[2] === '三刻') minute = 45
    else if (m[2]) {
      const mm = cnNum(m[2].replace(/分/g, ''))
      if (mm != null) minute = mm
    }
    return { time: `${pad(to24Hour(hour, period))}:${pad(minute)}`, matched: m[0], precision: 'date_time' }
  }
  return null
}

const PERIODS = [
  ['凌晨', 'early_morning'],
  ['早上', 'morning'],
  ['上午', 'morning'],
  ['中午', 'noon'],
  ['下午', 'afternoon'],
  ['傍晚', 'evening'],
  ['晚上', 'evening'],
  ['今晚', 'evening'],
]

export function parseTime(text, anchorISO) {
  const anchor = anchorISO ? new Date(anchorISO) : new Date()
  const raw = (text || '').trim()
  const base = {
    timezone: TZ,
    raw_text: raw,
    normalized_date: null,
    normalized_time: null,
    normalized_datetime: null,
    day_period: null,
    precision: 'unknown',
    resolution: 'unresolved',
    assumption: null,
    confidence: 0.35,
  }
  if (!raw) return base

  // 明确无法归一化
  if (/月底|近期|待定|再议|另行通知|不限|抽空|有时间/.test(raw) && !/\d/.test(raw)) {
    return { ...base, resolution: 'ambiguous', precision: 'unknown', confidence: 0.32 }
  }

  let date = null
  let dateMatched = ''
  let m

  if ((m = raw.match(/(20\d{2})[年\-/.](\d{1,2})[月\-/.](\d{1,2})/))) {
    date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    dateMatched = m[0]
  } else if ((m = raw.match(/(\d{1,2})月(\d{1,2})[日号]/))) {
    date = new Date(anchor.getFullYear(), Number(m[1]) - 1, Number(m[2]))
    if (date < offsetDate(anchor, -180)) date.setFullYear(date.getFullYear() + 1)
    dateMatched = m[0]
  } else if ((m = raw.match(/(今天|今日|明天|明日|后天|大后天|昨天|昨日|前天)/))) {
    const offsets = { 今天: 0, 今日: 0, 明天: 1, 明日: 1, 后天: 2, 大后天: 3, 昨天: -1, 昨日: -1, 前天: -2 }
    date = offsetDate(anchor, offsets[m[1]])
    dateMatched = m[1]
  } else if ((m = raw.match(/(下下|下|这|本)?\s*(?:周|星期|礼拜)\s*([一二三四五六日天])/))) {
    const weekOffset = m[1] === '下下' ? 2 : m[1] === '下' ? 1 : 0
    const target = WEEKDAYS[m[2]]
    const monday = startOfWeek(anchor)
    date = offsetDate(monday, weekOffset * 7 + target - 1)
    if (!m[1] && date < offsetDate(anchor, -1)) date = offsetDate(date, 7)
    dateMatched = m[0]
  }

  let period = null
  let periodMatched = ''
  for (const [word, value] of PERIODS) {
    if (raw.includes(word)) { period = value; periodMatched = word; break }
  }

  const clock = parseClock(raw, period)
  // 单独出现的「周四」等星期词也识别
  if (!date && (m = raw.match(/(?:周|星期|礼拜)([一二三四五六日天])/))) {
    const target = WEEKDAYS[m[1]]
    const monday = startOfWeek(anchor)
    date = offsetDate(monday, target - 1)
    if (date < offsetDate(anchor, -1)) date = offsetDate(date, 7)
    dateMatched = m[0]
  }

  if (!date && (period || clock)) {
    // 只有时段 / 时刻，没有日期：不补日期
    return {
      ...base,
      day_period: period,
      normalized_time: clock ? clock.time : null,
      precision: clock ? 'time_only' : 'day_period',
      resolution: 'partial',
      confidence: clock ? 0.55 : 0.45,
      raw_text: raw,
    }
  }
  if (!date) return { ...base, confidence: /面试|安排|约/.test(raw) ? 0.3 : 0.35 }

  const dateStr = ymd(date)
  if (clock) {
    return {
      ...base,
      normalized_date: dateStr,
      normalized_time: clock.time,
      normalized_datetime: `${dateStr}T${clock.time}:00+08:00`,
      day_period: period,
      precision: 'date_time',
      resolution: 'resolved',
      confidence: 0.95,
      assumption: dateMatched ? `日期取自「${dateMatched}」，时刻取自「${clock.matched}」` : null,
    }
  }
  if (period) {
    return {
      ...base,
      normalized_date: dateStr,
      day_period: period,
      precision: 'day_period',
      resolution: 'partial',
      confidence: 0.64,
      assumption: `只识别到「${periodMatched}」，未补具体时刻`,
    }
  }
  return {
    ...base,
    normalized_date: dateStr,
    precision: 'date_only',
    resolution: 'partial',
    confidence: 0.86,
    assumption: `只识别到日期「${dateMatched}」，未提时刻`,
  }
}

export const TIME_HELPERS = { ymd, offsetDate }
