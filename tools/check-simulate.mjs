import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const PORT = 9338
const TARGET = process.env.DEMO_URL || 'http://127.0.0.1:8899/'
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-sim-'))
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--window-size=1440,960', 'about:blank'], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function version() { for (let i = 0; i < 40; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) return r.json() } catch {} await sleep(250) } throw new Error('chrome not ready') }
let seq = 0; const pending = new Map(); let ws
function send(method, params = {}) { const id = ++seq; ws.send(JSON.stringify({ id, method, params })); return new Promise((resolve, reject) => pending.set(id, { resolve, reject })) }
async function evaluate(expression) { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value }
async function waitFor(fn, ms = 8000) { for (let i = 0; i < ms / 100; i++) { if (await evaluate(fn)) return true; await sleep(100) } return false }
async function shot(name) { const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join('shots', name), Buffer.from(r.data, 'base64')) }
async function clickText(text, scope = 'button') { return evaluate(`(()=>{const el=[...document.querySelectorAll(${JSON.stringify(scope)})].find(x=>x.textContent.includes(${JSON.stringify(text)})); if(!el)return false; el.click(); return true})()`) }
const out = {}
try {
  await version()
  const created = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${TARGET}%23/dashboard`, { method: 'PUT' })).json()
  ws = new WebSocket(created.webSocketDebuggerUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
  ws.onmessage = (ev) => { const msg = JSON.parse(ev.data); if (msg.id && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result) } }
  await send('Page.enable'); await send('Runtime.enable')
  out.loaded = await waitFor(`document.body.innerText.includes('招聘工作台')`, 15000)
  out.openPicker = await clickText('模拟收到消息')
  out.pickerShown = await waitFor(`document.body.innerText.includes('模拟收到招聘消息')`, 5000)
  out.scenarioCount = await evaluate(`document.querySelectorAll('.simcard').length`)
  out.labels = await evaluate(`[...document.querySelectorAll('.simcard')].map(x=>x.querySelector('b')?.textContent || '')`)
  await shot('simulate-picker.png')

  out.pickEval = await evaluate(`(()=>{const el=[...document.querySelectorAll('.simcard')].find(x=>x.textContent.includes('面试评价 · 通过')); if(!el)return false; el.click(); return true})()`)
  out.toInbox = await waitFor(`location.hash.includes('/inbox')`, 6000)
  out.toast = await waitFor(`document.body.innerText.includes('已模拟：面试评价 · 通过')`, 6000)
  out.inboxLoaded = await waitFor(`document.body.innerText.includes('消息收件箱')`, 6000)
  out.hasEvalRow = await waitFor(`document.body.innerText.includes('高梓宁') && document.body.innerText.includes('二面通过')`, 6000)
  out.openRow = await evaluate(`(()=>{const tr=[...document.querySelectorAll('tbody tr')].find(x=>x.textContent.includes('高梓宁') && x.textContent.includes('二面通过')); if(!tr)return false; tr.click(); return true})()`)
  out.drawer = await waitFor(`document.body.innerText.includes('面试评价')`, 5000)
  out.hasRating = await waitFor(`document.body.innerText.includes('评分 4.2/5')`, 3000)
  await waitFor(`document.querySelectorAll('.evaldim').length >= 3`, 3000)
  out.dimensions = await evaluate(`[...document.querySelectorAll('.evaldim')].map(x=>x.innerText.replace(/\\s+/g,' ').trim())`)
  out.hasRecommend = await waitFor(`document.body.innerText.includes('建议：建议进入')`, 3000)
  await shot('simulate-evaluation.png')

  out.confirm = await clickText('确认写入台账')
  out.confirmToast = await waitFor(`document.body.innerText.includes('已写入台账：高梓宁')`, 5000)
} catch (e) { out.error = String(e.stack || e) } finally { try { ws?.close() } catch {}; try { chrome.kill() } catch {}; console.log(JSON.stringify(out, null, 2)) }
