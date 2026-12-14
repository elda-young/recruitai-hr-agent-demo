import { useCallback, useEffect, useState } from 'react'
import { fmtTime, http } from '../api'
import { useMeta } from '../context'
import { ErrBox, KV, Loading, Modal, PageHead, Score, StageTag, useToast } from '../components/ui'

const SAMPLE_JD = `高级前端工程师（招聘协同产品）
部门：研发部 · 成都 · 3-5 年 · 本科及以上

职责：
1. 负责招聘协同产品 Web 端架构与核心模块开发；
2. 建设前端工程化体系与组件库，保障交付质量；
3. 与产品、设计协作，持续优化招聘工作台体验。

要求：
1. 熟悉 React、TypeScript，具备 3-5 年相关经验；
2. 熟悉 Node.js、数据可视化，有 B 端 SaaS 经验优先；
3. 本科及以上学历，沟通协作能力强。`

export default function Jobs() {
  const meta = useMeta()
  const toast = useToast()
  const [status, setStatus] = useState('all')
  const [jobs, setJobs] = useState<any[]>([])
  const [selected, setSelected] = useState<string>('')
  const [detail, setDetail] = useState<any>(null)
  const [apps, setApps] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [jdOpen, setJdOpen] = useState(false)
  const [newOpen, setNewOpen] = useState(false)

  const loadJobs = useCallback(() => {
    setLoading(true); setErr('')
    http.get(`/jobs?status=${status}`).then((d) => {
      setJobs(d.items)
      if (!selected || !d.items.some((j: any) => j.id === selected)) setSelected(d.items[0]?.id || '')
    }).catch((e) => setErr(e.message)).finally(() => setLoading(false))
  }, [status, selected])

  useEffect(() => { loadJobs() }, [status]) // eslint-disable-line

  const loadDetail = useCallback(() => {
    if (!selected) { setDetail(null); return }
    http.get(`/jobs/${selected}`).then(setDetail).catch((e) => setErr(e.message))
    http.get(`/applications?job_id=${selected}&size=6`).then((d) => setApps(d.items)).catch(() => {})
  }, [selected])
  useEffect(() => { loadDetail() }, [loadDetail])

  const job = detail?.job
  const jd = detail?.current_jd?.parsed_content

  return (
    <>
      <PageHead
        title="岗位管理"
        sub={<>共 {jobs.length} 个岗位 · 招聘中 {jobs.filter((j) => j.job_status === 'recruiting').length} · 暂停 {jobs.filter((j) => j.job_status === 'paused').length} · 关闭 {jobs.filter((j) => j.job_status === 'closed').length}（关闭后只读，保留历史申请）</>}
        acts={<>
          <button className="btn ghost" onClick={() => setJdOpen(true)} disabled={!job}>AI 解析 JD</button>
          <button className="btn solid" onClick={() => setNewOpen(true)}>新建岗位</button>
        </>}
      />

      <div className="bar">
        {[['all', '全部'], ['recruiting', '招聘中'], ['paused', '暂停'], ['closed', '已关闭']].map(([k, v]) => (
          <button key={k} className={`btn ${status === k ? 'solid' : 'ghost'}`} onClick={() => setStatus(k)}>{v}</button>
        ))}
        <span className="lbl" style={{ marginLeft: 'auto' }}>点左侧岗位切换详情 · JD 解析结果可人工确认后生成新版本</span>
      </div>

      {loading ? <Loading /> : err ? <ErrBox msg={err} retry={loadJobs} /> : (
        <div className="jobs">
          <div className="joblist">
            {jobs.map((j) => (
              <div key={j.id} className={`jrow ${selected === j.id ? 'on' : ''}`} onClick={() => setSelected(j.id)}>
                <div className="l1"><span>{j.job_title}</span><span className={`chip ${j.job_status === 'recruiting' ? 'green' : j.job_status === 'paused' ? 'amber' : 'grey'}`}>{j.status_label}</span></div>
                <div className="l2"><span>{j.department} · 申请 {j.applications}</span><span>高匹配 {j.high_matches || 0}</span></div>
              </div>
            ))}
            {!jobs.length && <div className="empty"><b>没有岗位</b><p>切换状态或新建一个岗位。</p></div>}
          </div>

          <div className="jdetail">
            {!job ? <Loading text="选择一个岗位查看详情" /> : (
              <>
                <div className="spread">
                  <div>
                    <h2 style={{ fontSize: 19 }}>{job.job_title}</h2>
                    <div className="muted mt8">{job.department} · {job.location} · 招聘 {job.headcount} 人 · JD {job.current_jd_version}</div>
                  </div>
                  <div className="row">
                    <span className={`chip ${job.job_status === 'recruiting' ? 'green' : job.job_status === 'paused' ? 'amber' : 'grey'}`}>{job.status_label}</span>
                    <span className="chip">负责人 {job.recruiter_name}</span>
                    <span className="chip">用人经理 {job.hiring_manager_name}</span>
                  </div>
                </div>

                <div className="kvline">
                  <span><b>申请</b><em className="num">{detail.counts.applications}</em></span>
                  <span><b>高匹配</b><em className="num">{detail.counts.high_matches}</em></span>
                  <span><b>平均分</b><em className="num">{detail.counts.avg_score}</em></span>
                  <span><b>必备技能</b><em>{job.required_skills.join(' / ')}</em></span>
                  <span><b>经验</b><em>{job.experience_requirement}</em></span>
                  <span><b>学历</b><em>{job.education_requirement}</em></span>
                </div>

                <div className="jdcols">
                  <div className="jdcol">
                    <h4>职责 <span>{jd?.responsibilities?.length || 0} 条</span></h4>
                    <ul>{(jd?.responsibilities || ['待 AI 解析 JD']).slice(0, 5).map((x: string, i: number) => <li key={i}><span>{x}</span></li>)}</ul>
                  </div>
                  <div className="jdcol">
                    <h4>要求 <span>{jd?.requirements?.length || 0} 条</span></h4>
                    <ul>{(jd?.requirements || ['待 AI 解析 JD']).slice(0, 5).map((x: string, i: number) => <li key={i}><span>{x}</span></li>)}</ul>
                  </div>
                  <div className="jdcol">
                    <h4>技能 <span>必备 / 加分</span></h4>
                    <ul>
                      {(jd?.skills?.required || job.required_skills).map((s: string) => <li key={s}><span>{s}</span><span>必备</span></li>)}
                      {(jd?.skills?.preferred || job.preferred_skills).map((s: string) => <li key={s}><span>{s}</span><span>加分</span></li>)}
                    </ul>
                  </div>
                  <div className="jdcol">
                    <h4>评价维度 <span>权重</span></h4>
                    <ul>
                      {(jd?.evaluation_dimensions || job.evaluation_dimensions || []).map((d: any) => <li key={d.name}><span>{d.name}</span><span>{d.weight}%</span></li>)}
                      {!jd?.evaluation_dimensions?.length && <li><span>暂无</span><span>—</span></li>}
                    </ul>
                  </div>
                </div>

                <div className="row mt12">
                  <span className="chip green">解析置信度 {Math.round((jd?.parse_confidence || 0) * 100)}%</span>
                  {jd?.review_required && <span className="chip amber">需人工复核</span>}
                  <span className="muted">版本记录 {detail.versions.length} 条 · 最新 {detail.current_jd?.jd_version}</span>
                </div>

                <div className="secthead"><h2>岗位漏斗</h2><span className="hint">按当前阶段分布</span></div>
                <div className="funnel">
                  {detail.stage_counts.map((s: any) => (
                    <div className="frow" key={s.stage}>
                      <span className="k">{s.label}</span>
                      <span className="t"><i style={{ width: `${Math.max(1, (s.count / Math.max(1, detail.counts.applications)) * 100)}%` }} /></span>
                      <span className="v">{s.count}</span>
                      <span className="p">{Math.round((s.count / Math.max(1, detail.counts.applications)) * 100)}%</span>
                    </div>
                  ))}
                </div>

                <div className="secthead"><h2>最近申请</h2><span className="hint">按匹配分排序</span></div>
                <table className="mini-table">
                  <colgroup><col style={{ width: 130 }} /><col /><col style={{ width: 64 }} /><col style={{ width: 110 }} /><col style={{ width: 80 }} /></colgroup>
                  <thead><tr><th>候选人</th><th>当前公司</th><th>匹配</th><th>阶段</th><th>最近更新</th></tr></thead>
                  <tbody>
                    {apps.map((a) => (
                      <tr key={a.id} onClick={() => { window.location.hash = `/candidates/${a.id}` }}>
                        <td className="who-cell">{a.name}</td>
                        <td>{a.current_company || '—'}</td>
                        <td><Score value={a.match_score} /></td>
                        <td><StageTag stage={a.current_stage} label={a.stage_label} /></td>
                        <td className="muted">{fmtTime(a.updated_at)}</td>
                      </tr>
                    ))}
                    {!apps.length && <tr><td colSpan={5} className="muted">暂无申请</td></tr>}
                  </tbody>
                </table>

                <div className="secthead"><h2>基础信息</h2></div>
                <KV rows={[
                  ['岗位 ID', <span className="mono">{job.id}</span>],
                  ['状态', job.status_label],
                  ['招聘负责人', job.recruiter_name],
                  ['用人经理', job.hiring_manager_name],
                  ['创建时间', fmtTime(job.created_at)],
                  ['最近更新', fmtTime(job.updated_at)],
                ]} />
              </>
            )}
          </div>
        </div>
      )}

      <JdModal
        open={jdOpen}
        onClose={() => setJdOpen(false)}
        job={job}
        raw={detail?.current_jd?.raw_text || SAMPLE_JD}
        onDone={() => { setJdOpen(false); loadDetail(); loadJobs(); toast('JD 新版本已确认并生效') }}
      />
      <NewJobModal open={newOpen} onClose={() => setNewOpen(false)} onDone={(id: string) => { setNewOpen(false); setStatus('all'); setSelected(id); loadJobs(); toast('岗位已创建（演示）') }} />
    </>
  )
}

