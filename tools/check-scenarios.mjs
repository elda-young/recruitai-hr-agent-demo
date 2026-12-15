import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const PORT = 9340
const TARGET = process.env.DEMO_URL || 'http://127.0.0.1:8899/'
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-scenarios-'))
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--window-size=1440,960', 'about:blank'], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function version() { for (let i = 0; i < 40; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) return r.json() } catch {} await sleep(250) } throw new Error('chrome not ready') }
let seq = 0; const pending = new Map(); let ws
function send(method, params = {}) { const id = ++seq; ws.send(JSON.stringify({ id, method, params })); return new Promise((resolve, reject) => pending.set(id, { resolve, reject })) }
async function evaluate(expression) { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value }
async function waitFor(fn, ms = 8000) { for (let i = 0; i < ms / 100; i++) { try { if (await evaluate(fn)) return true } catch {} await sleep(100) } return false }
async function clickText(text, scope = 'button') { return evaluate(`(()=>{const el=[...document.querySelectorAll(${JSON.stringify(scope)})].find(x=>x.textContent.includes(${JSON.stringify(text)})); if(!el)return false; el.click(); return true})()`) }

const cases = [
  { r: 0.0, label: '二面安排', who: '林嘉树', expect: '15:00' },
  { r: 0.2, label: '面试评价 · 通过', who: '高梓宁', expect: '4.2/5' },
  { r: 0.35, label: '面试评价 · 未通过', who: '钟云舒', expect: '3/5' },
  { r: 0.5, label: 'Offer 待确认', who: '苏晓棠', expect: '薪资' },
  { r: 0.62, label: '信息缺失', who: '陈星澜', expect: '待跟进项' },
  { r: 0.75, label: '面试结论冲突', who: '张知远', expect: '冲突' },
  { r: 0.9, label: '内推新候选人', who: '周子墨', expect: '待跟进项' },
]
const out = []
try {
  await version()
  const created = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${TARGET}%23/dashboard`, { method: 'PUT' })).json()
  ws = new WebSocket(created.webSocketDebuggerUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
  ws.onmessage = (ev) => { const msg = JSON.parse(ev.data); if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result) } }
  await send('Page.enable'); await send('Runtime.enable')
  await waitFor(`document.body.innerText.includes('招聘工作台')`, 15000)
  for (const item of cases) {
    const rec = { label: item.label }
    await evaluate(`(()=>{const orig=Math.random;let used=false;Math.random=()=>{if(!used){used=true;return ${item.r}}return orig()}})()`)
    rec.clicked = await clickText('模拟收到消息')
    rec.toast = await waitFor(`document.body.innerText.includes(${JSON.stringify('已模拟：' + item.label)})`, 5000)
    rec.inbox = await waitFor(`document.body.innerText.includes('消息收件箱')`, 5000)
    rec.row = await waitFor(`document.body.innerText.includes(${JSON.stringify(item.who)})`, 5000)
    rec.openRow = await evaluate(`(()=>{const tr=[...document.querySelectorAll('tbody tr')].find(x=>x.textContent.includes(${JSON.stringify(item.who)})); if(!tr)return false; tr.click(); return true})()`)
    rec.drawer = await waitFor(`!!document.querySelector('.drawer')`, 4000)
    rec.expect = await waitFor(`document.body.innerText.includes(${JSON.stringify(item.expect)})`, 3000)
    await evaluate(`(()=>{const b=[...document.querySelectorAll('.drawer button')].find(x=>x.textContent.trim()==='关闭'); if(b)b.click()})()`)
    await waitFor(`!document.querySelector('.drawer')`, 1500)
    out.push(rec)
  }
} catch (e) { out.push({ error: String(e.stack || e) }) } finally { try { ws?.close() } catch {}; try { chrome.kill() } catch {}; console.log(JSON.stringify(out, null, 2)) }
