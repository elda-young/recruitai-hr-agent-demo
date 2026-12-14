import { useCallback, useEffect, useMemo, useState } from 'react'
import { http, go, fmtTime } from './api'
import { MetaCtx, useHashRoute } from './context'
import { Loading, Modal, ToastHost, useToast } from './components/ui'
import { SIM_SCENARIOS, type SimScenario } from './demoScenarios'
import Dashboard from './pages/Dashboard'
import Inbox from './pages/Inbox'
import Jobs from './pages/Jobs'
import Candidates from './pages/Candidates'
import Sync from './pages/Sync'
import Settings from './pages/Settings'
import Assistant from './pages/Assistant'

function Shell() {
  const [meta, setMeta] = useState<any>(null)
  const [error, setError] = useState('')
  const [hash, setHash] = useState(window.location.hash)
  const [counts, setCounts] = useState<any>({})
  const [search, setSearch] = useState('')
  const [simulating, setSimulating] = useState(false)
  const [simOpen, setSimOpen] = useState(false)
  const toast = useToast()

  const loadMeta = useCallback(() => {
    http.get('/meta').then(setMeta).catch((e) => setError(e.message))
  }, [])
  const loadCounts = useCallback(() => {
    http.get('/dashboard').then((d) => setCounts(d.totals)).catch(() => {})
  }, [])

  useEffect(() => { loadMeta(); loadCounts() }, [loadMeta, loadCounts])
  useEffect(() => {
    const onHash = () => { setHash(window.location.hash); loadCounts() }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [loadCounts])

  const route = useHashRoute()
  const page = route.segments[0] || 'dashboard'
  const id = route.segments[1]

  const simulate = async (scenario: SimScenario) => {
    setSimulating(true)
    try {
      const r = await http.post('/messages/simulate', { preset: scenario })
      setSimOpen(false)
      toast(`已模拟：${scenario.label}，AI 解析完成`)
      go('/inbox')
      loadCounts()
      window.dispatchEvent(new CustomEvent('recruitai:refresh'))
      void r
    } catch (e: any) {
      toast(e.message)
    } finally {
      setSimulating(false)
    }
  }

  const nav = useMemo(() => ([
    { group: '工作台', items: [{ key: 'dashboard', label: '招聘工作台', path: '/dashboard' }] },
    {
      group: '招聘',
      items: [
        { key: 'inbox', label: '消息收件箱', path: '/inbox', count: counts.pending_tasks || counts.review_messages },
        { key: 'jobs', label: '岗位管理', path: '/jobs' },
        { key: 'candidates', label: '候选人管理', path: '/candidates' },
      ],
    },
    {
      group: '数据',
      items: [
        { key: 'sync', label: '腾讯文档同步', path: '/sync', count: counts.doc_conflicts },
        { key: 'assistant', label: '群内助手', path: '/assistant', p1: true },
      ],
    },
    { group: '系统', items: [{ key: 'settings', label: '系统设置', path: '/settings' }] },
  ]), [counts])

  if (error) return <div className="loading">接口连接失败：{error}<br /><button className="btn mt12" onClick={loadMeta}>重试</button></div>
  if (!meta) return <div className="loading"><i />正在加载 RecruitAI…</div>

  const content = (() => {
    if (page === 'inbox') return <Inbox onChanged={loadCounts} />
    if (page === 'jobs') return <Jobs />
    if (page === 'candidates') return <Candidates id={id} />
    if (page === 'sync') return <Sync onChanged={loadCounts} />
    if (page === 'settings') return <Settings />
    if (page === 'assistant') return <Assistant />
    return <Dashboard />
  })()

  return (
    <MetaCtx.Provider value={meta}>
      <div className="app">
        <header className="top">
          <div className="brand">
            <b>RecruitAI</b>
            <span>招聘协同工作台</span>
          </div>
          <div className="search">
            <span className="tag">⌕</span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && search.trim()) go(`/candidates?q=${encodeURIComponent(search.trim())}`) }}
              placeholder="搜候选人 / 岗位，回车跳转"
              aria-label="全局搜索"
            />
          </div>
          <div className="topright">
            <span className="env"><i />演示数据 · 非真实个人信息</span>
            <button className="btn ghost" onClick={() => setSimOpen(true)} disabled={simulating}>
              {simulating ? '解析中…' : '模拟收到消息'}
            </button>
            <div className="who"><span className="avatar">周</span><b>周敏 · HR</b></div>
          </div>
        </header>

        <aside className="side">
          {nav.map((g) => (
            <div key={g.group}>
              <div className="grp">{g.group}</div>
              {g.items.map((item: any) => (
                <a
                  key={item.key}
                  className={`nav ${page === item.key ? 'on' : ''}`}
                  href={`#${item.path}`}
                >
                  <span>{item.label}</span>
                  {item.count ? <span className="cnt">{item.count}</span> : null}
                  {item.p1 ? <span className="p1">P1</span> : null}
                </a>
              ))}
            </div>
          ))}
          <div className="foot">
            主写入口：系统台账<br />
            文档：腾讯文档（共享视图）<br />
            规则 {meta.versions.rule_config_version}
          </div>
        </aside>

        <main className="main">{content}</main>

        <footer className="footbar">
          <span>规则 v1.5 <b>{meta.versions.rule_config_version}</b></span>
          <span className="sep" />
          <span>解析引擎 <b>{meta.provider.label}</b></span>
          <span className="sep" />
          <span>腾讯文档 <b>{meta.counts ? `6 张子表` : '6 张子表'}</b></span>
          <div className="right">
            <span>更新 {fmtTime(new Date().toISOString())}</span>
            <span className="tag">DEMO</span>
          </div>
        </footer>

        <SimulateModal
          open={simOpen}
          busy={simulating}
          onClose={() => setSimOpen(false)}
          onPick={simulate}
        />
      </div>
    </MetaCtx.Provider>
  )
}

function SimulateModal({ open, busy, onClose, onPick }: {
  open: boolean
  busy: boolean
  onClose: () => void
  onPick: (scenario: SimScenario) => void
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title="模拟收到招聘消息"
      footer={<>
        <span className="note" style={{ marginRight: 'auto', fontSize: 12 }}>点击场景即注入收件箱并自动解析</span>
        <button className="btn ghost" onClick={onClose} disabled={busy}>取消</button>
      </>}
    >
      <div className="simwrap">
        <p className="note" style={{ marginBottom: 12 }}>
          选择一个场景，覆盖面试安排、面试评价、Offer、信息缺失和结果冲突；进入收件箱后可点开查看 AI 解析与面评字段。
        </p>
        <div className="simlist">
          {SIM_SCENARIOS.map((s) => (
            <button key={s.key} className="simcard" onClick={() => onPick(s)} disabled={busy}>
              <div className="simtop">
                <b>{s.label}</b>
                <span className="chip blue">{s.tags[0]}</span>
              </div>
              <div className="simdesc">{s.desc}</div>
              <div className="simmeta">
                {s.tags.slice(1).map((t) => <span key={t}>{t}</span>)}
                <span className="mono">{s.source === 'wecom_group' ? '群聊' : '单聊'}</span>
              </div>
              <div className="simquote">{s.content}</div>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  )
}

export default function App() {
  return <ToastHost><Shell /></ToastHost>
}
