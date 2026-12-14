import { useState } from 'react'
import { http, go } from '../api'
import { useMeta } from '../context'
import { PageHead, useToast } from '../components/ui'

type Msg = { role: 'user' | 'bot'; text?: string; reply?: any }

export default function Assistant() {
  const meta = useMeta()
  const toast = useToast()
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>([
    { role: 'user', text: '林嘉树现在到哪一步了？' },
    {
      role: 'bot', reply: {
        title: '林嘉树 · 当前进度',
        lines: ['应聘岗位：高级前端工程师', '当前阶段：复面（二面）', '匹配度：86', '二面时间：周四下午（待补时刻）', '待处理：1 项时间缺失'],
        link: null,
      },
    },
    { role: 'user', text: '今天还有哪些待办？' },
    { role: 'bot', reply: { title: '当前待办（演示摘要）', lines: ['林嘉树：补二面具体时刻', '许慕白：复面时间缺失', '高梓宁：评价置信度偏低', '文档冲突：7 条待裁决'], link: '/inbox' } },
  ])

  const send = async () => {
    const q = input.trim()
    if (!q || busy) return
    setInput(''); setMsgs((m) => [...m, { role: 'user', text: q }]); setBusy(true)
    try {
      const r = await http.post('/assistant/query', { q })
      setMsgs((m) => [...m, { role: 'bot', reply: r }])
    } catch (e: any) { toast(e.message) } finally { setBusy(false) }
  }

  return (
    <>
      <PageHead
        title="群内助手（P1）"
        sub="企业微信群里 @助手 就能查进度、录结果；写操作一律先出待确认卡，确认后才落库"
        acts={<span className="chip grey">窄屏适配 · 卡片宽 420</span>}
      />
      <div className="wxwrap">
        <div className="wx">
          <div className="wxbar"><span>招聘-前端</span><span className="mono">14:22</span></div>
          <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--muted2)', margin: '6px 0 10px' }}>以下为演示对话，成员均为虚构</div>
          <div className="chatbox" style={{ margin: 0 }}>
            {msgs.map((m, i) => m.role === 'user' ? (
              <div className="chatline user" key={i}><div className="bubble">{m.text}</div></div>
            ) : (
              <div className="chatline" key={i}>
                <div className="replycard" style={{ maxWidth: '88%' }}>
                  <div className="rh"><span>RecruitAI 助手</span><span>只读快照</span></div>
                  <b>{m.reply.title}</b>
                  <div className="mt8">{(m.reply.lines || []).map((l: string, j: number) => <div key={j}>· {l}</div>)}</div>
                  {m.reply.link && <button className="btn ghost mt8" onClick={() => go(m.reply.link)}>查看详情</button>}
                </div>
              </div>
            ))}
            {busy && <div className="chatline"><div className="replycard">正在查询台账…</div></div>}
            <div className="chatinput">
              <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') send() }} placeholder="问进度、待办，或输入候选人姓名" />
              <button className="btn solid" onClick={send} disabled={busy}>发送</button>
            </div>
          </div>
        </div>

        <aside className="spec">
          <h3>四类卡片</h3>
          <ul>
            <li><b>查询结果</b><span>进度的只读快照：阶段、排期、停留与超时，附「查看详情」跳到候选人页</span></li>
            <li><b>待确认写入</b><span>任何写操作先出这张卡：写什么对象、哪条申请、置信度、写回后去向（台账 / 待跟进）</span></li>
            <li><b>错误提示</b><span>权限不足、阶段流转被规则拦截、对象不存在；给出下一步可执行动作，不写回</span></li>
            <li><b>回执</b><span>确认后回执事件号与申请号，并提示还缺什么（如评价未补）</span></li>
          </ul>
          <h3>四态</h3>
          <ul>
            <li><b>待确认</b><span>默认态，超时（10 分钟）后置灰不可点，需重新发起</span></li>
            <li><b>已写入</b><span>写成后 30 秒内可撤回，之后只能走台账更正</span></li>
            <li><b>已取消</b><span>用户点了取消；卡片保留，不可再确认</span></li>
            <li><b>超时</b><span>置灰并标「已过期」，避免误点旧卡写错数据</span></li>
          </ul>
          <h3>边界</h3>
          <ul>
            <li><b>触发条件</b><span>只在被 @ 时读：未被 @ 的消息不读取、不解析、不进收件箱</span></li>
            <li><b>不猜对象</b><span>同名多申请时先反问一条，不默认猜最近那条</span></li>
            <li><b>不越权</b><span>群成员只能查自己负责岗位的候选人，越权返回错误卡</span></li>
          </ul>
          <div className="rule">门槛：P1 能力，依赖企业微信机器人回调与会话存档授权；当前演示用本地接口模拟，未接入真实企业微信。解析引擎：{meta.provider.label}（{meta.provider.model}）。</div>
        </aside>
      </div>
    </>
  )
}
