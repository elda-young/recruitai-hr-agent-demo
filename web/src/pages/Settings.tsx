import { useCallback, useEffect, useState } from 'react'
import { fmtTime, http } from '../api'
import { ErrBox, Loading, PageHead, useToast } from '../components/ui'

const STATUS_LABEL: Record<string, string> = { connected: '已连接', mock: '演示引擎', error: '异常', pending: '待授权' }

export default function Settings() {
  const toast = useToast()
  const [data, setData] = useState<any>(null)
  const [err, setErr] = useState('')
  const [weights, setWeights] = useState<any[]>([])
  const [thresholds, setThresholds] = useState<any>({})
  const [busy, setBusy] = useState(false)
  const [readonly, setReadonly] = useState(false)

  const load = useCallback(() => {
    setErr('')
    http.get('/settings').then((d) => {
      setData(d)
      setWeights(d.scoring.dimensions.map((x: any) => ({ ...x })))
      setThresholds({ ...d.thresholds, ...d.thresholds.field_confidence })
    }).catch((e) => setErr(e.message))
  }, [])
  useEffect(() => { load() }, [load])

  if (err) return <><PageHead title="系统设置" /><ErrBox msg={err} retry={load} /></>
  if (!data) return <Loading text="加载规则与集成状态…" />

  const sum = weights.reduce((s, w) => s + Number(w.weight || 0), 0)
  const sumOk = Math.abs(sum - 1) < 0.001

  const saveWeights = async () => {
    if (readonly) return toast('当前为只读角色')
    setBusy(true)
    try {
      await http.patch('/settings/scoring', { dimensions: weights.map((w) => ({ key: w.key, name: w.name, weight: Number(w.weight) })) })
      toast(`权重已保存，规则版本 ${(await http.get('/meta')).versions.rule_config_version}`)
      load()
    } catch (e: any) { toast(e.message) } finally { setBusy(false) }
  }
  const saveThresholds = async () => {
    if (readonly) return toast('当前为只读角色')
    setBusy(true)
    try {
      await http.patch('/settings/thresholds', {
        ...thresholds,
        field_confidence: {
          auto_write: Number(thresholds.auto_write),
          high: Number(thresholds.high),
          medium_low: Number(thresholds.medium_low),
          low: Number(thresholds.low),
        },
      })
      toast('阈值已保存，下次解析生效')
      load()
    } catch (e: any) { toast(e.message) } finally { setBusy(false) }
  }
  const test = async (key: string) => {
    try {
      const r = await http.post(`/settings/integrations/${key}/test`)
      toast(`${r.integration.label}：${STATUS_LABEL[r.integration.status] || r.integration.status}`)
      load()
    } catch (e: any) { toast(e.message) }
  }
  const updateMapping = async (chatId: string, jobId: string) => {
    try { await http.patch(`/settings/chat-mappings/${chatId}`, { job_id: jobId }); toast('群岗位绑定已更新'); load() }
    catch (e: any) { toast(e.message) }
  }

  return (
    <>
      <PageHead
        title="系统设置"
        sub="集成自检、映射、规则、权限与版本；所有改动留审计"
        acts={<>
          <span className="chip grey">当前角色 管理员 · 可改规则</span>
          <button className="btn ghost" onClick={() => { setReadonly(!readonly); toast(readonly ? '已切回管理员' : '已切换为只读角色（演示）') }}>{readonly ? '切回管理员' : '切换为只读角色'}</button>
        </>}
      />

      <div className="setgrid">
        <div className="panel">
          <div className="ph"><h2>集成</h2><button className="btn quiet" onClick={() => Object.keys(data.integrations).forEach(test)}>全部重新检测</button></div>
          <div className="pb">
            {Object.entries(data.integrations).map(([k, v]: any) => (
              <div className="integ" key={k}>
                <div>
                  <div className="n">{v.label}</div>
                  <div className="d">{v.detail} · 检测于 {fmtTime(v.checked_at)}</div>
                </div>
                <div className="row">
                  <span className={`chip ${v.status === 'connected' ? 'green' : v.status === 'mock' ? 'blue' : 'amber'}`}>{STATUS_LABEL[v.status] || v.status}</span>
                  <button className="btn quiet" onClick={() => test(k)}>检测</button>
                </div>
              </div>
            ))}
            <p className="note mt8">解析引擎当前为<b>{data.provider.label}</b>（{data.provider.model}）：未配置真实模型密钥时使用本地规则引擎演示，配置 <span className="mono">LLM_API_KEY</span> 后自动切换真实大模型，失败回退规则引擎。</p>
          </div>
        </div>

        <div className="panel">
          <div className="ph"><h2>匹配规则</h2><span className="lbl">权重合计需 = 100%</span></div>
          <div className="pb">
            {weights.map((w, i) => (
              <div className="wrow" key={w.key}>
                <span className="k">{w.name}</span>
                <input
                  className="weight" type="number" min={0} max={100} step={1}
                  value={Math.round(Number(w.weight) * 100)}
                  onChange={(e) => { const n = Number(e.target.value) / 100; setWeights(weights.map((x, j) => j === i ? { ...x, weight: n } : x)) }}
                />
              </div>
            ))}
            <div className="wtotal"><span>合计 <b className={sumOk ? '' : 'bad'}>{(sum * 100).toFixed(0)}%</b></span>
              <span className="row">
                <button className="btn quiet" onClick={() => setWeights(data.scoring.dimensions.map((x: any) => ({ ...x })))}>恢复默认</button>
                <button className="btn solid" onClick={saveWeights} disabled={!sumOk || busy}>保存</button>
              </span>
            </div>
            <p className="note mt8">默认 30 / 25 / 25 / 10 / 10。合计 ≠ 100% 时保存禁用；保存后 rule_config_version 自动变化。</p>
          </div>
        </div>
      </div>

      <div className="setgrid">
        <div className="panel">
          <div className="ph"><h2>群 → 岗位映射</h2><span className="lbl">未绑定群需先选岗位才可写入</span></div>
          <div className="pb">
            <table className="perm" style={{ tableLayout: 'fixed' }}>
              <colgroup><col style={{ width: 150 }} /><col /><col style={{ width: 92 }} /></colgroup>
              <thead><tr><th>群名称</th><th>绑定岗位</th><th>状态</th></tr></thead>
              <tbody>
                {data.mappings.map((m: any) => (
                  <tr key={m.chat_id}>
                    <td>{m.chat_name}</td>
                    <td>
                      <select className="sel" style={{ width: '100%', minWidth: 0 }} value={m.job_id || ''} onChange={(e) => updateMapping(m.chat_id, e.target.value)}>
                        <option value="">未绑定</option>
                        {data.mappings.map((x: any) => x.job_title && <option key={x.chat_id} value={x.job_id}>{x.job_title}</option>)}
                      </select>
                    </td>
                    <td><span className={`chip ${m.enabled ? 'green' : 'grey'}`}>{m.enabled ? '启用' : '停用'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="note mt8">未绑定岗位的群，其消息进收件箱后需先选岗位才能写入（避免写错申请）。</p>
          </div>
        </div>

        <div className="panel">
          <div className="ph"><h2>阈值与校验</h2><span className="lbl">改动留审计 · 下次解析生效</span></div>
          <div className="pb">
            <div className="formrow"><span>自动写入线</span><input type="number" step="0.01" min="0" max="1" value={thresholds.auto_write ?? ''} onChange={(e) => setThresholds({ ...thresholds, auto_write: e.target.value })} /><span className="muted">置信度 ≥ 该值直接写台账</span></div>
            <div className="formrow"><span>高置信线</span><input type="number" step="0.01" min="0" max="1" value={thresholds.high ?? ''} onChange={(e) => setThresholds({ ...thresholds, high: e.target.value })} /><span className="muted">高亮“可直接写入”</span></div>
            <div className="formrow"><span>中低置信</span><input type="number" step="0.01" min="0" max="1" value={thresholds.medium_low ?? ''} onChange={(e) => setThresholds({ ...thresholds, medium_low: e.target.value })} /><span className="muted">低于此值转待确认</span></div>
            <div className="formrow"><span>高匹配线</span><input type="number" min="0" max="100" value={thresholds.high_match_line ?? ''} onChange={(e) => setThresholds({ ...thresholds, high_match_line: e.target.value })} /><span className="muted">≥ 该分进高匹配池</span></div>
            <div className="formrow"><span>SLA 小时</span><input type="number" min="1" value={thresholds.sla_hours ?? ''} onChange={(e) => setThresholds({ ...thresholds, sla_hours: e.target.value })} /><span className="muted">超时标琥珀</span></div>
            <div className="formrow"><span>红色阈值</span><input type="number" min="1" value={thresholds.sla_red_hours ?? ''} onChange={(e) => setThresholds({ ...thresholds, sla_red_hours: e.target.value })} /><span className="muted">超时标红</span></div>
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
              <button className="btn quiet" onClick={load}>取消</button>
              <button className="btn solid" onClick={saveThresholds} disabled={busy}>保存阈值</button>
            </div>
          </div>
        </div>
      </div>

      <div className="setgrid">
        <div className="panel">
          <div className="ph"><h2>权限</h2><span className="lbl">角色 · 数据范围 · 评价提交</span></div>
          <table className="perm">
            <colgroup><col style={{ width: 110 }} /><col /><col style={{ width: 96 }} /></colgroup>
            <thead><tr><th>角色</th><th>数据范围</th><th>评价提交</th></tr></thead>
            <tbody>
              {data.roles.map((r: any) => (
                <tr key={r.id}><td className="b">{r.name}<div className="muted">{r.role}</div></td><td style={{ whiteSpace: 'normal' }}>{r.scope}</td><td>{r.role === '用人经理' ? '仅自己面试' : '可代录'}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="panel">
          <div className="ph"><h2>版本</h2><span className="lbl">生效时间以右侧为准</span></div>
          <div className="pb">
            <div className="integ"><div><div className="n">schema_version</div><div className="d">数据库结构</div></div><span className="mono">{data.versions.schema_version}</span></div>
            <div className="integ"><div><div className="n">dictionary_version</div><div className="d">枚举与中文标签</div></div><span className="mono">{data.versions.dictionary_version}</span></div>
            <div className="integ"><div><div className="n">prompt_version</div><div className="d">抽取提示词</div></div><span className="mono">{data.versions.prompt_version}</span></div>
            <div className="integ"><div><div className="n">rule_config_version</div><div className="d">权重 / 阈值配置</div></div><span className="mono">{data.versions.rule_config_version}</span></div>
            <div className="integ"><div><div className="n">解析引擎</div><div className="d">{data.provider.label} · {data.provider.model}</div></div><span className="chip blue">{data.provider.provider}</span></div>
          </div>
        </div>
      </div>

      <div className="secthead"><h2>审计日志</h2><span className="hint">最近 20 条 · 改规则、裁决冲突、同步都会留痕</span></div>
      <table className="mini-table">
        <colgroup><col style={{ width: 116 }} /><col style={{ width: 80 }} /><col style={{ width: 120 }} /><col /><col style={{ width: 140 }} /></colgroup>
        <thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>对象 / 变更</th><th>备注</th></tr></thead>
        <tbody>
          {data.audit.map((a: any) => (
            <tr key={a.id}>
              <td className="num">{fmtTime(a.created_at)}</td>
              <td>{a.actor}</td>
              <td className="mono">{a.action}</td>
              <td style={{ whiteSpace: 'normal' }}>{a.target_type} {a.target_id || ''} · {a.field_name || ''} {a.old_value ? `${a.old_value} → ` : ''}{a.new_value || ''}</td>
              <td className="muted">{a.reason}</td>
            </tr>
          ))}
          {!data.audit.length && <tr><td colSpan={5} className="muted">暂无审计记录</td></tr>}
        </tbody>
      </table>
      <p className="note line">演示环境的所有规则变更只写入本地 SQLite，不会影响真实招聘系统；页面上的连接状态为模拟值。</p>
    </>
  )
}
