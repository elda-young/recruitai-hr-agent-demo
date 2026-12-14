import { useCallback, useEffect, useMemo, useState } from 'react'
import { downloadCsv, fmtTime, http } from '../api'
import { useMeta } from '../context'
import { Chip, Empty, ErrBox, Loading, PageHead, useToast } from '../components/ui'

const TYPE_LABEL: Record<string, string> = {
  stage_result: '阶段与结果',
  ownership: '岗位归属',
  new_row: '文档新增行',
  deleted_row: '文档删除行',
  field_backfill: '可补全字段',
  locked_field: '禁止文档改写',
}

export default function Sync({ onChanged }: { onChanged: () => void }) {
  const meta = useMeta()
  const toast = useToast()
  const [data, setData] = useState<any>(null)
  const [tasks, setTasks] = useState<any[]>([])
  const [err, setErr] = useState('')
  const [progress, setProgress] = useState(0)
  const [syncing, setSyncing] = useState(false)
  const [result, setResult] = useState('')
  const [type, setType] = useState('all')
  const [state, setState] = useState('pending')
  const [busyId, setBusyId] = useState('')

  const load = useCallback(() => {
    setErr('')
    http.get('/tencent-doc/overview').then(setData).catch((e) => setErr(e.message))
    http.get('/tasks?source=doc_sync&status=all').then((d) => setTasks(d.items)).catch(() => {})
  }, [])
  useEffect(() => { load() }, [load])

  const conflicts = useMemo(() => tasks.filter((t) => (type === 'all' || t.conflict_type === type) && (state === 'all' || t.status === state)), [tasks, type, state])
  const pending = tasks.filter((t) => t.status === 'pending')
  const resolved = tasks.filter((t) => t.status === 'resolved')
  const byType = (k: string) => pending.filter((t) => t.conflict_type === k).length

  const runSync = async () => {
    setSyncing(true); setResult(''); setProgress(6)
    const timer = window.setInterval(() => setProgress((p) => Math.min(88, p + Math.random() * 18)), 260)
    try {
      await new Promise((r) => setTimeout(r, 650))
      const r = await http.post('/tencent-doc/sync')
      setProgress(100)
      setResult(`写回 ${r.records} 行 · 冲突保持 ${r.conflicts} 条待裁决 · 完成于 ${fmtTime(r.synced_at)}`)
      toast('同步完成（演示：模拟写回腾讯文档）')
      load(); onChanged()
    } catch (e: any) {
      setResult(`同步失败：${e.message}`)
      toast(e.message)
    } finally {
      window.clearInterval(timer)
      setTimeout(() => { setSyncing(false); setProgress(0) }, 1200)
    }
  }

  const resolve = async (id: string, way: string) => {
    setBusyId(id)
    try {
      await http.post(`/tencent-doc/conflicts/${id}/resolve`, { way, reason: way === 'accept_system' ? '以系统台账为准' : way === 'accept_doc' ? '采纳文档修改' : '合并采纳' })
      toast(way === 'accept_system' ? '已按系统值处理，文档值丢弃' : '已采纳文档值并写入台账')
      load(); onChanged()
    } catch (e: any) { toast(e.message) } finally { setBusyId('') }
  }
  const rollback = async (id: string) => {
    setBusyId(id)
    try {
      await http.post(`/tencent-doc/conflicts/${id}/rollback`, { reason: '15 分钟内回滚' })
      toast('已回滚到系统值，任务回到待处理')
      load(); onChanged()
    } catch (e: any) { toast(e.message) } finally { setBusyId('') }
  }

  if (err) return <><PageHead title="腾讯文档同步" /><ErrBox msg={err} retry={load} /></>
  if (!data) return <Loading text="读取文档映射与冲突…" />

  const doc = data.doc || {}
  const last = data.last_sync_at ? fmtTime(data.last_sync_at) : '—'

  return (
    <>
      <PageHead
        title="腾讯文档同步"
        sub={<>主写入口是系统，文档是共享视图；文档冲突 doc_diff 不自动覆盖，一律进下方「冲突处理」</>}
        acts={<>
          <button className="btn ghost" onClick={() => downloadCsv('applications')}>仅导出 CSV</button>
          <button className="btn solid" onClick={runSync} disabled={syncing}>{syncing ? '同步中…' : '立即同步'}</button>
        </>}
      />

      <div className="banner">
        <div>
          <b>{doc.name || '腾讯文档'}</b>
          <span className="muted" style={{ marginLeft: 10 }}>负责人 {doc.owner} · 版本 {doc.version} · 每 {doc.sync_interval_minutes || 15} 分钟自动同步</span>
          <div className="muted" style={{ marginTop: 3 }}>{doc.url}</div>
        </div>
        <div className="sumbox">
          <div><div className="k">子表</div><div className="v">{data.sheets.length}</div></div>
          <div><div className="k">待裁决</div><div className="v" style={{ color: 'var(--amber)' }}>{pending.length}</div></div>
          <div><div className="k">已裁决</div><div className="v">{resolved.length}</div></div>
          <div><div className="k">上次同步</div><div className="v" style={{ fontSize: 12 }}>{last}</div></div>
        </div>
      </div>

      <div className="secthead"><h2>六表映射</h2><span className="hint">字段 → 工作表列 · 枚举统一中文值 · 映射在设置里维护</span></div>
      <div className="mapwrap">
        <table className="maptable">
          <colgroup><col style={{ width: 170 }} /><col style={{ width: 120 }} /><col /><col style={{ width: 130 }} /></colgroup>
          <thead><tr><th>工作表</th><th>主键</th><th>字段映射（节选）</th><th>本次结果</th></tr></thead>
          <tbody>
            {data.sheets.map((s: any) => (
              <tr key={s.key}>
                <td className="nm">{s.name}</td>
                <td className="mono muted">{s.pk}</td>
                <td>{s.fields.slice(0, 6).join(' · ')}{s.fields.length > 6 ? ' …' : ''}</td>
                <td><span className="chip green">已写回 {s.rows} 行</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="ph"><h2>同步执行</h2><span className="lbl">{syncing ? '执行中，请勿重复触发' : '上次成功 ' + last}</span></div>
        <div className="pb">
          <div className="row">
            <button className="btn solid" onClick={runSync} disabled={syncing}>立即同步</button>
            <label className="row" style={{ fontSize: 12, color: 'var(--muted)' }}><input type="checkbox" defaultChecked /> 每天 09:00 定时同步</label>
            <span className="lbl" style={{ marginLeft: 'auto' }}>先预览再执行 · 失败按 id 幂等重试</span>
          </div>
          <div className="progress"><i style={{ width: `${progress}%` }} /></div>
          <p className="note" style={{ marginTop: 8 }}>{result || '点击「立即同步」模拟一次写回：演示环境不会真的修改腾讯文档，但会写入同步日志。'}</p>
          <div className="integ" style={{ marginTop: 8 }}>
            <div><div className="n">冲突策略</div><div className="d">匹配分 / 评价 / JD 文本为锁定字段，文档改写一律不生效；其它字段按裁决结果写回</div></div>
            <span className="mono" style={{ fontSize: 12, color: 'var(--muted2)' }}>TC-26</span>
          </div>
        </div>
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <div className="ph"><h2>冲突处理 <Chip tone="amber">{pending.length}</Chip></h2><span className="lbl">文档冲突 doc_diff · 文档与系统台账不一致，在这里直接裁决</span></div>
        <div className="pb">
          <div className="note" style={{ marginTop: 0 }}><b>先分清：</b>收件箱「待跟进」里的 conflict 是<b>消息之间的冲突</b>；这里只处理<b>腾讯文档与系统台账的不一致</b>（doc_diff）。两处互不混用，裁决后写回一侧并记入 sync_logs。</div>
          <div className="cf-sum">
            <div><div className="k">阶段与结果</div><div className="v">{byType('stage_result')}</div></div>
            <div><div className="k">归属 / 删除 / 新增</div><div className="v">{byType('ownership') + byType('deleted_row') + byType('new_row')}</div></div>
            <div><div className="k">可补全字段</div><div className="v">{byType('field_backfill')}</div></div>
            <div><div className="k">锁定字段</div><div className="v">{byType('locked_field')}</div></div>
          </div>
          <div className="cf-filter">
            <select className="sel" value={type} onChange={(e) => setType(e.target.value)} aria-label="冲突类型">
              <option value="all">全部类型</option>
              {Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select className="sel" value={state} onChange={(e) => setState(e.target.value)} aria-label="冲突状态">
              <option value="pending">待裁决</option>
              <option value="resolved">已裁决 / 可回滚</option>
              <option value="all">全部</option>
            </select>
            <span className="lbl" style={{ marginLeft: 'auto' }}>锁定字段只允许「以系统为准」</span>
          </div>

          <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
            {conflicts.map((t) => (
              <div className="cf-card" key={t.id}>
                <div className="ch">
                  <div className="row wrap">
                    <b>{t.conflict_label || TYPE_LABEL[t.conflict_type] || '文档冲突'}</b>
                    <span className="chip">{t.conflict_id || t.id.slice(-6)}</span>
                    <span className="muted">{t.candidate_name || '—'}{t.job_title ? ` · ${t.job_title}` : ''}</span>
                    {t.status === 'resolved' && <span className="chip green">已裁决</span>}
                  </div>
                  <span className="muted">文档编辑 {t.doc_edited_by} · {fmtTime(t.doc_edited_at)}</span>
                </div>
                <div className="cb">
                  <div className="duo">
                    <div>
                      <div className="h"><span>系统台账</span><span className="mono">{meta.versions.rule_config_version}</span></div>
                      <div className="v">{t.system_value || '（空）'}</div>
                      <div className="t">更新于 {fmtTime(t.system_updated_at)} · 以系统记录为准</div>
                    </div>
                    <div>
                      <div className="h"><span>腾讯文档</span><span className="mono">{t.doc_edited_by || '协作者'}</span></div>
                      <div className="v">{t.doc_value || '（空）'}</div>
                      <div className="t">编辑于 {fmtTime(t.doc_edited_at)} · 共享视图</div>
                    </div>
                  </div>
                  <div className="suggest"><b>为什么冲突</b><span>{t.reason}</span></div>
                  {t.conflict_type === 'locked_field' && <div className="errbox" style={{ padding: 10 }}><b>锁定字段</b><p>匹配分 / 评价 / JD 文本不接受文档改写，只能以系统为准。</p></div>}
                  {t.conflict_type === 'deleted_row' && <div className="note">采纳文档删除会把该申请置为「已撤回」，保留历史事件，不物理删除数据。</div>}
                  {t.conflict_type === 'new_row' && <div className="note">采纳后会在系统新建候选人与简历筛选申请，简历仍待补充。</div>}
                </div>
                <div className="cf">
                  {t.status === 'pending' ? (
                    <>
                      <button className="btn" disabled={busyId === t.id} onClick={() => resolve(t.id, 'accept_system')}>以系统为准</button>
                      {t.conflict_type !== 'locked_field' && <button className="btn ghost" disabled={busyId === t.id} onClick={() => resolve(t.id, 'accept_doc')}>采用文档值</button>}
                      {t.conflict_type !== 'locked_field' && <button className="btn ghost" disabled={busyId === t.id} onClick={() => resolve(t.id, 'merge')}>合并采纳</button>}
                      <span className="muted" style={{ marginLeft: 'auto' }}>裁决会写入 sync_logs，可回滚</span>
                    </>
                  ) : (
                    <>
                      <span className="chip green">处理方式：{t.resolution_way === 'accept_system' ? '系统优先' : t.resolution_way === 'accept_doc' ? '文档优先' : '合并采纳'}</span>
                      <span className="muted">{t.resolution_reason}</span>
                      <button className="btn ghost" style={{ marginLeft: 'auto' }} disabled={busyId === t.id} onClick={() => rollback(t.id)}>回滚到系统值</button>
                    </>
                  )}
                </div>
              </div>
            ))}
            {!conflicts.length && <Empty title="没有符合条件的冲突">切换类型或状态看看。</Empty>}
          </div>
        </div>
      </div>

      <div className="secthead"><h2>同步日志</h2><span className="hint">方向 · 工作表 · 对象 · 字段 · 裁决结果 · 裁决人</span></div>
      <table className="logt">
        <colgroup><col style={{ width: 116 }} /><col style={{ width: 130 }} /><col /><col style={{ width: 170 }} /><col style={{ width: 90 }} /><col style={{ width: 70 }} /></colgroup>
        <thead><tr><th>时间</th><th>方向 / 工作表</th><th>对象 / 字段</th><th>裁决</th><th>操作人</th><th>结果</th></tr></thead>
        <tbody>
          {data.logs.map((l: any) => (
            <tr key={l.id}>
              <td className="num">{fmtTime(l.created_at)}</td>
              <td>{l.direction === 'write_back' ? '写回' : l.direction === 'import' ? '导入' : '回滚'} · {l.sheet_name}</td>
              <td className="mono" style={{ whiteSpace: 'normal' }}>{l.object_ref || '—'} {l.field_name ? `/ ${l.field_name}` : ''}{l.system_value ? ` · ${l.system_value} → ${l.doc_value || '空'}` : ''}</td>
              <td>{l.resolution_result || (l.fail_count ? `失败 ${l.fail_count} 行` : `成功 ${l.success_count} 行`)}</td>
              <td>{l.operator || l.resolved_by}</td>
              <td>{l.fail_count ? <span className="chip red">失败</span> : <span className="chip green">成功</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="note line">演示环境不会真实调用腾讯文档 API；映射、冲突与日志均由本地数据库模拟，结构与 PRD 7.3 一致。</p>
    </>
  )
}
