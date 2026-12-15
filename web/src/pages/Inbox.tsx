import { useCallback, useEffect, useMemo, useState } from 'react'
import { fmtTime, http, qs } from '../api'
import { useHashRoute, useMeta } from '../context'
import { Drawer, ErrBox, Loading, Modal, PageHead, useToast } from '../components/ui'

const STATUS_META: Record<string, { label: string; tone: string }> = {
  parsing: { label: '解析中', tone: 'blue' },
  review: { label: '待确认', tone: 'amber' },
  done: { label: '已写入', tone: 'green' },
  failed: { label: '失败', tone: 'red' },
  ignored: { label: '已忽略', tone: 'grey' },
}

function Conf({ value }: { value?: number | null }) {
  if (value == null) return <span className="conf">—</span>
  const cls = value >= 0.85 ? 'g' : value >= 0.7 ? 'a' : 'r'
  return <span className="conf"><i className={`dot ${cls}`} />{Math.round(value * 100)}%</span>
}

export default function Inbox({ onChanged }: { onChanged: () => void }) {
  const meta = useMeta()
  const route = useHashRoute()
  const toast = useToast()
  const [quick, setQuick] = useState('todo')
  const [source, setSource] = useState('')
  const [range, setRange] = useState('all')
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<any[]>([])
  const [counts, setCounts] = useState<any>({})
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [detailId, setDetailId] = useState<string | null>(null)
  const [detail, setDetail] = useState<any>(null)
  const [jobs, setJobs] = useState<any[]>([])
  const [busy, setBusy] = useState(false)
  const [ingestMode, setIngestMode] = useState<'manual' | 'import' | null>(null)

  const load = useCallback(() => {
    setLoading(true); setErr('')
    const param = quick === 'todo' ? { view: 'todo' } : quick === 'all' ? {} : { status: quick }
    http.get(`/messages${qs({ ...param, source, range, q } as any)}`)
      .then((d) => { setRows(d.items); setCounts(d.counts) })
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false))
  }, [quick, source, range, q])

  useEffect(() => { load() }, [load])
  useEffect(() => { http.get('/jobs?status=recruiting').then((d) => setJobs(d.items)).catch(() => {}) }, [])
  useEffect(() => {
    const h = () => load()
    window.addEventListener('recruitai:refresh', h)
    return () => window.removeEventListener('recruitai:refresh', h)
  }, [load])

  const openDetail = async (id: string) => {
    setDetailId(id)
    setDetail(null)
    try { setDetail(await http.get(`/messages/${id}`)) } catch (e: any) { toast(e.message) }
  }
  const reloadDetail = async () => {
    if (!detailId) return
    setDetail(await http.get(`/messages/${detailId}`))
    load(); onChanged()
  }

  useEffect(() => {
    const mid = route.params.get('msg')
    if (mid && !detailId) openDetail(mid)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggle = (id: string) => setSelected((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id])
  const selectable = rows.filter((r) => ['review', 'failed'].includes(r.ingest_status))
  const allChecked = selectable.length > 0 && selectable.every((r) => selected.includes(r.id))

  const batch = async (action: 'confirm' | 'ignore') => {
    setBusy(true)
    try {
      const res = await http.post('/messages/batch', { action, ids: selected, reason: '收件箱批量处理' })
      const ok = res.results.filter((r: any) => !r.error).length
      const bad = res.results.filter((r: any) => r.error)
      toast(`批量${action === 'confirm' ? '写入' : '忽略'}完成：成功 ${ok} 条${bad.length ? `，失败 ${bad.length} 条` : ''}`)
      setSelected([]); load(); onChanged()
    } catch (e: any) { toast(e.message) } finally { setBusy(false) }
  }

  const retryFailed = async () => {
    const ids = rows.filter((r) => r.ingest_status === 'failed').map((r) => r.id)
    if (!ids.length) return toast('当前筛选下没有失败项')
    setBusy(true)
    try {
      const res = await http.post('/messages/batch', { action: 'retry', ids })
      const ok = res.results.filter((r: any) => !r.error).length
      toast(`重试完成：成功 ${ok} / ${ids.length} 条`)
      load(); onChanged()
    } catch (e: any) { toast(e.message) } finally { setBusy(false) }
  }

  const sub = useMemo(() => (
    <>收到即自动解析：高置信直接写入台账，低置信转待确认；写不进去的项留在「待跟进」，就地补完 · 当前 {rows.length} 条 / 全部 {counts.all || 0} 条</>
  ), [counts])

  return (
    <>
      <PageHead
        title="消息收件箱"
        sub={sub}
        acts={<>
          <button className="btn ghost" onClick={() => setIngestMode('manual')}>手动录入</button>
          <button className="btn ghost" onClick={() => setIngestMode('import')}>导入消息</button>
          <button className="btn ghost" onClick={retryFailed} disabled={busy}>重试失败项</button>
          <button className="btn solid" disabled={!selected.length || busy} onClick={() => batch('confirm')}>确认写入{selected.length ? `（${selected.length}）` : ''}</button>
        </>}
      />

      <div className="bar">
        <select className="sel" value={quick} onChange={(e) => setQuick(e.target.value)} aria-label="状态筛选">
          <option value="todo">待办（待确认 + 待跟进）</option>
          <option value="all">全部</option>
          <option value="review">待确认</option>
          <option value="done">已写入</option>
          <option value="failed">失败</option>
          <option value="ignored">已忽略</option>
        </select>
        <select className="sel" value={source} onChange={(e) => setSource(e.target.value)} aria-label="来源筛选">
          <option value="">全部来源</option>
          <option value="wecom_group">群聊</option>
          <option value="wecom_direct">单聊</option>
          <option value="manual">手动录入</option>
          <option value="doc_import">导入</option>
        </select>
        <select className="sel" value={range} onChange={(e) => setRange(e.target.value)} aria-label="时间范围">
          <option value="all">全部时间</option>
          <option value="today">今天</option>
          <option value="3d">近 3 天</option>
        </select>
        <input className="inp" style={{ flex: 1, minWidth: 170 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜正文关键词，如「二面」「通过」" />
        <button className="btn quiet" onClick={() => { setQuick('todo'); setSource(''); setRange('all'); setQ('') }}>重置</button>
      </div>

      {selected.length > 0 && (
        <div className="bar" style={{ background: 'var(--wash)', padding: '8px 12px', border: '1px solid var(--line)', marginTop: 10 }}>
          <b className="mono">已选 {selected.length} 条</b>
          <span className="lbl">批量操作只处理「待确认」与「失败」；已写入不会重复写入</span>
          <button className="btn quiet" style={{ marginLeft: 'auto' }} onClick={() => setSelected([])}>清空选择</button>
        </div>
      )}

      {loading ? <Loading /> : err ? <ErrBox msg={err} retry={load} /> : (
        <>
          <table style={{ marginTop: 6 }}>
            <colgroup><col style={{ width: 34 }} /><col style={{ width: 100 }} /><col style={{ width: 76 }} /><col style={{ width: 128 }} /><col style={{ width: 84 }} /><col /><col style={{ width: 174 }} /></colgroup>
            <thead><tr>
              <th><input type="checkbox" checked={allChecked} onChange={() => setAllChecked()} aria-label="全选" /></th>
              <th>时间</th><th>来源</th><th>会话</th><th>发送人</th><th>正文摘要</th><th>解析状态</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} onClick={() => openDetail(r.id)}>
                  <td onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" disabled={!['review', 'failed'].includes(r.ingest_status)} checked={selected.includes(r.id)} onChange={() => toggle(r.id)} aria-label="选择消息" />
                  </td>
                  <td className="num muted">{fmtTime(r.sent_at)}</td>
                  <td><span className={`chip ${r.source_type === 'wecom_group' ? 'blue' : r.source_type === 'manual' ? 'grey' : 'green'}`}>{r.source_label}</span></td>
                  <td>{r.chat_name}</td>
                  <td>{r.sender}</td>
                  <td>
                    <div className="b">{r.summary}</div>
                    <div className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.content}</div>
                  </td>
                  <td>
                    <span className={`chip ${STATUS_META[r.ingest_status]?.tone || 'grey'}`}>{STATUS_META[r.ingest_status]?.label || r.ingest_status}</span>
                    {r.task_counts?.pending > 0 && <span className="tag" style={{ marginLeft: 6 }}>待跟进 {r.task_counts.pending}</span>}
                  </td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={7}><div className="empty" style={{ border: 0 }}><b>没有符合条件的消息</b><p>试着切换「全部」或清空搜索条件。</p></div></td></tr>}
            </tbody>
          </table>
          <div className="tfoot-row">
            <span>共 {rows.length} 条 · 待确认 {counts.review || 0} · 待跟进 {counts.open_tasks || 0}</span>
            <span className="muted">点任意一行查看原文与 AI 解析对照</span>
          </div>
        </>
      )}

      <p className="note line">「待办」= 待确认 + 待跟进；「待跟进」是已写入但还挂着信息缺失或结果冲突的消息，就地补完即消失。文档冲突 doc_diff 统一在「文档同步 → 冲突处理」裁决，两者不是同一类。</p>

      <IngestModal
        open={!!ingestMode}
        mode={ingestMode}
        onClose={() => setIngestMode(null)}
        onDone={(msg: string) => {
          setIngestMode(null); setQuick('todo'); setSource(''); setRange('all'); setQ('')
          toast(msg); load(); onChanged()
        }}
      />

      <MessageDrawer
        detail={detail}
        detailId={detailId}
        jobs={jobs}
        meta={meta}
        busy={busy}
        onClose={() => { setDetailId(null); setDetail(null) }}
        onSaved={async (msg: string) => { toast(msg); await reloadDetail(); setDetailId(null); setDetail(null) }}
        onToast={toast}
        refresh={reloadDetail}
      />
    </>
  )

  function setAllChecked() {
    if (allChecked) setSelected([])
    else setSelected(selectable.map((r) => r.id))
  }
}

