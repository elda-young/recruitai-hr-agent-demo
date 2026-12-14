import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const PORT = 9333
const ROOT = path.resolve('shots')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-demo-'))

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--window-size=1440,960', 'about:blank'
], { stdio: 'ignore' })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function version() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`)
      if (r.ok) return await r.json()
    } catch {}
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
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''))
  return r.result?.value
}

async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  fs.writeFileSync(path.join(ROOT, name), Buffer.from(r.data, 'base64'))
  console.log('shot', name)
}

async function waitText(text, ms = 5000) {
  for (let i = 0; i < ms / 100; i++) {
    if (await evaluate(`document.body.innerText.includes(${JSON.stringify(text)})`)) return true
    await sleep(100)
  }
  return false
}

const out = {}
try {
  await version()
  const created = await (await fetch(`http://127.0.0.1:${PORT}/json/new?http://127.0.0.1:8899/%23/dashboard`, { method: 'PUT' })).json()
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
  await sleep(1500)

  out.before = await evaluate(`document.body.innerText.match(/待办\\s*\\/\\s*(\\d+)/)?.[1] || ''`)
  out.navBefore = await evaluate(`[...document.querySelectorAll('aside a')].map(a=>a.textContent.trim()).join('|')`)

  // 1. simulate message
  const clicked = await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('模拟收到消息')); if(b){b.click();return true}return false})()`)
  out.simulateClicked = clicked
  await sleep(1500)
  out.afterSimulateHash = await evaluate('location.hash')
  out.sawNewCandidate = await waitText('周子墨', 4000)
  await shot('flow-1-simulated.png')

  // 2. open the new message row
  const rowClicked = await evaluate(`(()=>{const tr=[...document.querySelectorAll('tr')].find(x=>x.textContent.includes('周子墨')); if(tr){tr.click();return true}return false})()`)
  out.rowClicked = rowClicked
  await sleep(900)
  out.drawerOpen = await waitText('确认写入台账', 3000)
  await shot('flow-2-drawer.png')

  // 3. confirm
  const confirmClicked = await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('确认写入台账')); if(b){b.click();return true}return false})()`)
  out.confirmClicked = confirmClicked
  await sleep(1200)
  out.confirmToast = await waitText('已写入台账', 4000)
  out.drawerClosed = !(await evaluate(`document.body.innerText.includes('确认写入台账')`))
  await shot('flow-3-confirmed.png')

  // 4. sync conflicts
  await evaluate(`location.hash='#/sync'`)
  await sleep(1200)
  out.conflictBefore = await evaluate(`document.body.innerText.match(/冲突处理\\s*(\\d+)/)?.[1] || ''`)
  const resolveClicked = await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='采用文档值'); if(b){b.click();return true}return false})()`)
  out.resolveClicked = resolveClicked
  await sleep(1200)
  out.conflictAfter = await evaluate(`document.body.innerText.match(/冲突处理\\s*(\\d+)/)?.[1] || ''`)
  await shot('flow-4-conflict-resolved.png')

  // 5. settings save score weights
  await evaluate(`location.hash='#/settings'`)
  await sleep(1200)
  const saveScore = await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='保存'); if(b){b.click();return true}return false})()`)
  out.saveScoreClicked = saveScore
  await sleep(900)
  out.settingsToast = await waitText('匹配规则', 1000)
  await shot('flow-5-settings-saved.png')
} catch (e) {
  out.error = String(e.stack || e)
} finally {
  try { ws?.close() } catch {}
  try { chrome.kill() } catch {}
  console.log(JSON.stringify(out, null, 2))
}
