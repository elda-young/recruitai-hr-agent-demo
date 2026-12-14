import { useCallback, useEffect, useMemo, useState } from 'react'
import { downloadCsv, fmtDate, fmtTime, go, http, qs } from '../api'
import { useMeta, useHashRoute } from '../context'
import { Empty, ErrBox, KV, Loading, Modal, PageHead, Score, StageTag, useToast } from '../components/ui'

const RESUME_LABEL: Record<string, string> = { parsed: '已解析', pending: '待解析', failed: '解析失败', parsing: '解析中' }
const SOURCE_LABEL: Record<string, string> = { referral: '内推', wecom_group: '群聊', wecom_direct: '单聊', job_board: '招聘网站', manual: '手工录入', doc_import: '文档导入' }

function asList(v: any): any[] {
  if (Array.isArray(v)) return v
  if (typeof v === 'string') {
    try { const parsed = JSON.parse(v); return Array.isArray(parsed) ? parsed : [] } catch { return [] }
  }
  return []
}

export default function Candidates({ id }: { id?: string }) {
  return id ? <CandidateDetail id={id} /> : <CandidateList />
}

function CandidateList() {
  const meta = useMeta()
  const toast = useToast()
  const route = useHashRoute()
  const [filters, setFilters] = useState<any>({
    q: route.params.get('q') || '',
    stage: route.params.get('stage') || '',
    job_id: route.params.get('job_id') || '',
    min: route.params.get('min') || '',
    max: route.params.get('max') || '',
    resume_status: '',
    evaluation: '',
    sort: 'updated',
  })
  const [page, setPage] = useState(1)
  const [data, setData] = useState<any>(null)
  const [jobs, setJobs] = useState<any[]>([])
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(true)
  const [uploadFor, setUploadFor] = useState<string | null>(null)

  useEffect(() => { http.get('/jobs').then((d) => setJobs(d.items)).catch(() => {}) }, [])
  const load = useCallback(() => {
    setLoading(true); setErr('')
    http.get(`/applications${qs({ ...filters, page, size: 20 })}`)
      .then(setData).catch((e) => setErr(e.message)).finally(() => setLoading(false))
  }, [filters, page])
  useEffect(() => { load() }, [load])

  const stages = Object.entries(meta.labels.stage || {}) as [string, string][]
  const totalPages = Math.max(1, Math.ceil((data?.total || 0) / 20))
  const setF = (k: string, v: string) => { setPage(1); setFilters((f: any) => ({ ...f, [k]: v })) }

  return (
    <>
      <PageHead
        title="候选人管理"
        sub={<>按「候选人 × 岗位申请」展示 · 共 {data?.total ?? '…'} 条申请 · 分母按岗位申请统计</>}
        acts={<>
          <button className="btn ghost" onClick={() => downloadCsv('applications')}>导出当前台账</button>
          <button className="btn solid" onClick={() => setUploadFor((data?.items?.[0]?.candidate_id) || '')}>导入简历</button>
        </>}
      />

      <div className="bar">
        <input className="inp" style={{ minWidth: 170 }} value={filters.q} onChange={(e) => setF('q', e.target.value)} placeholder="搜候选人 / 岗位" />
        <select className="sel" value={filters.stage} onChange={(e) => setF('stage', e.target.value)}>
          <option value="">全部阶段</option>
          {stages.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="sel" value={filters.job_id} onChange={(e) => setF('job_id', e.target.value)}>
          <option value="">全部岗位</option>
          {jobs.map((j) => <option key={j.id} value={j.id}>{j.job_title}</option>)}
        </select>
        <select className="sel" value={`${filters.min}-${filters.max}`} onChange={(e) => {
          const v = e.target.value
          if (v === '') { setF('min', ''); setF('max', '') }
          else { const [min, max] = v.split('-'); setPage(1); setFilters((f: any) => ({ ...f, min, max })) }
        }}>
          <option value="">全部匹配区间</option>
          <option value="80-100">≥80</option>
          <option value="60-79">60–79</option>
          <option value="0-59">&lt;60</option>
        </select>
        <select className="sel" value={filters.evaluation} onChange={(e) => setF('evaluation', e.target.value)}>
          <option value="">全部评价状态</option>
          <option value="missing">缺评价</option>
          <option value="has">有评价</option>
        </select>
        <select className="sel" value={filters.sort} onChange={(e) => setF('sort', e.target.value)}>
          <option value="updated">按最近更新</option>
          <option value="score">按匹配分</option>
          <option value="stage">按阶段进度</option>
        </select>
        <button className="btn quiet" onClick={() => { setFilters({ q: '', stage: '', job_id: '', min: '', max: '', resume_status: '', evaluation: '', sort: 'updated' }); setPage(1) }}>重置</button>
      </div>

      {loading ? <Loading /> : err ? <ErrBox msg={err} retry={load} /> : (
        <>
          <table>
            <colgroup><col style={{ width: 160 }} /><col /><col style={{ width: 92 }} /><col style={{ width: 104 }} /><col style={{ width: 80 }} /><col style={{ width: 92 }} /><col style={{ width: 104 }} /></colgroup>
            <thead><tr><th>候选人</th><th>应聘岗位</th><th>匹配度</th><th>当前阶段</th><th>简历状态</th><th>面试评价</th><th>最近更新</th></tr></thead>
            <tbody>
              {(data?.items || []).map((a: any) => (
                <tr key={a.id} onClick={() => go(`/candidates/${a.id}`)}>
                  <td className="who-cell">{a.name}<em>{a.current_company || a.city}</em></td>
                  <td>{a.job_title}<div className="muted">{a.department}</div></td>
                  <td><Score value={a.match_score} />{a.high_review && <span className="chip amber" style={{ marginLeft: 5 }}>待核</span>}</td>
                  <td><StageTag stage={a.current_stage} label={a.stage_label} /></td>
                  <td><span className={`chip ${a.resume_status === 'parsed' ? 'green' : a.resume_status === 'failed' ? 'red' : 'amber'}`}>{RESUME_LABEL[a.resume_status] || '—'}</span></td>
                  <td>{a.evaluation_gaps > 0 ? <span className="chip amber">缺 {a.evaluation_gaps}</span> : a.evaluation_count > 0 ? <span className="chip green">{a.evaluation_count} 份</span> : <span className="muted">无</span>}</td>
                  <td className="muted">{fmtTime(a.updated_at)}</td>
                </tr>
              ))}
              {!data?.items?.length && <tr><td colSpan={7}><Empty title="没有符合条件的申请">调整筛选，或到「消息收件箱」模拟一条招聘消息。</Empty></td></tr>}
            </tbody>
          </table>
          <div className="tfoot-row">
            <span>共 {data?.total || 0} 条申请 · 第 {page}/{totalPages} 页</span>
            <span className="pager">
              <button disabled={page <= 1} onClick={() => setPage(page - 1)}>‹</button>
              <button className="on">{page}</button>
              <button disabled={page >= totalPages} onClick={() => setPage(page + 1)}>›</button>
            </span>
          </div>
        </>
      )}

      <p className="note line">匹配度含 JD 版本与简历版本；阶段列按 PRD 8.1.4 的阶段色编码。所有候选人均为虚构演示数据。</p>
      <ResumeModal open={!!uploadFor} candidateId={uploadFor || ''} applicationId={data?.items?.[0]?.id || ''} onClose={() => setUploadFor(null)} onDone={() => { setUploadFor(null); toast('简历已解析'); load() }} />
    </>
  )
}

function CandidateDetail({ id }: { id: string }) {
  const meta = useMeta()
  const toast = useToast()
  const [data, setData] = useState<any>(null)
  const [err, setErr] = useState('')
  const [tab, setTab] = useState('basic')
  const [busy, setBusy] = useState(false)
  const [upload, setUpload] = useState(false)

  const load = useCallback(() => {
    setErr('')
    http.get(`/applications/${id}`).then(setData).catch((e) => setErr(e.message))
  }, [id])
  useEffect(() => { load() }, [load])

  if (err) return <><PageHead title="候选人详情" acts={<button className="btn ghost" onClick={() => go('/candidates')}>← 返回列表</button>} /><ErrBox msg={err} retry={load} /></>
  if (!data) return <Loading text="加载候选人档案…" />

  const { application: a, candidate: c, job, resume, match } = data
  const parsed = resume?.parsed_content || {}
  const sourceLabel = SOURCE_LABEL[c.source_type] || c.source_type || '渠道'
  const educationList = asList(parsed.education)

  const recompute = async () => {
    setBusy(true)
    try { const r = await http.post(`/applications/${id}/match`); toast(`匹配已重算：${r.match_score} 分`); load() }
    catch (e: any) { toast(e.message) } finally { setBusy(false) }
  }

  return (
    <>
      <PageHead
        title={c.name}
        sub={<>{a.job_title} · {job.department} · 申请 {a.id.slice(-6)} · 负责人 {a.owner_name}</>}
        acts={<>
          <button className="btn ghost" onClick={() => go('/candidates')}>← 返回列表</button>
          <button className="btn ghost" onClick={() => setUpload(true)}>上传新简历</button>
          <button className="btn solid" onClick={recompute} disabled={busy}>{busy ? '计算中…' : '重新计算匹配'}</button>
        </>}
      />

      <div className="row wrap mt12">
        <StageTag stage={a.current_stage} label={a.stage_label} />
        <span className={`chip ${a.application_status === 'active' ? 'green' : a.application_status === 'hired' ? 'green' : 'grey'}`}>{a.status_label}</span>
        <span className="chip">{c.city}</span>
        <span className="chip">{sourceLabel}</span>
        {asList(c.tags).map((t: string) => <span className="chip grey" key={t}>{t}</span>)}
        <span className="muted" style={{ marginLeft: 'auto' }}>最近更新 {fmtTime(a.updated_at)}</span>
      </div>

      <div className="statusbar">
        <span>匹配 <Score value={a.match_score} /></span>
        <span className="sep" style={{ width: 1, height: 14, background: 'var(--line)' }} />
        <span>JD {match?.jd_version || job.current_jd_version} · 简历 {resume?.version_no ? `v${resume.version_no}` : '—'}</span>
        <span className="sep" style={{ width: 1, height: 14, background: 'var(--line)' }} />
        <span>{a.match_score >= 80 ? '高匹配池' : a.match_score >= 60 ? '可继续沟通' : '匹配偏低'}</span>
        {match?.review_required && <span className="chip amber">高分待核 {match.not_found_count} 项</span>}
        <span style={{ marginLeft: 'auto' }} className="muted">匹配由规则引擎计算，模型只给状态，分数后端加权求和</span>
      </div>

      <div className="idcard mt12">
        <KV rows={[
          ['姓名', c.name], ['手机号（脱敏）', c.phone || '—'],
          ['邮箱', c.email || '—'], ['当前公司', c.current_company || '—'],
          ['城市', c.city || '—'], ['工作年限', c.years_of_experience != null ? `${c.years_of_experience} 年` : parsed.experience_years != null ? `约 ${parsed.experience_years} 年` : '—'],
          ['最高学历', c.highest_degree || educationList[0]?.degree || '—'], ['来源', sourceLabel],
          ['归属 HR', c.owner_name || '—'], ['创建时间', fmtTime(c.created_at)],
        ]} />
      </div>

      {match ? (
        <div className="report">
          <div className="rscore">
            <div className="muted">综合匹配</div>
            <div className="big">{match.match_score}</div>
            <div className="muted">满分 100 · 规则 {match.rule_config_version}</div>
            <div className="mt8">{match.match_score >= 80 ? <span className="chip green">高匹配</span> : <span className="chip amber">待评估</span>}</div>
            <div className="muted mt8">生成于 {fmtTime(match.generated_at)}</div>
          </div>
          <div className="rbody">
            <div className="spread"><b>五维匹配</b><span className="muted">权重合计 100%</span></div>
            <div className="dim5">
              {(match.dimensions || []).map((d: any) => (
                <div className="d" key={d.key || d.dimension}>
                  <span>{d.dimension}</span>
                  <span className="t"><i style={{ width: `${Math.max(2, d.score)}%` }} /></span>
                  <span className="num">{Math.round(d.score)}</span>
                  <span className="muted">×{Math.round((d.weight || 0) * 100)}%</span>
                  <span className={`chip ${d.status === 'matched' ? 'green' : d.status === 'not_met' ? 'red' : d.status === 'not_found' ? 'amber' : 'grey'}`}>{d.status === 'matched' ? '满足' : d.status === 'partial' ? '部分' : d.status === 'not_met' ? '不满足' : d.status === 'not_found' ? '未提及' : d.status}</span>
                </div>
              ))}
            </div>
            <div className="grid2 mt12">
              <div><span className="lbl">优势</span><ul style={{ paddingLeft: 16, fontSize: 12 }}>{(match.strengths || []).map((s: string, i: number) => <li key={i}>{s}</li>)}</ul></div>
              <div><span className="lbl">差距 / 风险</span><ul style={{ paddingLeft: 16, fontSize: 12 }}>{(match.gaps || []).map((s: string, i: number) => <li key={i}>{s}</li>)}</ul></div>
            </div>
          </div>
        </div>
      ) : <Empty title="还没有匹配报告"><button className="btn solid mt12" onClick={recompute}>立即计算</button></Empty>}

      <div className="tabs">
        {[['basic', '基本信息', ''], ['resume', '简历', resume ? `v${resume.version_no}` : ''], ['apply', '申请', `${data.interviews.length}`], ['timeline', '时间线', `${data.events.length}`]].map(([k, v, n]) => (
          <div key={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{v}{n ? <span className="c">{n}</span> : null}</div>
        ))}
      </div>

      {tab === 'basic' && (
        <div className="pane on">
          <div className="grid2 mt12">
            <div><div className="secthead" style={{ marginTop: 0 }}><h2>教育与经历</h2></div>
              {asList(parsed.education).map((e: any, i: number) => <div className="eval" key={i}><b>{e.school || '—'}</b> · {e.degree || ''}<div className="muted">{e.major || ''} {e.start && `${e.start} - ${e.end || '至今'}`}</div></div>)}
              {asList(parsed.experiences).slice(0, 4).map((e: any, i: number) => <div className="eval" key={i}><b>{e.company || '—'}</b> · {e.title || ''}<div className="muted">{e.start || ''} - {e.end || '至今'}</div><div style={{ fontSize: 12, marginTop: 4 }}>{e.description || ''}</div></div>)}
            </div>
            <div>
              <div className="secthead" style={{ marginTop: 0 }}><h2>技能与项目</h2></div>
              <div className="row wrap">{asList(parsed.skills?.technical).map((s: string) => <span className="chip green" key={s}>{s}</span>)}</div>
              <div className="mt12">{asList(parsed.projects).slice(0, 3).map((p: any, i: number) => <div className="eval" key={i}><b>{p.name || '项目'}</b><div style={{ fontSize: 12, marginTop: 4 }}>{p.description || ''}</div></div>)}</div>
            </div>
          </div>
        </div>
      )}

      {tab === 'resume' && (
        <div className="pane on">
          {!resume ? <Empty title="没有简历"><button className="btn solid mt12" onClick={() => setUpload(true)}>上传简历</button></Empty> : (
            <>
              <div className="row mt12"><span className="chip green">解析置信度 {Math.round((resume.parse_confidence || 0) * 100)}%</span><span className="chip">{RESUME_LABEL[resume.parse_status] || resume.parse_status}</span><span className="muted">{resume.file_name} · v{resume.version_no} · {fmtTime(resume.uploaded_at)}</span></div>
              <div className="grid2 mt12">
                <div className="cardbox"><div className="lbl">基本信息</div><pre style={{ fontSize: 12, whiteSpace: 'pre-wrap', marginTop: 6 }}>{JSON.stringify(parsed.basic || {}, null, 2)}</pre></div>
                <div className="cardbox"><div className="lbl">技能</div><pre style={{ fontSize: 12, whiteSpace: 'pre-wrap', marginTop: 6 }}>{JSON.stringify(parsed.skills || {}, null, 2)}</pre></div>
              </div>
              <div className="cardbox mt12"><div className="lbl">完整解析 JSON（演示：真实接入时由模型抽取）</div><pre style={{ fontSize: 12, whiteSpace: 'pre-wrap', marginTop: 6, maxHeight: 360, overflow: 'auto' }}>{JSON.stringify(parsed, null, 2)}</pre></div>
            </>
          )}
        </div>
      )}

      {tab === 'apply' && (
        <div className="pane on">
          <div className="secthead" style={{ marginTop: 12 }}><h2>面试记录</h2><span className="hint">共 {data.interviews.length} 场</span></div>
          <table className="mini-table">
            <colgroup><col style={{ width: 90 }} /><col style={{ width: 140 }} /><col /><col style={{ width: 100 }} /><col style={{ width: 86 }} /></colgroup>
            <thead><tr><th>轮次</th><th>时间</th><th>面试官</th><th>状态</th><th>结果</th></tr></thead>
            <tbody>
              {data.interviews.map((i: any) => (
                <tr key={i.id}>
                  <td>{i.round_label}</td>
                  <td className="num">{fmtTime(i.scheduled_at)}</td>
                  <td>{i.interviewer_names || '—'}</td>
                  <td><span className={`chip ${i.interview_status === 'completed' ? 'green' : i.interview_status === 'cancelled' ? 'red' : 'blue'}`}>{i.status_label}</span></td>
                  <td>{i.result_label}</td>
                </tr>
              ))}
              {!data.interviews.length && <tr><td colSpan={5} className="muted">暂无面试安排</td></tr>}
            </tbody>
          </table>

          <div className="secthead"><h2>面试评价</h2><span className="hint">共 {data.evaluations.length} 份</span></div>
          {data.evaluations.map((e: any) => (
            <div className="evalcard" key={e.id}>
              <div className="eh"><span>{e.round_label} · {e.interviewer_name} · {fmtTime(e.evaluated_at)}</span><span className={`chip ${e.recommendation === 'strong_yes' || e.recommendation === 'yes' ? 'green' : 'amber'}`}>{e.recommendation_label}</span></div>
              <div className="eb">{e.overall_comment}<div className="muted mt8">优势：{asList(e.strengths).join('；')}　改进：{asList(e.improvement_areas).join('；')}</div></div>
            </div>
          ))}
          {!data.evaluations.length && <Empty title="还没有面试评价">评价可从收件箱的消息解析写入。</Empty>}
        </div>
      )}

      {tab === 'timeline' && (
        <div className="pane on">
          <div className="secthead" style={{ marginTop: 12 }}><h2>招聘事件时间线</h2><span className="hint">含 AI 解析与人工操作</span></div>
          <ul className="timeline">
            {data.events.map((e: any) => (
              <li key={e.id}>
                <span className="t">{fmtDate(e.occurred_at)}<br />{e.normalized_time || ''}</span>
                <span className="e"><b>{e.event_label}</b>{e.round_label ? ` · ${e.round_label}` : ''}{e.result_label ? ` · ${e.result_label}` : ''}<div className="muted">{e.evidence || e.reason || ''}</div></span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ResumeModal open={upload} candidateId={c.id} applicationId={a.id} onClose={() => setUpload(false)} onDone={() => { setUpload(false); load(); toast('简历已解析，匹配已重算') }} />
      <span style={{ display: 'none' }}>{meta.provider.name}</span>
    </>
  )
}

function ResumeModal({ open, candidateId, applicationId, onClose, onDone }: any) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (!candidateId) return toast('请选择候选人')
    if (!text.trim()) return toast('请粘贴简历文本')
    setBusy(true)
    try {
      const r = await http.post(`/candidates/${candidateId}/resumes`, { text, file_name: '演示简历.txt' })
      if (applicationId) await http.post(`/applications/${applicationId}/match`).catch(() => {})
      void r
      onDone()
    } catch (e: any) { toast(e.message) } finally { setBusy(false) }
  }
  return (
    <Modal open={open} onClose={onClose} wide title="导入简历（演示：粘贴文本 → 模型抽取 → 重算匹配）"
      footer={<><button className="btn ghost" onClick={onClose}>取消</button><button className="btn solid" onClick={submit} disabled={busy}>{busy ? '解析中…' : '解析并保存'}</button></>}>
      <p className="muted" style={{ marginBottom: 8 }}>真实产品支持 PDF / Word 上传；演示版用文本模拟抽取，输出学历、年限、技能与项目。</p>
      <textarea className="jdtext" style={{ minHeight: 260 }} value={text} onChange={(e) => setText(e.target.value)} placeholder="粘贴简历文本，例如：\n张一凡，本科，5 年工作经验，熟悉 React、TypeScript、Node.js，曾负责企业服务 SaaS 前端架构……" />
    </Modal>
  )
}

