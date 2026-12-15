import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const PORT = 9334
const TARGET = process.env.DEMO_URL || 'http://127.0.0.1:8899/'
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-cand-'))
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--window-size=1440,960', 'about:blank',
], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function version() {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) return r.json() } catch {}
    await sleep(250)
  }
  throw new Error('chrome not ready')
}
let seq = 0
const pending = new Map()
let ws
function send(method, params = {}) {
  const id = ++seq
  ws.send(JSON.stringify({ id, method, params }))
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }))
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
  return r.result?.value
}
async function waitFor(fn, ms = 5000) {
  for (let i = 0; i < ms / 100; i++) { if (await evaluate(fn)) return true; await sleep(100) }
  return false
}
const out = {}
try {
  await version()
  const created = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${TARGET}%23/candidates`, { method: 'PUT' })).json()
  ws = new WebSocket(created.webSocketDebuggerUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data)
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id)
      msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result)
    }
  }
  await send('Page.enable'); await send('Runtime.enable')
  await waitFor(`document.querySelectorAll('tbody tr').length > 0`, 15000)
  await sleep(500)
  out.rows = await evaluate(`document.querySelectorAll('tbody tr').length`)
  out.firstName = await evaluate(`document.querySelector('tbody tr td.who-cell')?.firstChild?.textContent?.trim() || ''`)
  out.clicked = await evaluate(`(()=>{const tr=document.querySelector('tbody tr'); if(!tr)return false; tr.click(); return true})()`)
  out.detailShown = await waitFor(`document.body.innerText.includes('综合匹配') && !document.body.innerText.includes('申请不存在')`, 5000)
  out.hash = await evaluate('location.hash')
  out.hasName = await evaluate(`document.body.innerText.includes(${JSON.stringify(out.firstName.split('\n')[0])})`)
  out.hasFive = await evaluate(`document.body.innerText.includes('五维匹配')`)
  out.hasTagsOrBasic = await evaluate(`document.body.innerText.includes('基本信息') && document.body.innerText.includes('归属 HR')`)
  await send('Page.captureScreenshot', { format: 'png' }).then((r) => fs.writeFileSync('shots/candidate-click-fixed.png', Buffer.from(r.data, 'base64')))
} catch (e) {
  out.error = String(e.stack || e)
} finally {
  try { ws?.close() } catch {}
  try { chrome.kill() } catch {}
  console.log(JSON.stringify(out, null, 2))
}