function MessageDrawer({ detail, detailId, jobs, meta, busy, onClose, onSaved, onToast, refresh }: any) {
  const [ov, setOv] = useState<any>({})
  const [actionBusy, setActionBusy] = useState(false)
  const draft = detail?.message?.parse_result

  useEffect(() => {
    if (!draft) { setOv({}); return }
    setOv({
      candidate_name: draft.candidate?.name || '',
      job_id: draft.job?.id || '',
      stage: draft.stage?.value || '',
      round: draft.round?.value || '',
      result: draft.result?.value || '',
      schedule_date: draft.scheduled_at?.normalized_date || '',
      schedule_time: draft.scheduled_at?.normalized_time || '',
    })
  }, [detailId, draft])

  const run = async (fn: () => Promise<any>) => {
    setActionBusy(true)
    try { await fn() } catch (e: any) { onToast(e.message) } finally { setActionBusy(false) }
  }

  const confirm = () => run(async () => {
    const overrides: any = {}
    if (ov.job_id) overrides.job_id = ov.job_id
    if (ov.stage) overrides.stage = ov.stage
    if (ov.round) overrides.round = ov.round
    if (ov.result) overrides.result = ov.result
    if (ov.schedule_date) overrides.schedule_date = ov.schedule_date
    if (ov.schedule_time) overrides.schedule_time = ov.schedule_time
    const r = await http.post(`/messages/${detailId}/confirm`, { overrides })
    const s = r.summary || {}
    onSaved(`已写入台账：${s.candidate || ov.candidate_name} · ${s.stage || '阶段已更新'}${s.tasks_open ? `，仍有 ${s.tasks_open} 项待跟进` : ''}`)
  })

  const ignore = () => run(async () => {
    await http.post(`/messages/${detailId}/ignore`, { reason: '人工判断与招聘无关' })
    onSaved('已忽略该消息，可在「已忽略」里恢复')
  })
  const retry = () => run(async () => {
    const r = await http.post(`/messages/${detailId}/retry`)
    onToast(`重试完成：${r.status || '已更新'}`)
    await refresh()
  })
  const restore = () => run(async () => {
    await http.post(`/messages/${detailId}/restore`)
    onSaved('已恢复并重新解析')
  })
  const resolveTask = (id: string) => run(async () => {
    await http.post(`/tasks/${id}/resolve`, { way: 'accept', reason: '收件箱就地确认' })
    onToast('待跟进项已关闭')
    await refresh()
  })

  const m = detail?.message
  const stageOptions = Object.entries(meta.labels.stage || {}) as [string, string][]
  const roundOptions = Object.entries(meta.labels.interview_round || {}) as [string, string][]
  const resultOptions = Object.entries(meta.labels.interview_result || {}) as [string, string][]
  const evalDims = draft?.evaluation?.dimensions || draft?.evaluation?.dimension_notes || []
  const evalStrengths = draft?.evaluation?.strengths || []
  const evalRisks = draft?.evaluation?.risks || draft?.evaluation?.improvement_areas || []

  return (
    <Drawer
      open={!!detailId}
      onClose={onClose}
      wide
      eyebrow={m ? `${STATUS_META[m.ingest_status]?.label || m.ingest_status} · ${m.chat_name}` : '消息详情'}
      title={m ? m.summary : '加载中…'}
      sub={m ? `${m.sender} · ${fmtTime(m.sent_at)} · ${m.source_label}` : ''}
      footer={m && (
        <>
          <span className="left">{detail?.tasks?.filter((t: any) => t.status === 'pending').length || 0} 项待跟进</span>
          {m.ingest_status === 'review' && <button className="btn ghost" onClick={ignore} disabled={actionBusy}>忽略</button>}
          {m.ingest_status === 'failed' && <button className="btn ghost" onClick={retry} disabled={actionBusy}>重试解析</button>}
          {m.ingest_status === 'ignored' && <button className="btn ghost" onClick={restore} disabled={actionBusy}>恢复</button>}
          {['review', 'failed'].includes(m.ingest_status) && <button className="btn solid" onClick={confirm} disabled={busy || actionBusy}>确认写入台账</button>}
          <button className="btn ghost" onClick={onClose}>关闭</button>
        </>
      )}
    >
      {!detail ? <Loading text="读取消息与解析结果…" /> : (
        <div className="split">
          <div className="msgcol">
            <div className="msg">
              <span className="meta">{m.chat_name} · {m.sender} · {fmtTime(m.sent_at)}</span>
              <div className="msgtext">{m.content}</div>
            </div>
            {m.attachment && <div className="note">附件：{m.attachment.name || '简历文件'}</div>}
            <div className="ctx">
              <div className="cth">证据原文（模型用于抽取的片段）</div>
              <div className="evidence">{draft?.evidence_quote || m.content}<span className="src">source: {m.chat_name} / {m.id}</span></div>
            </div>
            <div className="ctx">
              <div className="cth">同会话上下文（演示）</div>
              <div className="cm2"><span>09:42</span><span>这周面试安排我晚点发群里，先按候选人逐个确认。</span></div>
              <div className="cm2"><span>09:45</span><span>收到，简历我看过了，前端这个项目匹配度不错。</span></div>
              <div className="cm2 hit"><span>{fmtTime(m.sent_at, false)}</span><span>{m.content}</span></div>
            </div>
            <div className="ctx">
              <div className="cth">解析元数据</div>
              <div className="cm2"><span>引擎</span><span>{meta.provider.name} · prompt {meta.versions.prompt_version}</span></div>
              <div className="cm2"><span>耗时</span><span className="mono">0.42s（演示值）</span></div>
              <div className="cm2"><span>去重键</span><span className="mono">{m.dedup_key || '—'}</span></div>
            </div>
          </div>

          <div className="msgcol">
            <div className="parse">
              <div className="pgroup">
                <div className="gh"><span>对象</span><span>置信度</span></div>
                <div className="gb">
                  <div className="field">
                    <span className="fk">候选人</span>
                    <input value={ov.candidate_name || ''} readOnly />
                    <Conf value={draft?.candidate?.confidence} />
                  </div>
                  <div className="field">
                    <span className="fk">应聘岗位</span>
                    <select value={ov.job_id || ''} onChange={(e) => setOv({ ...ov, job_id: e.target.value })}>
                      <option value="">待选择</option>
                      {jobs.map((j: any) => <option key={j.id} value={j.id}>{j.job_title}</option>)}
                    </select>
                    <Conf value={draft?.job?.confidence} />
                  </div>
                </div>
              </div>

              <div className="pgroup">
                <div className="gh"><span>招聘事件</span><span>置信度</span></div>
                <div className="gb">
                  <div className="field">
                    <span className="fk">阶段</span>
                    <select value={ov.stage || ''} onChange={(e) => setOv({ ...ov, stage: e.target.value })}>
                      <option value="">不改变</option>
                      {stageOptions.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                    <Conf value={draft?.stage?.confidence} />
                  </div>
                  <div className="field">
                    <span className="fk">轮次</span>
                    <select value={ov.round || ''} onChange={(e) => setOv({ ...ov, round: e.target.value })}>
                      <option value="">未识别</option>
                      {roundOptions.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                    <Conf value={draft?.round?.confidence} />
                  </div>
                  <div className="field">
                    <span className="fk">结果</span>
                    <select value={ov.result || ''} onChange={(e) => setOv({ ...ov, result: e.target.value })}>
                      <option value="">未提及</option>
                      {resultOptions.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                    <Conf value={draft?.result?.confidence} />
                  </div>
                  <div className="field">
                    <span className="fk">日期</span>
                    <input type="date" value={ov.schedule_date || ''} onChange={(e) => setOv({ ...ov, schedule_date: e.target.value })} />
                    <Conf value={draft?.scheduled_at?.confidence} />
                  </div>
                  <div className="field">
                    <span className="fk">时刻</span>
                    <input type="time" value={ov.schedule_time || ''} onChange={(e) => setOv({ ...ov, schedule_time: e.target.value })} />
                    <span className="conf">可补</span>
                  </div>
                </div>
              </div>

              {draft?.evaluation && (
                <div className="pgroup">
                  <div className="gh"><span>面试评价</span><span>{draft.evaluation.overall_rating ? `评分 ${draft.evaluation.overall_rating}/5` : '原文抽取'}</span></div>
                  <div className="gb">
                    <div className="note">{draft.evaluation.summary || draft.evaluation.raw_comment || draft.evaluation.overall_comment || '见证据原文'}</div>
                    {evalDims.length > 0 && (
                      <div className="evaldims">
                        {evalDims.map((d: any, i: number) => (
                          <div className="evaldim" key={d.name || d.dimension || i}>
                            <div className="en">{d.name || d.dimension || '评分'}</div>
                            <div className="ev"><b>{d.score}/5</b><span>{d.note}</span></div>
                          </div>
                        ))}
                      </div>
                    )}
                    {(evalStrengths.length > 0 || evalRisks.length > 0) && (
                      <div className="evaltags">
                        {evalStrengths.map((x: string) => <span key={`s-${x}`}>优势 · {x}</span>)}
                        {evalRisks.map((x: string) => <span key={`r-${x}`}>风险 · {x}</span>)}
                      </div>
                    )}
                    <div className="muted">建议：{meta.labels.recommendation?.[draft.evaluation.recommendation] || draft.evaluation.recommendation || '未给出'}</div>
                  </div>
                </div>
              )}

              {detail.tasks?.length > 0 && (
                <div className="pgroup">
                  <div className="gh"><span>待跟进项</span><span>{detail.tasks.filter((t: any) => t.status === 'pending').length} 项未关闭</span></div>
                  <div className="gb">
                    {detail.tasks.map((t: any) => (
                      <div className="tko" key={t.id}>
                        <div className="r1"><b>{t.task_label}</b><span className="mono">{t.field_label || t.conflict_type || ''}</span><span className={`chip ${t.status === 'pending' ? 'amber' : 'green'}`}>{t.status === 'pending' ? '待处理' : '已关闭'}</span></div>
                        <div className="r2">{t.reason}</div>
                        {t.status === 'pending' && <div className="btns"><button className="btn ghost" onClick={() => resolveTask(t.id)}>就地关闭</button></div>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pgroup">
                <div className="gh"><span>写入去向</span><span>确认后执行</span></div>
                <div className="gb">
                  <div className="cm3"><span>台账</span><span>{ov.job_id ? jobs.find((j: any) => j.id === ov.job_id)?.job_title : '待选岗位'}</span><span className="to">→</span><span className="new">{ov.stage ? meta.labels.stage[ov.stage] : '仅记录事件'}</span></div>
                  <div className="cm3"><span>腾讯文档</span><span className="muted">后台排队写回</span><span className="to">→</span><span className="new">同步日志</span></div>
                  <div className="cm3"><span>未决项</span><span className="muted">低置信 / 缺时间</span><span className="to">→</span><span className="muted">待跟进</span></div>
                </div>
              </div>

              {draft?.issues?.length > 0 && (
                <div className="errbox" style={{ padding: 12 }}>
                  <b>模型提示 {draft.issues.length} 项</b>
                  {draft.issues.map((it: any, i: number) => <p key={i}>{it.suggestion || it.evidence}</p>)}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </Drawer>
  )
}


function IngestModal({ open, mode, onClose, onDone }: {
  open: boolean
  mode: 'manual' | 'import' | null
  onClose: () => void
  onDone: (msg: string) => void
}) {
  const toast = useToast()
  const [content, setContent] = useState('')
  const [sender, setSender] = useState('周敏')
  const [chatName, setChatName] = useState('')
  const [sourceType, setSourceType] = useState('manual')
  const [importText, setImportText] = useState('')
  const [fileName, setFileName] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setContent(''); setSender('周敏'); setChatName(''); setSourceType('manual')
    setImportText(''); setFileName(''); setBusy(false)
  }, [open, mode])

  const importLines = importText.split(/\r?\n/).map((x) => x.trim()).filter(Boolean)

  const submit = async () => {
    if (busy) return
    setBusy(true)
    try {
      if (mode === 'import') {
        if (!importLines.length) { toast('请粘贴或选择要导入的消息'); return }
        let ok = 0
        const errors: string[] = []
        for (const line of importLines) {
          try {
            await http.post('/messages/ingest', { content: line, source_type: 'doc_import', chat_name: '批量导入', sender: '导入' })
            ok++
          } catch (e: any) { errors.push(e.message) }
        }
        onDone(`导入完成：成功 ${ok} 条${errors.length ? `，失败 ${errors.length} 条` : ''}`)
      } else {
        if (!content.trim()) { toast('请输入消息内容'); return }
        await http.post('/messages/ingest', {
          content: content.trim(), source_type: sourceType,
          chat_name: chatName.trim() || (sourceType === 'manual' ? '手动录入' : '招聘群'),
          sender: sender.trim() || '周敏',
        })
        onDone('已手动录入并解析')
      }
    } catch (e: any) { toast(e.message) } finally { setBusy(false) }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={mode === 'import' ? '批量导入消息' : '手动录入消息'}
      footer={<>
        <button className="btn ghost" onClick={onClose}>取消</button>
        <button className="btn solid" onClick={submit} disabled={busy}>{busy ? '解析中…' : mode === 'import' ? `导入 ${importLines.length} 条` : '录入并解析'}</button>
      </>}
    >
      <p className="muted" style={{ marginBottom: 12 }}>
        {mode === 'import'
          ? '支持 TXT / CSV / MD 文本，一行一条消息；导入后统一进入「待确认」，再由人工核对。'
          : '用于电话沟通、线下转述等未进入企业微信的消息；提交后立即走 AI 解析，低置信内容会留在待确认。'}
      </p>

      {mode === 'import' ? (
        <>
          <div className="row wrap" style={{ marginBottom: 10 }}>
            <input type="file" accept=".txt,.csv,.md,text/plain" onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              setFileName(f.name)
              setImportText(await f.text())
            }} />
            {fileName && <span className="chip grey">{fileName}</span>}
            <span className="muted" style={{ marginLeft: 'auto' }}>已识别 {importLines.length} 条</span>
          </div>
          <textarea className="inp" style={{ width: '100%', height: 240, padding: 10, lineHeight: 1.7 }} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder={'每行一条消息，例如：\n林嘉树二面安排在周四下午，面试官王臻\n陈星澜简历先放着，下周约初面'} />
        </>
      ) : (
        <>
          <div className="row wrap" style={{ marginBottom: 10 }}>
            <label className="row" style={{ gap: 6 }}>来源
              <select className="sel" value={sourceType} onChange={(e) => setSourceType(e.target.value)}>
                <option value="manual">手动录入</option>
                <option value="wecom_group">群聊</option>
                <option value="wecom_direct">单聊</option>
              </select>
            </label>
            <label className="row" style={{ gap: 6 }}>会话
              <input className="inp" value={chatName} onChange={(e) => setChatName(e.target.value)} placeholder={sourceType === 'manual' ? '手动录入' : '招聘-前端'} style={{ width: 160 }} />
            </label>
            <label className="row" style={{ gap: 6 }}>发送人
              <input className="inp" value={sender} onChange={(e) => setSender(e.target.value)} style={{ width: 120 }} />
            </label>
          </div>
          <textarea className="inp" style={{ width: '100%', height: 180, padding: 10, lineHeight: 1.7 }} value={content} onChange={(e) => setContent(e.target.value)} placeholder="粘贴或输入招聘消息，例如：林嘉树二面安排在周四下午，面试官王臻，麻烦同步到系统" />
          <p className="note" style={{ marginTop: 8 }}>提示：内容会按招聘语料自动抽取候选人、岗位、阶段、时间与面试评价；无法确定的字段会列在「待跟进」。</p>
        </>
      )}
    </Modal>
  )
}