function JdModal({ open, onClose, job, raw, onDone }: any) {
  const toast = useToast()
  const [text, setText] = useState(raw || SAMPLE_JD)
  const [parsed, setParsed] = useState<any>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (open) { setText(raw || SAMPLE_JD); setParsed(null) } }, [open, raw])

  const parse = async () => {
    setBusy(true)
    try { setParsed((await http.post(`/jobs/${job.id}/jd/parse`, { text })).parsed) }
    catch (e: any) { toast(e.message) } finally { setBusy(false) }
  }
  const confirm = async () => {
    setBusy(true)
    try { await http.post(`/jobs/${job.id}/jd/confirm`, { parsed, text }); onDone() }
    catch (e: any) { toast(e.message) } finally { setBusy(false) }
  }

  return (
    <Modal
      open={open} onClose={onClose} wide
      title={`AI 解析 JD · ${job?.job_title || ''}`}
      footer={<>
        <button className="btn ghost" onClick={onClose}>取消</button>
        <button className="btn" onClick={parse} disabled={busy}>{busy ? '解析中…' : '解析文本'}</button>
        <button className="btn solid" onClick={confirm} disabled={!parsed || busy}>确认并生成新版本</button>
      </>}
    >
      <div className="grid2">
        <div>
          <div className="lbl" style={{ marginBottom: 6 }}>JD 原文（可直接替换成你要解析的文本）</div>
          <textarea className="jdtext" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <div>
          <div className="lbl" style={{ marginBottom: 6 }}>结构化结果</div>
          {!parsed ? <div className="empty" style={{ marginTop: 0 }}><b>还没有解析</b><p>点「解析文本」，展示字段抽取、技能识别与复核提示。</p></div> : (
            <div className="stack">
              <div className="row wrap"><span className="chip green">置信度 {Math.round(parsed.parse_confidence * 100)}%</span>{parsed.review_required ? <span className="chip amber">需复核</span> : <span className="chip green">可直接确认</span>}</div>
              <div><span className="lbl">摘要</span><div>{parsed.summary || '—'}</div></div>
              <div><span className="lbl">职责</span><ul style={{ paddingLeft: 16 }}>{(parsed.responsibilities || []).map((x: string, i: number) => <li key={i} style={{ fontSize: 12 }}>{x}</li>)}</ul></div>
              <div><span className="lbl">要求</span><ul style={{ paddingLeft: 16 }}>{(parsed.requirements || []).map((x: string, i: number) => <li key={i} style={{ fontSize: 12 }}>{x}</li>)}</ul></div>
              <div className="row wrap"><span className="lbl">必备</span>{(parsed.skills?.required || []).map((s: string) => <span className="chip green" key={s}>{s}</span>)}</div>
              <div className="row wrap"><span className="lbl">加分</span>{(parsed.skills?.preferred || []).map((s: string) => <span className="chip" key={s}>{s}</span>)}</div>
              <div className="row wrap"><span className="lbl">年限</span><span>{parsed.experience_requirement || '未识别'}</span><span className="lbl">学历</span><span>{parsed.education_requirement || '未识别'}</span></div>
              {parsed.issues?.length > 0 && <div className="errbox" style={{ padding: 10 }}><b>需要人工确认 {parsed.issues.length} 项</b>{parsed.issues.map((i: any, idx: number) => <p key={idx}>{i.message}</p>)}</div>}
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}

function NewJobModal({ open, onClose, onDone }: any) {
  const toast = useToast()
  const [form, setForm] = useState<any>({ job_title: '', department: '研发部', headcount: 1, experience_requirement: '3-5 年', education_requirement: '本科及以上', location: '成都', skills: 'React, TypeScript', raw_text: SAMPLE_JD })
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (!form.job_title) return toast('请填写岗位名称')
    setBusy(true)
    try {
      const r = await http.post('/jobs', { ...form, required_skills: form.skills.split(/[，,]/).map((s: string) => s.trim()).filter(Boolean) })
      onDone(r.id)
    } catch (e: any) { toast(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal open={open} onClose={onClose} title="新建岗位" footer={<><button className="btn ghost" onClick={onClose}>取消</button><button className="btn solid" onClick={submit} disabled={busy}>创建</button></>}>
      <div className="formrow"><span>岗位名称</span><input value={form.job_title} onChange={(e) => setForm({ ...form, job_title: e.target.value })} placeholder="如：高级前端工程师" /></div>
      <div className="formrow"><span>部门</span><input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} /></div>
      <div className="formrow"><span>招聘人数</span><input type="number" min={1} value={form.headcount} onChange={(e) => setForm({ ...form, headcount: Number(e.target.value) })} /></div>
      <div className="formrow"><span>经验要求</span><input value={form.experience_requirement} onChange={(e) => setForm({ ...form, experience_requirement: e.target.value })} /></div>
      <div className="formrow"><span>学历要求</span><input value={form.education_requirement} onChange={(e) => setForm({ ...form, education_requirement: e.target.value })} /></div>
      <div className="formrow"><span>地点</span><input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></div>
      <div className="formrow"><span>必备技能</span><input value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} placeholder="逗号分隔" /></div>
      <div className="formrow"><span>JD 原文</span><textarea value={form.raw_text} onChange={(e) => setForm({ ...form, raw_text: e.target.value })} /></div>
      <p className="muted">演示版直接写入岗位与 v1 JD；真实接入时走招聘系统审批后建岗。</p>
    </Modal>
  )
}
