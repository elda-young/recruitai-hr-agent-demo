import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const PORT = 9336
const TARGET = process.env.DEMO_URL || 'http://127.0.0.1:8899/'
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-ingest-'))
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
async function setText(selector, value) {
  return evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)}); if(!el)return false; const setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set; setter.call(el,${JSON.stringify(value)}); el.dispatchEvent(new Event('input',{bubbles:true})); return true})()`)
}
async function clickText(text) {
  return evaluate(`(()=>{const el=[...document.querySelectorAll('button')].find(x=>x.textContent.trim().includes(${JSON.stringify(text)})); if(!el)return false; el.click(); return true})()`)
}
const out = {}
try {
  await version()
  const created = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${TARGET}%23/inbox`, { method: 'PUT' })).json()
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
  await waitFor(`document.body.innerText.includes('消息收件箱')`, 15000)
  await waitFor(`[...document.querySelectorAll('button')].some(b=>b.textContent.includes('手动录入'))`, 15000)
  await waitFor(`document.querySelectorAll('tbody tr').length > 0`, 15000)
  await sleep(800)
  out.beforeRows = await evaluate(`document.querySelectorAll('tbody tr').length`)

  out.openManual = await clickText('手动录入')
  out.manualModal = await waitFor(`document.body.innerText.includes('手动录入消息')`, 3000)
  await setText('textarea', '高梓宁二面通过，技术不错，沟通再观察，评价稍后补')
  out.submitManual = await clickText('录入并解析')
  out.manualToast = await waitFor(`document.body.innerText.includes('已手动录入并解析')`, 5000)
  out.manualContent = await waitFor(`document.body.innerText.includes('技术不错，沟通再观察')`, 3000)
  await waitFor(`document.querySelectorAll('tbody tr').length >= 7`, 5000)
  out.afterManualRows = await evaluate(`document.querySelectorAll('tbody tr').length`)
  await send('Page.captureScreenshot', { format: 'png' }).then((r) => fs.writeFileSync('shots/inbox-manual-result.png', Buffer.from(r.data, 'base64')))

  out.openImport = await clickText('导入消息')
  out.importModal = await waitFor(`document.body.innerText.includes('批量导入消息')`, 3000)
  await setText('textarea', '陈星澜简历先放着，下周约初面\n苏晓棠 HR 面通过，薪资待确认')
  out.importCount = await evaluate(`document.body.innerText.includes('已识别 2 条')`)
  out.submitImport = await clickText('导入 2 条')
  out.importToast = await waitFor(`document.body.innerText.includes('导入完成：成功 2 条')`, 6000)
  out.importContent = await waitFor(`document.body.innerText.includes('薪资待确认')`, 3000)
  await waitFor(`document.querySelectorAll('tbody tr').length >= 9`, 5000)
  out.afterImportRows = await evaluate(`document.querySelectorAll('tbody tr').length`)
  out.importContent = await waitFor(`document.body.innerText.includes('薪资待确认')`, 3000)
} catch (e) {
  out.error = String(e.stack || e)
} finally {
  try { ws?.close() } catch {}
  try { chrome.kill() } catch {}
  console.log(JSON.stringify(out, null, 2))
}
