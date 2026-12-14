const BASE = '/api'
const DEMO = import.meta.env.VITE_DEMO === '1'

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE'

const loadDemo = () => import('./demoApi')

async function request<T = any>(path: string, method: Method = 'GET', body?: unknown): Promise<T> {
  if (DEMO) {
    const demo = await loadDemo()
    return demo.demoRequest(path, method, body) as Promise<T>
  }
  const res = await fetch(BASE + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  let data: any = null
  try { data = text ? JSON.parse(text) : null } catch { data = { raw: text } }
  if (!res.ok) {
    throw new Error(data?.error || `请求失败（${res.status}）`)
  }
  return data as T
}

export const http = {
  get: <T = any>(path: string) => request<T>(path, 'GET'),
  post: <T = any>(path: string, body?: unknown) => request<T>(path, 'POST', body),
  patch: <T = any>(path: string, body?: unknown) => request<T>(path, 'PATCH', body),
}

export const qs = (params: Record<string, string | number | null | undefined>) => {
  const sp = new URLSearchParams()
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '' && v !== 'all') sp.set(k, String(v))
  })
  const s = sp.toString()
  return s ? `?${s}` : ''
}

export const fmtTime = (iso?: string | null, withDate = true) => {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const p = (n: number) => String(n).padStart(2, '0')
  const md = `${p(d.getMonth() + 1)}-${p(d.getDate())}`
  const hm = `${p(d.getHours())}:${p(d.getMinutes())}`
  return withDate ? `${md} ${hm}` : hm
}

export const fmtDate = (iso?: string | null) => {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export const go = (path: string) => { window.location.hash = path.startsWith('#') ? path : `#${path}` }

export const scoreClass = (score?: number | null) => score == null ? 'e' : score >= 80 ? 'f' : score >= 60 ? 'h' : 'e'

export async function downloadCsv(sheet: string) {
  if (DEMO) {
    const { demoExportCsv } = await loadDemo()
    const blob = new Blob([demoExportCsv(sheet)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `recruitai-${sheet}.csv`
    a.click()
    URL.revokeObjectURL(url)
    return
  }
  window.open(`/api/tencent-doc/export?sheet=${sheet}`, '_blank')
}
