import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { api } from './api.js'
import { seed } from './seed.js'
import { selfCheck } from './config/index.js'
import { get } from './db.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || 8787)

selfCheck()

const app = express()
app.use(express.json({ limit: '4mb' }))
app.use('/api', api)

const dist = path.resolve(__dirname, '../../web/dist')
if (fs.existsSync(dist)) {
  app.use(express.static(dist))
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next()
    res.sendFile(path.join(dist, 'index.html'))
  })
} else {
  app.get('/', (req, res) => {
    res.type('html').send('<h1>RecruitAI API</h1><p>前端尚未构建。开发模式请运行 <code>npm run dev</code>，或先执行 <code>npm run build</code>。</p>')
  })
}

app.use((err, req, res, next) => {
  console.error(err)
  if (res.headersSent) return next(err)
  res.status(500).json({ error: err.message || '服务器内部错误' })
})

const hasData = (() => {
  try { return get('SELECT COUNT(*) AS n FROM jobs').n > 0 } catch { return false }
})()
if (!hasData) {
  console.log('[RecruitAI] 首次启动，正在初始化演示数据…')
  await seed()
}

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[RecruitAI] http://127.0.0.1:${PORT}`)
})
