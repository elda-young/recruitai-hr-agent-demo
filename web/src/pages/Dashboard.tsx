import { useCallback, useEffect, useState } from 'react'
import { http, go, qs } from '../api'
import { useMeta } from '../context'
import { ErrBox, Loading, PageHead, Score, StageTag } from '../components/ui'

export default function Dashboard() {
  const meta = useMeta()
  const [data, setData] = useState<any>(null)
  const [err, setErr] = useState('')
  const [jobId, setJobId] = useState('')

  const load = useCallback(() => {
    setErr('')
    http.get(`/dashboard${qs({ job_id: jobId })}`).then(setData).catch((e) => setErr(e.message))
  }, [jobId])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const h = () => load()
    window.addEventListener('recruitai:refresh', h)
    return () => window.removeEventListener('recruitai:refresh', h)
  }, [load])

  if (err) return <><PageHead title="招聘工作台" /><ErrBox msg={err} retry={load} /></>
  if (!data) return <Loading />

  const t = data.totals
  const maxFunnel = Math.max(...data.funnel.map((f: any) => f.count), 1)
  const maxBucket = Math.max(...data.buckets.map((b: any) => b.count), 1)
  const maxDist = data.buckets.reduce((m: number, b: any) => Math.max(m, b.count), 0) || 1

  return (
    <>
      <PageHead
        title="招聘工作台"
        sub={<>今天 <b>{t.open_items}</b> 条待跟进、<b>{t.review_messages}</b> 条待确认、<b>{t.doc_conflicts}</b> 条文档冲突待裁决</>}
        acts={<>
          <span className="lbl">口径</span>
          <select className="sel" value={jobId} onChange={(e) => setJobId(e.target.value)} aria-label="岗位筛选">
            <option value="">全部岗位</option>
            {data.jobs_summary.map((j: any) => <option key={j.id} value={j.id}>{j.job_title}</option>)}
          </select>
          <button className="btn ghost" onClick={load}>刷新</button>
          <button className="btn solid" onClick={() => go('/inbox')}>待办 {t.pending_tasks}</button>
        </>}
      />

      <div className="caliber">
        <span className="dotm" />
        <span><b>口径</b> 按岗位申请统计</span>
        <span><b>更新</b> {new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span>
        <span><b>覆盖</b> {t.jobs} 个在招岗位</span>
        <span style={{ marginLeft: 'auto' }}>演示数据 · 每轮可重置</span>
      </div>

      <div className="metrics">
        {[
          { k: '在招岗位', v: t.jobs, d: `${data.jobs_summary.length} 个有申请`, to: '/jobs' },
          { k: '候选人', v: t.candidates, d: `${t.applications} 条在办申请`, to: '/candidates' },
          { k: '申请', v: t.applications, d: `高匹配 ${t.high_matches} 人`, to: '/candidates?min=80' },
          { k: '待办', v: t.pending_tasks + t.doc_conflicts, d: `收件箱 ${t.pending_tasks} · 文档 ${t.doc_conflicts}`, to: '/inbox' },
        ].map((m) => (
          <div className="metric" key={m.k} onClick={() => go(m.to)}>
            <div className="k">{m.k}</div>
            <div className="v"><b>{m.v}</b></div>
            <div className="d">{m.d}</div>
          </div>
        ))}
      </div>

      <div className="secthead">
        <h2>岗位漏斗</h2>
        <div className="row">
          <span className="hint">条长即人数，点阶段跳列表并锁定筛选</span>
        </div>
      </div>
      <div className="funnel">
        {data.funnel.map((f: any) => {
          const pct = Math.round((f.count / (data.funnel[0].count || 1)) * 100)
          return (
            <div className="frow" key={f.key} onClick={() => go(`/candidates${qs({ stage: f.key === 'applied' ? '' : f.key })}`)}>
              <span className="k">{f.label}</span>
              <span className="t"><i style={{ width: `${Math.max(2, (f.count / maxFunnel) * 100)}%` }} /></span>
              <span className="v">{f.count}</span>
              <span className="p">{pct}%</span>
            </div>
          )
        })}
      </div>

      <div className="two">
        <section className="dist">
          <div className="secthead" style={{ margin: '0 0 12px' }}>
            <h2 style={{ fontSize: 13 }}>匹配度分布</h2>
            <span className="hint">总 {t.applications}</span>
          </div>
          <div className="cols">
            {data.buckets.map((b: any) => (
              <div
                key={b.key}
                className={`col ${b.key === '90+' ? 'g3' : b.key === '80-89' ? 'g2' : b.key === '70-79' ? 'a1' : b.key === '60-69' ? 'a2' : 'g0'}`}
                onClick={() => go(`/candidates${qs({ min: b.min, max: b.max })}`)}
                title={`${b.label}：${b.count} 人`}
              >
                <b>{b.count}</b>
                <i style={{ height: `${Math.max(3, (b.count / maxDist) * 78)}px` }} />
              </div>
            ))}
          </div>
          <div className="xl">
            {data.buckets.map((b: any) => <span key={b.key}>{b.key}</span>)}
          </div>
          <p className="note line">匹配分由规则引擎对 JD 与简历逐项比对得出，≥80 进入高匹配池。分数不替代人工判断；点击柱体带筛选跳转。</p>
        </section>

        <section className="queue">
          <div className="secthead" style={{ margin: '0 0 4px' }}>
            <h2 style={{ fontSize: 13 }}>待跟进 {data.follow_ups.length} 条</h2>
            <span className="hint">按停留时长排序，超 24 小时标琥珀、超 48 小时标红</span>
          </div>
          <table>
            <colgroup><col style={{ width: 108 }} /><col style={{ width: 146 }} /><col /><col style={{ width: 84 }} /><col style={{ width: 58 }} /><col style={{ width: 58 }} /><col style={{ width: 58 }} /></colgroup>
            <thead><tr><th>类型</th><th>候选人</th><th>岗位</th><th>阶段</th><th>停留</th><th>负责人</th><th style={{ textAlign: 'right' }}>匹配</th></tr></thead>
            <tbody>
              {data.follow_ups.map((f: any) => (
                <tr key={f.id} onClick={() => go(`/candidates/${f.id}`)}>
                  <td><span className={`dotline`}><i className={`dot ${Number(f.days) >= 2 ? 'r' : Number(f.days) >= 1 ? 'a' : 'g'}`} />{f.pending_tasks > 0 ? `待跟进 ${f.pending_tasks}` : f.days > 7 ? `超 ${f.days} 天` : '在办'}</span></td>
                  <td className="who-cell">{f.name}<em>{f.city || ''}</em></td>
                  <td>{f.job_title}</td>
                  <td><StageTag stage={f.current_stage} label={f.stage_label} /></td>
                  <td className="num">{f.days} 天</td>
                  <td>{f.owner_name}</td>
                  <td style={{ textAlign: 'right' }}><Score value={f.match_score} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <div className="secthead">
        <h2>最近动态</h2>
        <span className="hint">来自收件箱解析与人工写入的招聘事件</span>
      </div>
      <table className="mini-table">
        <colgroup><col style={{ width: 116 }} /><col style={{ width: 124 }} /><col /><col style={{ width: 150 }} /><col style={{ width: 90 }} /></colgroup>
        <thead><tr><th>时间</th><th>候选人</th><th>事件</th><th>岗位</th><th>来源</th></tr></thead>
        <tbody>
          {data.recent_events.map((e: any) => (
            <tr key={e.id} onClick={() => e.application_id && go(`/candidates/${e.application_id}`)}>
              <td className="num">{e.occurred_at?.slice(5, 16).replace('T', ' ')}</td>
              <td className="who-cell">{e.name || '—'}</td>
              <td>{e.event_label}{e.round_label ? ` · ${e.round_label}` : ''}{e.result_label ? ` · ${e.result_label}` : ''}</td>
              <td>{e.job_title || '—'}</td>
              <td className="muted">{e.source_message_id ? '消息解析' : '系统'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="note line">所有数字与人均为演示假数据；匹配分、阶段与评价均可在后续页面里操作，用来展示完整闭环。</p>
      <span style={{ display: 'none' }}>{meta.provider.name}{maxBucket}</span>
    </>
  )
}
