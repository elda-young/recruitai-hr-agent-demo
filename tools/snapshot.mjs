// 抓取本地完整演示数据，生成静态 Demo 快照（用于公网预览）
import { writeFile } from 'node:fs/promises'

const BASE = process.env.API_BASE || 'http://127.0.0.1:8787/api'
const get = async (p) => {
  const r = await fetch(BASE + p)
  if (!r.ok) throw new Error(`${p} ${r.status}`)
  return r.json()
}
const pool = async (items, n, fn) => {
  const out = []
  let i = 0
  const workers = Array.from({ length: n }, async () => {
    while (i < items.length) {
      const idx = i++
      out[idx] = await fn(items[idx], idx)
    }
  })
  await Promise.all(workers)
  return out
}

const meta = await get('/meta')
const dashboard = await get('/dashboard')
const jobs = (await get('/jobs?status=all')).items
const jobDetails = {}
await pool(jobs, 4, async (j) => { jobDetails[j.id] = await get(`/jobs/${j.id}`) })

const applications = []
for (let page = 1; page <= 5; page++) {
  const d = await get(`/applications?size=100&page=${page}&sort=updated`)
  applications.push(...d.items)
  if (applications.length >= d.total) break
}
const appDetails = {}
await pool(applications, 6, async (a) => { appDetails[a.id] = await get(`/applications/${a.id}`) })

const messages = (await get('/messages?status=all&size=100')).items
const messageDetails = {}
await pool(messages, 4, async (m) => { messageDetails[m.id] = await get(`/messages/${m.id}`) })

const tasks = (await get('/tasks?status=all')).items
const doc = await get('/tencent-doc/overview')
const settings = await get('/settings')

const snapshot = { generated_at: new Date().toISOString(), meta, dashboard, jobs, jobDetails, applications, appDetails, messages, messageDetails, tasks, doc, settings }
await writeFile(new URL('../web/src/demo-data.json', import.meta.url), JSON.stringify(snapshot))
console.log(JSON.stringify({ jobs: jobs.length, applications: applications.length, messages: messages.length, tasks: tasks.length, bytes: JSON.stringify(snapshot).length }, null, 2))
