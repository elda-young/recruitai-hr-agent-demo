/* RecruitAI 原型交互 · 原生 JS，无依赖 */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
  var num = function (n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); };

  /* 阶段语义色：简历筛选灰 / 面试蓝 / Offer 琥珀 / 入职绿 / 终止红 */
  var STAGE_KIND = { '简历筛选': 'screen', '初面': 'interview', '一面': 'interview', '复面': 'interview', '二面': 'interview', '三面': 'interview', 'HR 面': 'interview', 'Offer': 'offer', '入职': 'hired', '已终止': 'reject', '淘汰': 'reject' };
  var stg = function (s) {
    var k = STAGE_KIND[s] || (String(s).indexOf('面') >= 0 ? 'interview' : 'screen');
    return '<span class="stg ' + k + '"><i></i>' + s + '</span>';
  };

  /* ---------------- 数据（全部为演示虚构口径） ---------------- */
  var JOBS = [
    { id: 'fe', name: '高级前端工程师', dept: '研发部', status: '招聘中', need: 3, hired: 1, avg: 74, upd: '12-13', owner: '周敏', mgr: '王臻', loc: '上海', jd: 'V3', funnel: [168, 74, 33, 19, 8, 6] },
    { id: 'da', name: '数据分析师', dept: '数据部', status: '招聘中', need: 5, hired: 2, avg: 71, upd: '12-13', owner: '周敏', mgr: '李耕', loc: '上海', jd: 'V2', funnel: [96, 41, 19, 10, 4, 3] },
    { id: 'pm', name: '产品经理', dept: '产品部', status: '暂停', need: 2, hired: 0, avg: 66, upd: '12-11', owner: '李耕', mgr: '陈叙', loc: '杭州', jd: 'V1', funnel: [42, 17, 7, 3, 1, 1] },
    { id: 'al', name: '算法工程师', dept: '算法部', status: '招聘中', need: 4, hired: 1, avg: 79, upd: '12-12', owner: '李耕', mgr: '王臻', loc: '北京', jd: 'V2', funnel: [78, 34, 15, 8, 3, 2] },
    { id: 'be', name: '后端工程师', dept: '研发部', status: '关闭', need: 2, hired: 2, avg: 72, upd: '12-02', owner: '周敏', mgr: '张薇', loc: '上海', jd: 'V1', funnel: [64, 26, 11, 5, 2, 2] },
    { id: 'op', name: '招聘运营', dept: '人力资源部', status: '招聘中', need: 1, hired: 0, avg: 68, upd: '12-14', owner: '周敏', mgr: '陈叙', loc: '上海', jd: 'V1', funnel: [38, 15, 6, 3, 1, 1] }
  ];
  var STAGES = ['简历筛选', '初面', '复面', 'HR 面', 'Offer', '入职'];

  var QUEUE = [
    { t: '超时', hot: 'r', n: '林嘉树', id: 'C-1042', job: '高级前端工程师', s: '复面', stay: '5 天', sc: 86, own: '周敏', evi: '“林嘉树二面安排在周四下午，面试官王臻”', src: '企业微信 · 群消息 · 张薇 · 12-09 14:22', conf: 0.62, prec: '时间精度 day_period，未补具体时刻' },
    { t: '超时', hot: 'r', n: '陈星澜', id: 'C-0871', job: '数据分析师', s: '初面', stay: '4 天', sc: 74, own: '周敏', evi: '“陈星澜简历先放着，下周约”', src: '企业微信 · 单聊 · 李耕 · 12-10 09:05', conf: 0.58, prec: '挂起 4 天，无后续消息' },
    { t: '缺结果', hot: 'a', n: '苏晓棠', id: 'C-1130', job: '产品经理', s: 'HR 面', stay: '3 天', sc: 81, own: '李耕', evi: '“苏晓棠今天 HR 面聊了一小时”', src: '企业微信 · 群消息 · 周敏 · 12-11 17:40', conf: 0.62, prec: '结果字段置信度低于 0.85 阈值' },
    { t: '高匹配未推进', hot: '', n: '郑砚舟', id: 'C-1206', job: '高级前端工程师', s: '简历筛选', stay: '6 天', sc: 91, own: '周敏', evi: '“这个候选人简历很对口，推给前端组”', src: '企业微信 · 群消息 · 王臻 · 12-08 11:18', conf: 0.88, prec: '匹配分 91，简历筛选停留 6 天' },
    { t: '缺评价', hot: 'a', n: '高梓宁', id: 'C-0995', job: '算法工程师', s: '二面', stay: '2 天', sc: 79, own: '李耕', evi: '“高梓宁二面我这边过了”', src: '企业微信 · 单聊 · 王臻 · 12-12 20:11', conf: 0.71, prec: '有结果无评价，需补维度打分' },
    { t: '缺评价', hot: 'a', n: '许慕白', id: 'C-1177', job: '数据分析师', s: '一面', stay: '2 天', sc: 68, own: '王臻', evi: '“许慕白一面通过，约复面”', src: '企业微信 · 群消息 · 李耕 · 12-12 15:02', conf: 0.69, prec: '评价为空，建议提醒面试官补录' }
  ];

  var DIST = [
    { r: '<60', n: 188, tone: 'g0' },
    { r: '60–69', n: 121, tone: 'a1' },
    { r: '70–79', n: 104, tone: 'a2' },
    { r: '80–89', n: 52, tone: 'g2' },
    { r: '≥90', n: 21, tone: 'g3' }
  ];

  var INBOX = [
    { id: 'm1', time: '12-14 08:52', src: '群聊', conv: '招聘-前端', from: '张薇', text: '林嘉树二面安排在周四下午，面试官王臻，麻烦同步到系统', state: 'parsing', fields: 0, conf: 0 },
    { id: 'm2', time: '12-14 08:40', src: '单聊', conv: '李耕', from: '李耕', text: '陈星澜简历先放着，下周约初面', state: 'done', fields: 4, conf: 0.9,
      writes: { obj: '陈星澜 · 数据分析师', app: 'APL-0871', rows: [['阶段', '初面', '初面（挂起，下周约）'], ['跟进备注', '无', '先放着，下周约初面']], ev: '本次无评价归档', dest: '申请台账 1 条；未新增招聘事件' } },
    { id: 'm3', time: '12-13 21:18', src: '群聊', conv: '招聘-数据', from: '王臻', text: '苏晓棠今天 HR 面聊了一小时，通过，等 offer 审批', state: 'review', fields: 4, conf: 0.62, tasks: ['t1', 'c1'],
      d: {
        cand: [['姓名', '苏晓棠', 0.93, 'g'], ['岗位', '产品经理', 0.88, 'g']],
        evt: [['阶段', 'HR 面', 0.64, 'a'], ['结果', '通过', 0.62, 'a']],
        prev: [['申请', 'APL-1130 苏晓棠 · 产品经理'], ['事件', 'HR 面 · 结果 = 通过（2 条）'], ['评价', '无']],
        base: [['阶段', '初面', 'HR 面'], ['结果', '待面', '通过'], ['评价', '无', '保持不变']],
        ctx: [['21:14', '王臻', '苏晓棠今天面得不错，等她这边 HR 面结果', 0],
              ['21:18', '王臻', '苏晓棠今天 HR 面聊了一小时，通过，等 offer 审批', 1],
              ['21:26', '周敏', '收到，我核对下评价再写', 0]],
        basis: [['阶段', '「HR 面」直接命中阶段字典，置信 0.64'],
                ['结果', '「通过」与「等 offer 审批」组合推断，置信 0.62'],
                ['候选人', '「苏晓棠」唯一匹配到 APL-1130，置信 0.93']],
        impact: [['台账', '申请阶段 初面 → HR 面，结果字段新增 1 条事件'],
                 ['漏斗', '产品经理：初面 −1、HR 面 +1，总数不变'],
                 ['对外', '腾讯文档「候选人岗位申请」该行下次同步改写']],
        writes: { ev: '本次无评价归档', dest: '申请台账 1 条；招聘事件 2 条' } } },
    { id: 'm4', time: '12-13 17:02', src: '群聊', conv: '招聘-算法', from: '李耕', text: '高梓宁二面我这边过了，技术可以，沟通再观察，评价稍后补', state: 'review', fields: 3, conf: 0.71, tasks: ['t3'],
      d: {
        cand: [['姓名', '高梓宁', 0.91, 'g'], ['岗位', '算法工程师', 0.86, 'g']],
        evt: [['二面结果', '通过', 0.71, 'a'], ['评价', '未提交', 0.52, 'r']],
        prev: [['申请', 'APL-0995 高梓宁 · 算法工程师'], ['事件', '二面结果 = 通过（1 条）'], ['评价', '未提交（催办）']],
        base: [['二面结果', '待面', '通过'], ['评价', '无', '未提交'], ['阶段', '二面', '保持不变']],
        ctx: [['20:05', '李耕', '高梓宁今天二面，面完我说下', 0],
              ['20:11', '李耕', '高梓宁二面我这边过了，技术可以，沟通再观察，评价稍后补', 1],
              ['20:14', '周敏', '好，评价我这边催一下', 0]],
        basis: [['二面结果', '「我这边过了」直接命中结果字典，置信 0.71'],
                ['评价', '「评价稍后补」判定为未提交，置信 0.52'],
                ['候选人', '「高梓宁」唯一匹配到 APL-0995，置信 0.91']],
        impact: [['台账', '申请阶段不变，二面结果写入 1 条事件'],
                 ['漏斗', '算法工程师：各阶段人数不变'],
                 ['对外', '腾讯文档「招聘事件」新增 1 行']],
        writes: { ev: '评价未提交，已生成催办', dest: '申请台账 1 条；招聘事件 1 条' } } },
    { id: 'm5', time: '12-13 11:24', src: '单聊', conv: '张薇', from: '张薇', text: '许慕白一面通过，约复面，周二或周三都行', state: 'done', fields: 5, conf: 0.9,
      writes: { obj: '许慕白 · 数据分析师', app: 'APL-1177', rows: [['一面结果', '未记录', '通过'], ['复面安排', '未安排', '待定（周二或周三）']], ev: '一面评价 1 条已归档（4 维）', dest: '申请台账 1 条；招聘事件 2 条' }, open: ['t4', 'x2'] },
    { id: 'm6', time: '12-12 16:08', src: '群聊', conv: '招聘-前端', from: '张薇', text: '郑砚舟简历看过了，前端组这边想聊聊，具体时间待定', state: 'failed', fields: 4, conf: 0,
      d: {
        cand: [['姓名', '郑砚舟', 1, 'g'], ['岗位', '高级前端工程师', 1, 'g']],
        evt: [['阶段', '', 0, 'r'], ['结果', '', 0, 'r']],
        prev: [['申请', 'APL-1206 郑砚舟 · 高级前端工程师'], ['事件', '待补录（手工）'], ['评价', '无']],
        base: [['阶段', '简历筛选', '待填'], ['结果', '未记录', '待填']],
        ctx: [['16:05', '张薇', '郑砚舟简历看过了，前端组这边想聊聊', 0],
              ['16:08', '张薇', '郑砚舟简历看过了，前端组这边想聊聊，具体时间待定', 1],
              ['16:20', '周敏', '收到，我记一下', 0]],
        basis: [['失败原因', '模型返回 JSON 第 3 行截断（限流 429），字段未能抽取'],
                ['处理方式', '以下字段由责任人手工填写，不再采信模型输出']],
        impact: [['台账', '手工录入后按确认写入执行，审计来源记为「手动」'],
                 ['漏斗', '阶段未变时不产生事件']],
        writes: { ev: '本次无评价归档', dest: '申请台账 1 条；手工录入 1 条' }
      } },
    { id: 'm7', time: '12-12 09:15', src: '群聊', conv: '招聘-产品', from: '周敏', text: '今天下午产品经理的沟通先取消，改到下周', state: 'ignored', fields: 0, conf: 0 },
    { id: 'm8', time: '12-09 14:22', src: '群聊', conv: '招聘-前端', from: '张薇', text: '林嘉树二面安排在周四下午，面试官王臻，麻烦同步到系统', state: 'done', fields: 4, conf: 0.9,
      writes: { obj: '林嘉树 · 高级前端工程师', app: 'APL-1042', rows: [['阶段', '简历筛选', '复面（已排期）'], ['面试安排', '无', '周四下午 · 面试官王臻'], ['岗位归属', '2 条申请未定', '高级前端工程师（人工选定）']], ev: '本次无评价归档', dest: '申请台账 1 条；招聘事件 1 条' },
      open: ['t2'] },
    { id: 'm9', time: '12-12 10:30', src: '单聊', conv: '李耕', from: '李耕', text: '陈星澜初面过了，二面下周约，具体时间我确认下', state: 'done', fields: 4, conf: 0.88,
      writes: { obj: '陈星澜 · 数据分析师', app: 'APL-0871', rows: [['初面结果', '未记录', '通过'], ['阶段', '初面', '复面（待排期）']], ev: '本次无评价归档', dest: '申请台账 1 条；招聘事件 1 条' },
      open: ['x1', 'c3'] },
    { id: 'm10', time: '12-11 18:02', src: '群聊', conv: '招聘-前端', from: '王臻', text: '郑砚舟技术面我这边建议进入，工程化不错，沟通再练练', state: 'done', fields: 3, conf: 0.88,
      writes: { obj: '郑砚舟 · 高级前端工程师', app: 'APL-1206', rows: [['技术面结果', '未记录', '建议进入（待拉齐）'], ['评价', '—', '技术面评价 1 条已归档']], ev: '技术面评价已归档（4 维）', dest: '申请台账 1 条；评价 1 条' },
      open: ['c2'] }
  ];
  var STATE_LABEL = { parsing: ['解析中', 'blue'], review: ['待确认', 'amber'], done: ['已写入', 'green'], failed: ['失败', 'red'], ignored: ['已忽略', 'grey'] };

  /* 任务平铺：每条消息用 tasks（待确认时的确认项）与 open（写不进去的未决项）反指 */
  var TASKS = {
    t1: { id: 't1', type: 'field_review', sub: '字段值', name: '苏晓棠', job: '产品经理', field: '结果', sys: { v: '通过（进入 Offer 审批）', m: '12-13 21:18 · 群消息' }, doc: null, conf: 0.62, evi: '“苏晓棠今天 HR 面聊了一小时，通过，等 offer 审批”', suggest: '置信度 0.62 低于阈值 0.85，建议人工确认后写入', impact: '影响 Offer 审批与对外台账', sla: 'y' },
    t2: { id: 't2', type: 'field_review', sub: '字段值', name: '林嘉树', job: '高级前端工程师', field: '阶段', sys: { v: '复面（已排期）', m: '12-09 14:22 · 群消息' }, doc: null, conf: 0.64, evi: '“林嘉树二面安排在周四下午，面试官王臻”', suggest: '阶段已写入「复面」，但具体日期只到 day_period，建议补具体时刻', impact: '不影响 Offer；影响漏斗与超时判断', sla: 'r' },
    t3: { id: 't3', type: 'field_review', sub: '字段值', name: '高梓宁', job: '算法工程师', field: '二面结果', sys: { v: '通过', m: '12-13 17:02 · 群消息' }, doc: null, conf: 0.71, evi: '“高梓宁二面我这边过了，技术可以，沟通再观察”', suggest: '有结果无评价，建议接受结果并催评价', impact: '影响下一轮排期', sla: '' },
    t4: { id: 't4', type: 'field_review', sub: '字段值', name: '许慕白', job: '数据分析师', field: '复面时间', sys: { v: '周二或周三（未定）', m: '12-13 11:24 · 单聊' }, doc: null, conf: 0.69, evi: '“约复面，周二或周三都行”', suggest: '时间只到「周二或周三」，需补具体时刻', impact: '影响面试官日历占位', sla: '' },
    x1: { id: 'x1', type: 'missing_info', sub: '信息缺失', name: '陈星澜', job: '数据分析师', field: '二面时间', sys: { v: '未填', m: '12-12 10:30 · 单聊' }, doc: null, conf: 0.4, evi: '“下周约”未收敛到具体时间', suggest: '字段为空，建议向面试官补一句具体时段', impact: '影响排期', sla: 'y' },
    x2: { id: 'x2', type: 'missing_info', sub: '信息缺失', name: '许慕白', job: '数据分析师', field: '评价轮次', sys: { v: '未标轮次', m: '12-13 11:24 · 单聊' }, doc: null, conf: 0.45, evi: '评价未注明是一面还是复面', suggest: '补轮次后挂载', impact: '影响评价归属', sla: '' },
    c1: { id: 'c1', type: 'conflict', name: '苏晓棠', job: '产品经理', field: 'HR 面结果', sys: { v: '通过', m: '12-13 21:18 · 群消息 · 王臻' }, doc: null, conf: 0.62, evi: '同一轮次出现「通过」与「待定」两条记录', suggest: '同轮次两值冲突，建议以更晚且带审批动作为准', impact: '影响 Offer 审批', sla: 'r' },
    c2: { id: 'c2', type: 'conflict', msg: 'm10', name: '郑砚舟', job: '高级前端工程师', field: '面试官评价', sys: { v: '建议进入（4/5）', m: '12-11 18:02 · 评价' }, doc: null, conf: 0.78, evi: '两位面试官结论不一致：建议进入 / 建议再看看', suggest: '评价分歧，建议 HR 拉齐后再定', impact: '影响阶段推进', sla: 'y' },
    c3: { id: 'c3', type: 'conflict', name: '陈星澜', job: '数据分析师', field: '初面结果', sys: { v: '通过', m: '12-12 10:30 · 单聊' }, doc: null, conf: 0.6, evi: '“初面过了”与 12-10 那条「简历先放着，下周约」并存', suggest: '两条消息语义冲突，建议人工判定', impact: '影响后续排期', sla: '' }
  };
  /* 只保留文档冲突 doc_diff：收件箱不承载，统一在「文档同步 → 冲突处理」裁决 */
  var REVIEW = {
    doc: { label: '文档差异', tasks: [
      { id: 'd1', type: 'doc_diff', ctype: 'stage_result', name: '林嘉树', job: '高级前端工程师', field: '阶段', sys: { v: '复面', m: '12-13 09:12 · 群消息' }, doc: { v: 'HR 面', m: '张薇 · 12-13 22:40' }, conf: 0.86, evi: '“二面安排在周四下午”与文档「HR 面」不一致', raw: { from: '招聘-前端 · 群聊', line: '张薇 12-09 14:22　林嘉树二面安排在周四下午，面试官王臻，麻烦同步到系统' }, suggest: '以系统为准（群消息晚于文档编辑，且带面试官）', impact: '影响漏斗与超时判断', sla: 'y' },
      { id: 'd2', type: 'doc_diff', ctype: 'locked_field', name: '郑砚舟', job: '高级前端工程师', field: '匹配分', sys: { v: '91', m: '12-13 09:12 · 匹配' }, doc: { v: '85', m: '李耕 · 12-12 18:10' }, conf: 0.9, evi: '文档侧手改匹配分', raw: { from: '系统侧无可对照发言', line: '匹配分由系统计算生成，文档侧 12-12 18:10 被手工改为 85；本条无对应消息' }, suggest: '以系统为准（匹配分不接受文档改写）', impact: '影响排序口径', sla: '', lock: 'match' },
      { id: 'd3', type: 'doc_diff', ctype: 'locked_field', name: '高梓宁', job: '算法工程师', field: '面试评价', sys: { v: '4 维已确认', m: '12-12 20:11 · 评价' }, doc: { v: '「沟通一般」', m: '王臻 · 12-13 09:30' }, conf: 0.83, evi: '文档侧补写评价结论', raw: { from: '招聘-算法 · 群聊', line: '李耕 12-12 20:11　高梓宁二面我这边过了，技术可以，沟通再观察，评价稍后补' }, suggest: '以系统为准（评价只从评价区写入）', impact: '影响评价状态', sla: '', lock: 'eval' },
      { id: 'd4', type: 'doc_diff', ctype: 'locked_field', name: '高级前端工程师', job: '岗位', field: 'JD 必备项', sys: { v: 'React 5 年 + 团队协作', m: '12-12 16:00 · JD V3' }, doc: { v: 'React 3 年', m: '王臻 · 12-13 10:12' }, conf: 0.81, evi: '文档侧下调了年限要求', suggest: '以系统为准（JD 文本走版本流程）', impact: '影响匹配重算范围', sla: '', lock: 'jd' },
      { id: 'd5', type: 'doc_diff', ctype: 'new_row', kind: 'newrow', name: '沈亦舟', job: '数据分析师', field: '新增候选人', sys: { v: '系统中无此候选人', m: '12-14 09:12 · 同步比对' }, doc: { v: '沈亦舟 · 数据分析师 · 初筛', m: '张薇 · 12-14 09:05 · 手工新增' }, conf: 0.88, evi: '文档「候选人总」第 47 行是系统里没有的人', suggest: '建候选人 + 申请草案，进入简历筛选', impact: '影响候选人数与申请数，不建则文档侧多余一行' },
      { id: 'd6', type: 'doc_diff', ctype: 'field_backfill', name: '苏晓棠', job: '产品经理', field: '手机号', sys: { v: '未登记', m: '12-13 09:12 · 手动录入' }, doc: { v: '138****2210', m: '张薇 · 12-13 11:20' }, conf: 0.92, evi: '系统该字段为空，文档侧补全了手机号', suggest: '接受文档补全（仅系统字段为空时允许）', impact: '补全联系方式，不影响阶段与漏斗', sla: '' },
      { id: 'd7', type: 'doc_diff', ctype: 'deleted_row', name: '方以宁', job: '数据分析师', field: '整行被删除', sys: { v: '简历筛选 · 在库', m: '12-13 10:00 · 系统台账' }, doc: { v: '该行已删除', m: '张薇 · 12-14 08:40' }, conf: 0.9, evi: '文档删除了系统里存在的一行候选人', suggest: '保留系统记录并忽略删除，不静默删库', impact: '影响候选总数与在库统计', sla: '' }
    ] }
  };
  var CLOSE_ON_WRITE = { field_review: 1, missing_info: 1 };
  var JOB_OPTS = ['高级前端工程师', '数据分析师', '产品经理', '算法工程师', '后端工程师', '运营专员'];

  /* 卡片可展开的会话上下文：命中消息带 hit，默认收起 */
  var RAWS = {
    t1: { from: '招聘-数据 · 群聊', lines: [
      ['21:14', '王臻', '苏晓棠今天面得不错，等她这边 HR 面结果'],
      ['21:18', '王臻', '苏晓棠今天 HR 面聊了一小时，通过，等 offer 审批', 1],
      ['21:26', '周敏', '收到，我核对下评价再写']] },
    t2: { from: '招聘-前端 · 群聊', lines: [
      ['14:18', '张薇', '林嘉树这边用人经理催得比较急'],
      ['14:22', '张薇', '林嘉树二面安排在周四下午，面试官王臻，麻烦同步到系统', 1],
      ['14:26', '周敏', '收到，周四下午我先占会议室']] },
    t3: { from: '单聊 · 李耕', lines: [
      ['20:05', '李耕', '高梓宁今天二面'],
      ['20:11', '李耕', '高梓宁二面我这边过了，技术可以，沟通再观察，评价稍后补', 1],
      ['20:14', '周敏', '好，评价我这边催一下']] },
    t4: { from: '单聊 · 张薇', lines: [
      ['11:20', '张薇', '许慕白一面结束了'],
      ['11:24', '张薇', '许慕白一面通过，约复面，周二或周三都行', 1],
      ['11:30', '周敏', '那我按周二先问面试官']] },
    c1: { from: '招聘-数据 · 群聊', lines: [
      ['21:18', '王臻', '苏晓棠今天 HR 面聊了一小时，通过，等 offer 审批', 1],
      ['21:20', '周敏', '结果我先记待定，等评价补完再定', 1],
      ['21:31', '王臻', '评价我明天补']] },
    c2: { from: '面试评价 · 两条', lines: [
      ['18:02', '王臻', '建议进入，技术没问题', 1],
      ['18:20', '李耕', '再看看吧，沟通偏弱', 1]] },
    c3: { from: '单聊 · 李耕', lines: [
      ['09:05', '李耕', '陈星澜初面通过，约下周复面'],
      ['08:40', '李耕', '陈星澜简历先放着，下周约初面', 1]] },
    a1: { from: '招聘-前端 · 群聊', lines: [
      ['14:22', '张薇', '林嘉树二面安排在周四下午，面试官王臻', 1],
      ['14:26', '周敏', '他两条申请，这条按前端算吧']] },
    a2: { from: '单聊 · 张薇', lines: [
      ['11:24', '张薇', '许慕白一面通过，约复面', 1],
      ['11:31', '张薇', '他投的是数据分析和商业分析两个岗']] },
    x1: { from: '单聊 · 李耕', lines: [
      ['08:40', '李耕', '陈星澜简历先放着，下周约初面', 1],
      ['08:41', '李耕', '具体周几我确认下']] },
    x2: { from: '单聊 · 张薇', lines: [
      ['11:24', '张薇', '许慕白一面通过，约复面，周二或周三都行', 1],
      ['11:30', '周敏', '轮次我先按一面记']] },
    x3: { from: '群聊 · 周敏', lines: [
      ['21:20', '周敏', '@RecruitAI 新增苏晓棠，投产品经理', 1],
      ['21:21', '周敏', '岗位那边我再确认下']] },
    d1: { from: '招聘-前端 · 群聊', lines: [
      ['09:12', '张薇', '林嘉树二面安排在周四下午，面试官王臻', 1],
      ['22:40', '张薇', '（腾讯文档）阶段改为 HR 面']] },
    d3: { from: '面试评价 · 王臻', lines: [
      ['20:11', '王臻', '高梓宁二面：技术深度 4/5、项目复杂度 4/5，结论待补', 1],
      ['09:30', '王臻', '（腾讯文档）补写「沟通一般」']] },
    d4: { from: '岗位页 · JD V3', lines: [
      ['16:00', '周敏', 'JD V3 必备项：React 5 年、TypeScript、团队协作', 1],
      ['10:12', '王臻', '（腾讯文档）React 改为 3 年']] }
  };
  /* 审核中心只列「收件箱待确认之外」的事项；文档冲突统一在文档同步→冲突处理裁决 */
  var GROUP_ORDER = ['msg', 'conflict'];
  var TYPE_CN = { field_review: '字段值', conflict: '结果冲突', application_ambiguous: '岗位归属', doc_diff: '文档差异', missing_info: '信息缺失' };

  var CANDS = [
    { id: 'C-1042', n: '林嘉树', job: '高级前端工程师', sc: 86, ver: 'JD V3  · 简历 V2', stage: '复面', resume: '已解析', ev: '待确认', upd: '12-14 08:52', status: 'active' },
    { id: 'C-0871', n: '陈星澜', job: '数据分析师', sc: 74, ver: 'JD V2  · 简历 V1', stage: '初面', resume: '已解析', ev: '无', upd: '12-14 08:40', status: 'active' },
    { id: 'C-1130', n: '苏晓棠', job: '产品经理', sc: 81, ver: 'JD V1  · 简历 V1', stage: 'HR 面', resume: '待解析', ev: '待确认', upd: '12-13 21:18', status: 'active' },
    { id: 'C-1206', n: '郑砚舟', job: '高级前端工程师', sc: 91, ver: 'JD V3  · 简历 V1', stage: '简历筛选', resume: '已解析', ev: '已确认', upd: '12-13 22:40', status: 'active' },
    { id: 'C-0995', n: '高梓宁', job: '算法工程师', sc: 79, ver: 'JD V2  · 简历 V2', stage: '二面', resume: '已解析', ev: '待确认', upd: '12-13 17:02', status: 'active' },
    { id: 'C-1177', n: '许慕白', job: '数据分析师', sc: 68, ver: 'JD V2  · 简历 V1', stage: '初面', resume: '解析失败', ev: '无', upd: '12-13 11:24', status: 'active' },
    { id: 'C-0888', n: '孟知微', job: '算法工程师', sc: 58, ver: 'JD V2  · 简历 V1', stage: '简历筛选', resume: '已解析', ev: '无', upd: '12-11 15:10', status: 'rejected' },
    { id: 'C-0217', n: '邵一舟', job: '后端工程师', sc: 88, ver: 'JD V1  · 简历 V3', stage: '入职', resume: '已解析', ev: '已确认', upd: '12-02 10:00', status: 'hired' }
  ];

  var TABLES = [
    { n: '岗位需求', key: 'job_id', map: '岗位名 → 岗位｜部门｜需求数｜已入职｜状态', res: 'ok', c: '2 行写回' },
    { n: '候选人总', key: 'candidate_id', map: '姓名｜手机（脱敏）｜来源｜归属 HR', res: 'ok', c: '5 行写回' },
    { n: '候选人岗位申请', key: 'application_id', map: '候选人｜岗位｜阶段｜匹配分｜负责人', res: 'warn', c: '1 行冲突' },
    { n: '招聘事件', key: 'event_id', map: '时间｜事件类型｜来源｜置信度', res: 'ok', c: '8 行写回' },
    { n: '面试评价', key: 'evaluation_id', map: '面试官｜轮次｜建议｜四维｜状态', res: 'ok', c: '3 行写回' },
    { n: '待办事项', key: 'task_id', map: '类型｜对象｜SLA｜裁决人｜状态', res: 'fail', c: '1 行失败' }
  ];
  var SYNCLOG = [
    { t: '12-14 09:12', s: '候选人岗位申请', o: '林嘉树 · 阶段', r: '系统覆盖文档', who: '系统', roll: '回滚' },
    { t: '12-14 09:12', s: '面试评价', o: '高梓宁 · 二面评价', r: '写回', who: '系统', roll: '回滚' },
    { t: '12-14 09:12', s: '待办事项', o: '苏晓棠 · SLA', r: '接口 502 跳过', who: '系统', roll: '—' },
    { t: '12-13 22:41', s: '候选人岗位申请', o: '郑砚舟 · 匹配分', r: '以系统为准', who: '周敏', roll: '回滚' },
    { t: '12-13 18:12', s: '岗位需求', o: '产品经理 · 状态', r: '以文档为准（附理由）', who: '李耕', roll: '回滚' }
  ];

  var INTEG = [
    { n: '企业微信会话存档', d: 'secret / rsa 校验通过 · 最近拉取 12-14 09:10', st: 'ok', txt: '正常' },
    { n: '招聘机器人', d: '回调可用 · 群内助手指令已注册', st: 'ok', txt: '正常' },
    { n: '腾讯文档授权', d: 'drive.file 未授权，写回被拒（403）', st: 'warn', txt: '权限不足' },
    { n: '简历解析（OCR）', d: '未配置密钥，扫描件简历只能转手动录入', st: 'fail', txt: '未配置' }
  ];
  var GROUPMAP = [
    { g: '招聘-前端', j: '高级前端工程师', t: '12-14 08:52' },
    { g: '招聘-数据', j: '数据分析师', t: '12-13 21:18' },
    { g: '招聘-算法', j: '算法工程师', t: '12-13 17:02' },
    { g: '招聘-产品', j: '产品经理', t: '12-12 09:15' },
    { g: '招聘-运营', j: '未绑定', t: '12-10 11:00' }
  ];
  var RULES = [
    { n: '置信度阈值', d: '低于该值的字段不自动写回，进待确认', v: '0.85' },
    { n: 'SLA 提醒', d: '超 24h 标黄、超 48h 标红', v: '24 / 48 小时' },
    { n: '阶段流转校验', d: '禁止跳级与回退，回退需理由', v: '开启' },
    { n: '冲突默认裁决', d: '无裁决时的兜底动作', v: '不自动覆盖，挂起' }
  ];
  var WEIGHTS = [
    { n: '技能匹配', s: '必备 / 优先项命中', w: 30 },
    { n: '经验年限', s: '折算系数 0.8', w: 25 },
    { n: '项目复杂度', s: '规模 / 角色', w: 25 },
    { n: '稳定性', s: '平均在职时长', w: 10 },
    { n: '其他', s: '地点 / 到岗', w: 10 }
  ];
  var PERMS = [
    { r: '管理员', s: '全部岗位 + 规则配置', e: '是' },
    { r: '招聘负责人', s: '本部门全部岗位', e: '是' },
    { r: 'HR', s: '本人负责岗位', e: '否' },
    { r: '用人经理', s: '本岗位候选人（只读）', e: '是' }
  ];
  var VERSIONS = [
    { n: 'schema_version', v: 'v1.4', t: '12-01 00:00' },
    { n: 'rule_config_version', v: 'rule-2024.12.14-2', t: '12-14 09:12' },
    { n: 'dictionary_version', v: 'dict-2024.12.10', t: '12-10 00:00' }
  ];

  /* ---------------- 状态 ---------------- */
  var S = {
    dash: { job: 'fe', mode: 'normal', lastRefresh: 0 },
    inbox: { sel: {}, filter: 'todo' },
    review: { group: 'msg', tasks: JSON.parse(JSON.stringify(REVIEW)) },
    sync: { running: false, done: false, ctype: 'all', cstatus: 'pending' },
    settings: { readonly: false, weights: WEIGHTS.map(function (w) { return w.w; }), checked: null },
    cand: { id: null, tab: 'basic' },
    wx: { state: 'ask' }
  };

  /* ---------------- 抽屉 / 弹层 / toast ---------------- */
  var drawer = $('#drawer'), scrim = $('#scrim'), modal = $('#modal'), toastEl = $('#toast'), toastTimer;

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('on'); }, 2000);
  }
  function openDrawer(o) {
    $('#dEy').textContent = o.ey || '';
    $('#dTitle').textContent = o.title || '';
    $('#dSub').textContent = o.sub || '';
    $('#dBody').innerHTML = o.body || '';
    $('#dFoot').innerHTML = o.foot || '';
    drawer.classList.toggle('wide', !!o.wide);
    drawer.classList.add('on');
    drawer.setAttribute('aria-hidden', 'false');
    scrim.classList.add('on');
  }
  function closeDrawer() {
    drawer.classList.remove('on');
    drawer.setAttribute('aria-hidden', 'true');
    scrim.classList.remove('on');
  }
  var modalCb = null;
  function openModal(o) {
    $('#mTitle').textContent = o.title || '确认';
    $('#mBody').innerHTML = o.body || '';
    $('#mOk').textContent = o.ok || '确认';
    $('#mOk').disabled = false;
    $('#mOk').className = 'btn ' + (o.danger ? 'danger' : 'solid');
    modalCb = o.onOk || null;
    modal.classList.add('on');
  }
  function closeModal() { modal.classList.remove('on'); modalCb = null; }

  $('#dClose').addEventListener('click', closeDrawer);
  scrim.addEventListener('click', function () { closeDrawer(); });
  $('#mCancel').addEventListener('click', closeModal);
  scrim.addEventListener('click', closeModal);
  $('#mOk').addEventListener('click', function () {
    var cb = modalCb;
    closeModal();
    if (cb) cb();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeDrawer(); closeModal(); }
  });

  /* ---------------- 工作台 ---------------- */
  function metric(v, k, d) {
    return '<div class="metric" data-act="metric" data-t="' + k + '">' +
      '<div class="k">' + k + '</div>' +
      '<div class="v"><b>' + v + '</b><span class="d">' + d + '</span></div></div>';
  }
  function renderDash() {
    var mode = S.dash.mode;
    $('#dashNormal').hidden = mode !== 'normal';
    $('#dashEmpty').hidden = mode !== 'empty';
    $('#dashError').hidden = mode !== 'error';
    $('#dashState').value = mode;
    if (mode !== 'normal') return;

    $('#dashMetrics').innerHTML =
      metric('12', '在招岗位', '<span class="up">+2 较上周</span>') +
      metric('486', '申请总量', '<span class="up">+37 较上周</span>') +
      metric('73', '高匹配申请 ≥80', '<span class="up">+9 较上周</span>') +
      metric('24', '待跟进', '其中超时 <span class="sig">6</span>');

    var sel = $('#funnelJob');
    if (!sel.options.length) {
      JOBS.forEach(function (j) {
        sel.insertAdjacentHTML('beforeend', '<option value="' + j.id + '">' + j.name + '</option>');
      });
    }
    sel.value = S.dash.job;
    var job = JOBS.filter(function (j) { return j.id === S.dash.job; })[0];
    var base = job.funnel[0];
    $('#funnelRows').innerHTML = job.funnel.map(function (n, i) {
      var pct = base ? (n / base * 100) : 0;
      return '<div class="frow" data-act="funnel" data-stage="' + STAGES[i] + '">' +
        '<span class="k">' + STAGES[i] + '</span>' +
        '<span class="t"><i class="' + (n <= 8 ? 'off' : '') + '" style="width:' + pct.toFixed(1) + '%"></i></span>' +
        '<span class="v">' + num(n) + '</span>' +
        '<span class="p">' + (i === 0 ? '100%' : pct.toFixed(1) + '%') + '</span></div>';
    }).join('');

    var max = DIST[0].n;
    $('#distCols').innerHTML = DIST.map(function (d) {
      return '<div class="col ' + d.tone + '" data-act="dist" data-range="' + d.r + '">' +
        '<b>' + d.n + '</b><i style="height:' + Math.round(d.n / max * 74) + '%"></i></div>';
    }).join('');
    $('#distLabels').innerHTML = DIST.map(function (d) { return '<span>' + d.r + '</span>'; }).join('');

    $('#queueRows').innerHTML = QUEUE.map(function (r) {
      var cls = r.hot === 'r' ? 'red' : (r.hot === 'a' ? 'amber' : '');
      var sc = r.sc >= 80 ? 'f' : (r.sc >= 60 ? 'h' : 'e');
      return '<tr data-act="queue" data-id="' + r.id + '">' +
        '<td><span class="chip ' + cls + '">' + r.t + '</span></td>' +
        '<td class="who-cell">' + r.n + '<em>' + r.id + '</em></td>' +
        '<td>' + r.job + '</td>' +
        '<td>' + stg(r.s) + '</td>' +
        '<td class="mono" style="color:' + (r.hot === 'r' ? 'var(--red)' : (r.hot === 'a' ? 'var(--amber)' : 'var(--muted)')) + '">' + r.stay + '</td>' +
        '<td style="color:var(--muted)">' + r.own + '</td>' +
        '<td style="text-align:right"><span class="score ' + sc + '">' + r.sc + '</span></td></tr>';
    }).join('');
  }

  $('#dashState').addEventListener('change', function (e) {
    S.dash.mode = e.target.value;
    renderDash();
    if (S.dash.mode === 'error') toast('已切到「加载失败」，B/C/D 三块为错误占位，E 为缓存值');
  });
  $('#funnelJob').addEventListener('change', function (e) {
    S.dash.job = e.target.value;
    renderDash();
  });
  $('#retryBtn').addEventListener('click', function () {
    S.dash.mode = 'normal';
    renderDash();
    toast('已重试成功');
  });
  $('#refreshBtn').addEventListener('click', function () {
    var now = Date.now();
    if (now - S.dash.lastRefresh < 30000) { toast('刚刚已刷新'); return; }
    S.dash.lastRefresh = now;
    var t = new Date();
    $('#fbSync').textContent = '12-14 ' + ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2);
    toast('已刷新 · 数据截至刚刚');
  });

  function queueDrawer(id) {
    var r = QUEUE.filter(function (x) { return x.id === id; })[0];
    openDrawer({
      ey: r.t + ' · ' + r.s,
      title: r.n + ' · ' + r.job,
      sub: r.id + '，停留 ' + r.stay + '，负责人 ' + r.own,
      body:
        '<dl class="kv" style="grid-template-columns:84px 1fr">' +
        '<dt>匹配分</dt><dd class="mono">' + r.sc + ' <span style="font-size:12px;color:var(--muted2)">规则 v2 / JD V3</span></dd>' +
        '<dt>当前阶段</dt><dd>' + r.s + '</dd>' +
        '<dt>停留时长</dt><dd class="mono">' + r.stay + '</dd>' +
        '<dt>证据说明</dt><dd style="color:var(--muted)">' + r.prec + '</dd></dl>' +
        '<div class="secthead" style="margin-top:18px"><h2 style="font-size:13px">证据原文</h2></div>' +
        '<div class="evidence" style="margin-top:8px">' + r.evi +
        '<span class="src">' + r.src + ' · 置信度 ' + r.conf.toFixed(2) + '</span></div>' +
        '<p class="note" style="margin-top:16px">低于 0.85 的字段不会自动写回台账，需逐项确认。匹配分与评价仅供辅助，最终判断由 HR 与用人经理作出。</p>',
      foot: '<button class="btn solid" data-act="handled" data-id="' + r.id + '">标记已处理</button>' +
            '<button class="btn ghost" data-act="openApp" data-id="' + r.id + '">打开完整申请</button>'
    });
  }

  /* ---------------- 收件箱 ---------------- */
  /* 待跟进 = 已写入，但这条消息还留着没补完的项（信息缺失 / 结果冲突）；不是第六种状态，是派生视图 */
  function openN(m) { return (m.open || []).length; }
  /* 影响面权重：影响 Offer 与入职 > 结果冲突 > 字段值与岗位归属 > 信息缺失（PRD 8.6.2） */
  var IMPACT_RANK = { conflict: 1, field_review: 2, application_ambiguous: 2, missing_info: 3 };
  function minImpact(m) {
    var ids = (m.open || []).concat(m.state === 'review' ? (m.tasks || []) : []);
    var r = 9;
    ids.forEach(function (id) {
      var t = TASKS[id];
      if (t && IMPACT_RANK[t.type] != null) r = Math.min(r, IMPACT_RANK[t.type]);
    });
    return r;
  }
  function renderInbox() {
    var f = S.inbox.filter;
    var match = function (m) {
      if (f === 'all') return true;
      if (f === 'follow') return m.state === 'done' && openN(m) > 0;
      if (f === 'todo') return m.state === 'review' || (m.state === 'done' && openN(m) > 0);
      if (f === 'handled') return (m.state === 'done' && openN(m) === 0) || m.state === 'ignored';
      return m.state === f;
    };
    var rows = INBOX.filter(match).slice().sort(function (a, b) {
      if (f === 'todo') { var d = minImpact(a) - minImpact(b); if (d) return d; }
      return a.time < b.time ? 1 : -1;
    });
    $('#inboxRows').innerHTML = rows.map(function (m) {
      var st = STATE_LABEL[m.state];
      var cnt = '';
      if (m.state === 'review' && m.tasks && m.tasks.length) cnt = '<span class="mono" style="color:var(--amber);margin-left:4px">' + m.tasks.length + '</span>';
      if (m.state === 'done' && openN(m)) cnt = '<span class="mono" style="color:var(--amber);margin-left:4px">· 待跟进 ' + openN(m) + '</span>';
      var check = S.inbox.sel[m.id] ? ' checked' : '';
      var dim = m.state === 'ignored' ? ' style="opacity:.55"' : '';
      return '<tr data-act="msg" data-id="' + m.id + '"' + dim + '>' +
        '<td><input type="checkbox" data-act="mcheck" data-id="' + m.id + '"' + check + ' aria-label="选择"></td>' +
        '<td class="mono">' + m.time + '</td>' +
        '<td><span class="chip ' + (m.src === '群聊' ? 'grey' : '') + '">' + m.src + '</span></td>' +
        '<td>' + m.conv + '</td><td>' + m.from + '</td>' +
        '<td style="white-space:normal">' + esc(m.text) + '</td>' +
        '<td><span class="chip ' + st[1] + '">' + st[0] + cnt + '</span></td></tr>';
    }).join('');
    if (!rows.length) {
      $('#inboxRows').innerHTML = '<tr><td colspan="7" style="height:120px;text-align:center;color:var(--muted2)">该视图下没有消息</td></tr>';
    }
    var cntOf = function (s) { return INBOX.filter(function (m) { return m.state === s; }).length; };
    var pendMsgs = INBOX.filter(function (m) { return m.state === 'done' && openN(m) > 0; });
    var pendItems = pendMsgs.reduce(function (n, m) { return n + openN(m); }, 0);
    $('#inboxFoot').textContent = '共 ' + INBOX.length + ' 条 · 待确认 ' + cntOf('review') +
      ' · 待跟进 ' + pendItems + ' 项（' + pendMsgs.length + ' 条消息）· 解析中 ' + cntOf('parsing') +
      ' · 失败 ' + cntOf('failed') + ' · 已写入 ' + (cntOf('done') - pendMsgs.length) + ' · 已忽略 ' + cntOf('ignored') +
      ' · 按时间倒序，每页 20 条';
    var sel = Object.keys(S.inbox.sel).filter(function (k) { return S.inbox.sel[k]; });
    $('#inboxBatch').hidden = sel.length === 0;
    $('#batchCount').textContent = '已选 ' + sel.length + ' 条';
    $('#batchWrite').disabled = sel.length === 0;
  }

  function msgDrawer(id) {
    var m = INBOX.filter(function (x) { return x.id === id; })[0];
    var st = STATE_LABEL[m.state][0];
    var d = m.d || null;
    var right = '';
    var missingN = 0;
    if (m.state === 'ignored') {
      right = '<div class="pgroup"><div class="gh"><span>解析结果</span></div><div class="gb"><p class="note">' +
        '已忽略，解析区已隐藏。可恢复后重新解析。' +
        '</p></div></div>';
    } else if (m.state === 'parsing') {
      right = '<div class="pgroup"><div class="gh"><span>解析中</span><span class="mono">0.6s</span></div><div class="gb">' +
        '<div style="height:12px;background:var(--line3)"></div><div style="height:12px;background:var(--line3)"></div><div style="height:12px;background:var(--line3)"></div>' +
        '<p class="note">解析中禁止确认写入。</p></div></div>';
    } else if (m.state === 'failed') {
      right = '<div class="pgroup"><div class="gh"><span>解析失败</span><span class="mono" style="color:var(--red)">JSON 非法</span></div><div class="gb">' +
        '<p class="note">模型返回的 JSON 第 3 行截断（限流 429）。可重试，或转手动录入。</p></div></div>';
    } else if (m.state === 'done') {
      var w = m.writes || { obj: '—', app: '', rows: [], ev: '—', dest: '—' };
      right = '<div class="pgroup"><div class="gh"><span>已写入 · 只读</span><span class="mono">' + m.conf.toFixed(2) + '</span></div><div class="gb">' +
        '<div class="wobj"><b>' + w.obj + '</b><em>' + w.app + '</em></div>' +
        '<div class="wtab">' + (w.rows.length ? w.rows.map(function (r) {
          return '<div class="wf"><span class="k">' + r[0] + '</span><span class="v">' +
            (r[1] && r[1] !== '无' ? '<em>' + r[1] + '</em>' : '') + r[2] + '</span></div>';
        }).join('') : '<p class="note">本次只更新跟进记录，没有字段级变更。</p>') +
        '<div class="wf"><span class="k">评价</span><span class="v">' + w.ev + '</span></div>' +
        '<div class="wf"><span class="k">去向</span><span class="v">' + w.dest + '</span></div></div></div>' +
        ((w.closed && w.closed.length) ? '<div class="pgroup" style="margin-top:10px"><div class="gh"><span>写入时已关闭的确认项</span><span class="mono">' + w.closed.length + ' 条</span></div><div class="gb">' +
          w.closed.map(function (c) {
            return '<div class="tk"><span class="mono">' + c[0] + '</span><b>' + c[1] + '</b><span>' + c[2] + '</span><i class="g">已关闭</i></div>';
          }).join('') + '<p class="note" style="margin-top:6px">确认写入即视为已确认，这批确认项不再出现在待办里，也不占徽标计数。</p></div></div>' : '') +
        (openN(m) ? '<div class="pgroup" style="margin-top:10px"><div class="gh"><span>这条消息的待跟进</span><span class="mono">' + openN(m) + ' 条</span></div><div class="gb">' +
          m.open.map(function (tid) {
            var t = TASKS[tid];
            if (!t) return '';
            return '<div class="tko"><div class="r1"><span class="mono">' + tid + '</span><b>' + TYPE_CN[t.type] + ' · ' + t.field + '</b><span class="chip grey">置信 ' + t.conf.toFixed(2) + '</span></div>' +
              '<div class="r2">' + t.suggest + ' · ' + t.impact + '</div>' +
              '<div class="btns"><button class="btn quiet" data-act="okOpen" data-id="' + m.id + '" data-tid="' + tid + '">接受建议值</button>' +
              '<button class="btn quiet" data-act="rejOpen" data-id="' + m.id + '" data-tid="' + tid + '">驳回</button></div></div>';
          }).join('') +
          '<p class="note" style="margin-top:6px">写不进台账的项只有两类：信息缺失（时间只到半天、评价没标轮次）与结果冲突（两条消息打架、两位面试官结论互斥）。它们继续挂在消息上，状态显示为「已写入 · 待跟进」，补完即消失，不需要另开页面。岗位不确定不再单列任务——写入时在确认表单里直接选。</p></div></div>' : '') +
        '<p class="note">写入明细按业务字段展示，内部编码只用于追溯。自动写入：字段置信度均 ≥ 0.85 且通过规则校验；30 秒内可撤回，之后只能走台账更正。</p>';
    } else {
      missingN = d.cand.concat(d.evt).filter(function (r) { return r[2] === 0 && !String(r[1] || '').trim(); }).length;
      var tasks = (m.tasks || []).map(function (tid) { return findTask(tid); }).filter(Boolean);
      var closeN = tasks.filter(function (t) { return CLOSE_ON_WRITE[t.type]; }).length;
      right =
        '<div class="pgroup"><div class="gh"><span>候选人</span><span class="mono">' + d.cand.length + ' 项</span></div><div class="gb">' +
        d.cand.map(function (r) {
          var ctrl = (r[0] === '岗位')
            ? '<select class="sel" style="height:28px;min-width:150px;font-size:12px"><option value="">— 未指定，请选择 —</option>' +
              JOB_OPTS.map(function (o) { return '<option' + (o === r[1] ? ' selected' : '') + '>' + o + '</option>'; }).join('') + '</select>'
            : '<input value="' + r[1] + '">';
          return '<div class="field"><span class="fk">' + r[0] + '</span>' + ctrl + '<span class="conf"><i class="dot ' + r[3] + '"></i>' + r[2].toFixed(2) + '</span></div>';
        }).join('') +
        '<p class="note" style="margin-top:4px">岗位识别不到就留空，写入前从这里选一条；不再单独生成「岗位归属」任务。</p></div></div>' +
        '<div class="pgroup"><div class="gh"><span>事件</span><span class="mono">' + d.evt.length + ' 项</span></div><div class="gb">' +
        d.evt.map(function (r) {
          return '<div class="field"><span class="fk">' + r[0] + '</span><input value="' + r[1] + '"><span class="conf"><i class="dot ' + r[3] + '"></i>' + r[2].toFixed(2) + '</span></div>';
        }).join('') + '</div></div>' +
        '<div class="pgroup"><div class="gh"><span>写入预览</span><span class="mono">确认后生效</span></div><div class="gb">' +
        d.prev.map(function (p) { return '<div class="field"><span class="fk">' + p[0] + '</span><span>' + p[1] + '</span></div>'; }).join('') +
        '</div></div>' +
        '<div class="pgroup"><div class="gh"><span>这条消息的确认项</span><span class="mono">' + tasks.length + ' 条</span></div><div class="gb">' +
        (tasks.length ? tasks.map(function (t) {
          var close = !!CLOSE_ON_WRITE[t.type];
          return '<div class="tk"><span class="mono">' + t.id + '</span><b>' + TYPE_CN[t.type] + '</b><span>' + t.field + '</span>' +
            (close ? '<i class="g">随写入关闭</i>' : '<button class="btn quiet" data-act="okTask" data-id="' + m.id + '" data-tid="' + t.id + '">就地裁决</button>') + '</div>';
        }).join('') : '<p class="note">这条消息没有待确认的项。</p>') +
        (closeN ? '<p class="note" style="margin-top:6px">确认写入即视为已确认：这 ' + closeN + ' 个确认项一并关闭；不随写入关闭的项会转成这条消息的「待跟进」，在已写入态继续就地处理。</p>'
               : '<p class="note" style="margin-top:6px">这条消息没有需要关闭的确认项，写入只改台账。</p>') + '</div></div>' +
        '<div class="pgroup"><div class="gh"><span>写入影响面</span><span class="mono">确认前须过目</span></div><div class="gb">' +
        d.impact.map(function (p) { return '<div class="field"><span class="fk">' + p[0] + '</span><span>' + p[1] + '</span></div>'; }).join('') + '</div></div>' +
        '<p class="note">琥珀字段低于 0.85，红色字段是空值或解析失败：改好再确认写入，写入即视为已确认。</p>';
    }
    var leftCtx = d ? (
        '<div class="ctx"><div class="cth">上下文 3 条 · 命中段以黄底标出</div>' +
        d.ctx.map(function (c) {
          return '<div class="cm' + (c[3] ? ' hit' : '') + '"><span class="cmt">' + c[0] + ' ' + c[1] + '</span>' + esc(c[2]) + '</div>';
        }).join('') + '</div>' +
        '<div class="ctx"><div class="cth">抽取依据</div>' +
        d.basis.map(function (b) { return '<div class="cm2"><span>' + b[0] + '</span><span>' + b[1] + '</span></div>'; }).join('') + '</div>' +
        '<div class="ctx"><div class="cth">' + (m.state === 'done' ? '写入结果 · 系统现值 → 已写入' : '写入前核对 · 系统现值 → 本次写入') + '</div>' +
        d.base.map(function (b) {
          return '<div class="cm3"><span>' + b[0] + '</span><span class="old">' + b[1] + '</span><span class="to">→</span><span class="' + (b[2] === '保持不变' ? 'muted' : 'new') + '">' + b[2] + '</span></div>';
        }).join('') + '</div>'
      ) : '<div class="ctx"><div class="cth">解析上下文</div><div class="cm"><span class="cmt">已归档</span>该消息的原文与上下文保留在会话存档，可从「查看写入记录」回溯。</div></div>';
    openDrawer({
      wide: true,
      ey: '收件箱 · ' + st,
      title: m.conv === m.from ? m.from : m.conv + ' · ' + m.from,
      sub: m.time + ' · ' + m.src + ' · ' + m.text.slice(0, 18) + '…',
      body: '<div class="split wide"><div class="msgcol">' +
        '<div class="msg"><span class="meta">原文 · 不可编辑 · 企业微信会话存档</span>' +
        esc(m.text).replace('通过', '<mark>通过</mark>').replace('二面', '<mark>二面</mark>').replace('HR 面', '<mark>HR 面</mark>') +
        '</div>' + leftCtx +
        '</div><div class="parse">' + right + '</div></div>',
      foot:
        '' +
        (m.state === 'parsing' ? '<button class="btn" disabled>解析中…</button>' : '') +
        (m.state === 'review' ? (missingN
          ? '<button class="btn" disabled>补齐 ' + missingN + ' 项后可写入</button>'
          : '<button class="btn solid" data-act="confirmWrite" data-id="' + m.id + '">确认写入</button>') : '') +
        (m.state === 'failed' ? '<button class="btn solid" data-act="parse" data-id="' + m.id + '">重试</button><button class="btn ghost" data-act="manual" data-id="' + m.id + '">转手动录入</button>' : '') +
        (m.state === 'review' || m.state === 'failed' ? '<button class="btn ghost" data-act="ignore" data-id="' + m.id + '">标记忽略</button>' : '') +
        (m.state === 'ignored' ? '<button class="btn ghost" data-act="restore" data-id="' + m.id + '">恢复</button>' : '') +
        (m.state === 'done' ? '<button class="btn ghost" data-act="openApp" data-id="' + ((m.writes && m.writes.app) || 'APL-1177') + '">查看申请的写入记录</button>' : '')
    });
  }

  function setMsgState(id, st) {
    INBOX.forEach(function (m) { if (m.id === id) m.state = st; });
    renderInbox();
  }

  /* ---------------- 岗位 ---------------- */
  function renderJobs() {
    $('#jobList').innerHTML = JOBS.map(function (j) {
      var chip = j.status === '招聘中' ? 'green' : (j.status === '暂停' ? 'amber' : 'grey');
      return '<div class="jrow ' + (j.id === S.jobId ? 'on' : '') + '" data-act="job" data-id="' + j.id + '">' +
        '<div class="l1"><span>' + j.name + '</span><span class="chip ' + chip + '">' + j.status + '</span></div>' +
        '<div class="l2"><span>' + j.dept + ' · 需求 ' + j.need + ' / 入职 ' + j.hired + '</span><span class="mono">均分 ' + j.avg + '</span></div></div>';
    }).join('');
    var j = JOBS.filter(function (x) { return x.id === S.jobId; })[0];
    var paused = j.status === '暂停', closed = j.status === '关闭';
    var lockNote = closed ? '<p class="note" style="color:var(--muted2)">岗位已关闭，转只读；历史申请与匹配报告保留，不可新建申请。</p>'
      : (paused ? '<p class="note" style="color:var(--amber)">岗位已暂停：列表置灰，禁止新建申请，已排期面试不受影响。</p>' : '');
    var jdRows = [
      ['必备', ['React 5 年', 'TypeScript', '工程化落地', '性能优化'], ['0.94', '0.91', '0.78', '0.86']],
      ['优先', ['Node 服务端', '低代码平台', '英文文档'], ['0.62', '0.55', '0.71']],
      ['职责', ['负责招聘协同中台前端', '搭建组件库与规范', '配合算法侧做交互'], ['0.9', '0.84', '0.66']],
      ['维度', ['技术深度', '项目复杂度', '协作沟通'], ['0.88', '0.8', '0.74']]
    ];
    $('#jobDetail').innerHTML =
      '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px">' +
      '<div><h2 style="font-size:18px">' + j.name + '</h2><div class="note">' + j.dept + ' · ' + j.loc + ' · 招聘负责人 ' + j.owner + ' · 用人经理 ' + j.mgr + '</div></div>' +
      '<div style="display:flex;gap:8px"><button class="btn ghost"' + (closed ? ' disabled' : '') + '>编辑基础信息</button>' +
      '<button class="btn solid"' + (paused || closed ? ' disabled' : '') + '>新建申请</button></div></div>' +
      '<div class="kvline">' +
      '<span><b>需求人数</b><em class="mono">' + j.need + '</em></span>' +
      '<span><b>已入职</b><em class="mono">' + j.hired + '</em></span>' +
      '<span><b>平均匹配度</b><em class="mono">' + j.avg + '</em></span>' +
      '<span><b>最近更新</b><em class="mono">' + j.upd + '</em></span>' +
      '<span><b>在途申请</b><em class="mono">' + (j.need - j.hired) + ' 待入职</em></span>' +
      '</div>' + lockNote +
      '<div class="secthead"><h2>JD 与 AI 解析</h2><div style="display:flex;align-items:center;gap:8px">' +
      '<span class="chip amber">待确认 · ' + j.jd + '</span><select class="sel" style="min-width:120px"><option>' + j.jd + '（当前）</option><option>V2（历史）</option><option>V1（历史）</option></select>' +
      '<button class="btn ghost">重新解析</button><button class="btn solid">确认生效</button></div></div>' +
      '<div class="jdcols">' + jdRows.map(function (c) {
        return '<div class="jdcol"><h4>' + c[0] + '<span class="mono" style="font-size:11px">' + c[1].length + ' 项</span></h4><ul>' +
          c[1].map(function (t, i) {
            var v = parseFloat(c[2][i]);
            var d = v >= 0.85 ? 'g' : (v >= 0.7 ? 'a' : 'r');
            return '<li><span>' + t + '</span><span><i class="dot ' + d + '"></i> ' + c[2][i] + '</span></li>';
          }).join('') + '</ul></div>';
      }).join('') + '</div>' +
      '<p class="note" style="margin-top:8px">四栏字段可逐项编辑；红点字段必须人工填过才能确认生效，确认后生成新的 jd_version。</p>' +
      '<div class="secthead"><h2>评价维度</h2><span class="hint">权重合计 100%，改动在下次匹配生效</span></div>' +
      '<table class="dims"><colgroup><col><col style="width:110px"><col style="width:90px"></colgroup>' +
      '<thead><tr><th>维度</th><th>说明</th><th style="text-align:right">权重</th></tr></thead><tbody>' +
      [['技术深度', '编码与架构判断', '30%'], ['项目复杂度', '规模 / 角色 / 结果', '25%'], ['协作沟通', '跨团队推进', '25%'], ['业务理解', '招聘业务域', '20%']]
        .map(function (r) { return '<tr><td>' + r[0] + '</td><td style="color:var(--muted2)">' + r[1] + '</td><td class="mono" style="text-align:right">' + r[2] + '</td></tr>'; }).join('') +
      '</tbody></table>' +
      '<div class="suggest" style="margin-top:14px;display:flex;align-items:center;justify-content:space-between;gap:16px"><span><b>关联提示</b>已有 3 份匹配报告基于 ' + j.jd + ' 旧版本，确认生效后可一键重算（约 40 秒，不影响既有结论）。</span><button class="btn quiet" data-act="recalc">重算 3 份</button></div>';
  }
  S.jobId = 'fe';

  /* ---------------- 候选人 ---------------- */
  function scoreGlyph(sc) { return sc >= 80 ? 'f' : (sc >= 60 ? 'h' : 'e'); }
  function renderCand() {
    var stage = $('#candStage').value || 'all';
    var rows = CANDS.filter(function (c) { return stage === 'all' || c.stage === stage || (stage === '复面' && c.stage === '二面'); });
    $('#candSub').textContent = '按「候选人 × 岗位申请」展示 · 当前筛选 ' + rows.length + ' 条';
    $('#candRows').innerHTML = rows.map(function (c) {
      var ev = c.ev === '待确认' ? '<span class="chip amber">待确认</span>' : (c.ev === '已确认' ? '<span class="chip green">已确认</span>' : '<span class="lbl">无</span>');
      var rs = c.resume === '解析失败' ? '<span style="color:var(--red)">解析失败</span>' : c.resume;
      return '<tr data-act="cand" data-id="' + c.id + '"' + (c.status === 'rejected' ? ' style="opacity:.66"' : '') + '>' +
        '<td class="who-cell">' + c.n + '<em>' + c.id + '</em></td>' +
        '<td>' + c.job + '</td>' +
        '<td><span class="score ' + scoreGlyph(c.sc) + '">' + c.sc + '</span> <span class="mono" style="font-size:12px;color:var(--muted2)">' + c.ver + '</span></td>' +
        '<td>' + stg(c.stage) + '</td><td>' + rs + '</td><td>' + ev + '</td><td class="mono">' + c.upd + '</td></tr>';
    }).join('');
    if (!rows.length) $('#candRows').innerHTML = '<tr><td colspan="7" style="height:110px;text-align:center;color:var(--muted2)">该筛选下没有申请</td></tr>';
  }
  function renderCandDetail() {
    var c = CANDS.filter(function (x) { return x.id === S.cand.id; })[0];
    var tab = S.cand.tab;
    var stChip = c.status === 'rejected' ? '<span class="chip red">已终止</span>'
      : (c.status === 'hired' ? '<span class="chip green">已入职</span>' : '<span class="chip solid">进行中</span>');
    var tabs = [['basic', '基本信息'], ['resume', '简历解析'], ['app', '岗位申请'], ['timeline', '招聘时间线']];
    var panes = {
      basic: '<div class="idcard">' +
        '<div><div class="lbl">姓名 / 编号</div><div style="font-size:16px;font-weight:600;margin-top:2px">' + c.n + ' <span class="mono" style="font-size:12px;color:var(--muted2)">' + c.id + '</span></div></div>' +
        '<div><div class="lbl">来源</div><div style="margin-top:2px">企业微信 · 招聘-前端群 · 张薇转推荐</div></div>' +
        '<div><div class="lbl">联系方式（脱敏）</div><div style="margin-top:2px" class="mono">138****6621 <button class="btn quiet" data-act="reveal">展开</button></div></div>' +
        '<div><div class="lbl">归属 HR</div><div style="margin-top:2px">周敏</div></div>' +
        '<div><div class="lbl">标签</div><div style="margin-top:2px"><span class="chip grey">内推</span> <span class="chip grey">可即刻到岗</span></div></div>' +
        '<div><div class="lbl">其他申请</div><div style="margin-top:2px"><a href="#/candidates" style="border-bottom:1px solid var(--line)">数据平台前端 · 已终止</a></div></div>' +
        '<div><div class="lbl">当前公司 / 在职</div><div style="margin-top:2px">某电商中台 · 3 年 2 个月</div></div>' +
        '<div><div class="lbl">期望到岗</div><div style="margin-top:2px">2 周内 · 上海</div></div>' +
        '</div><p class="note" style="margin-top:12px">展开联系方式会记录查看人、时间与用途（审计）。字段改动走待确认，不直接覆盖台账。</p>' +
        '<div class="secthead"><h2>最近动态</h2><button class="btn quiet" data-act="ctab" data-t="timeline">看完整时间线</button></div>' +
        '<ul class="timeline">' +
        [['12-14 08:52', '阶段变更', '复面已排期（周四下午，面试官王臻）', '群消息 · 张薇 · 0.64'],
         ['12-13 20:40', '提交评价', '二面评价：建议进入（待确认）', '单聊 · 王臻 · 0.91'],
         ['12-09 14:22', '面试安排', '二面时间初定周四', '群消息 · 张薇 · 0.62']].map(function (r) {
          return '<li><span class="t">' + r[0] + '</span><span class="e"><b>' + r[1] + '</b> · ' + r[2] +
            '<span style="display:block;font-size:12px;color:var(--muted2);margin-top:2px">' + r[3] + '</span></span></li>';
        }).join('') + '</ul>',
      resume: '<div style="display:flex;align-items:center;gap:10px"><span class="chip green">已解析</span>' +
        '<select class="sel" style="min-width:150px"><option>简历 V2（当前）</option><option>V1（历史）</option></select>' +
        '<button class="btn ghost">上传新版本</button><button class="btn quiet">原件预览</button></div>' +
        '<div class="jdcols" style="margin-top:12px;grid-template-columns:repeat(3,1fr)">' +
        [['身份', [['姓名', '林嘉树', '0.98'], ['手机', '138****6621', '0.95']]],
         ['经历', [['当前公司', '某电商中台', '0.9'], ['在职时长', '3 年 2 个月', '0.86']]],
         ['技能', [['React', '5 年', '0.92'], ['Node', '未提及', '0.30']]]].map(function (g) {
          return '<div class="jdcol"><h4>' + g[0] + '</h4><ul>' + g[1].map(function (r) {
            var v = parseFloat(r[2]); var d = v >= 0.85 ? 'g' : (v >= 0.7 ? 'a' : 'r');
            return '<li><span>' + r[0] + '：' + r[1] + '</span><span><i class="dot ' + d + '"></i> ' + r[2] + '</span></li>';
          }).join('') + '</ul></div>';
        }).join('') + '</div><p class="note" style="margin-top:10px">逐字段可修正；红点字段（如 Node 未提及）建议人工确认后再重算匹配。</p>',
      app: '<div style="display:flex;align-items:center;gap:10px"><span class="lbl">申请切换</span>' +
        '<select class="sel" style="min-width:230px"><option>' + c.job + '（当前）</option><option>数据平台前端 · 已终止</option></select>' +
        '<button class="btn ghost">生成匹配报告</button><span class="chip green">评价 1 条 · 已确认</span></div>' +
        '<div class="report"><div class="rscore"><div class="lbl">岗位匹配度</div><div class="big">' + c.sc + '</div>' +
        '<div class="note mono" style="font-size:11px">规则 v2 / ' + c.ver + '</div></div>' +
        '<div class="rbody"><div class="lbl">五维</div><div class="dim5">' +
        [['技能', 88], ['经验', 82], ['复杂度', 76], ['协作', 71], ['业务', 64]].map(function (d) {
          return '<div class="d"><span>' + d[0] + '</span><span class="t"><i style="width:' + d[1] + '%"></i></span><span class="mono">' + d[1] + '</span></div>';
        }).join('') + '</div>' +
        '<div class="suggest" style="margin-top:10px"><b>优势</b><span>React 工程化 5 年，主导过组件库与性能治理，与 JD 必备项吻合 3/4。</span></div>' +
        '<div class="suggest" style="margin-top:8px"><b>差距</b><span>Node 服务端经验未提及；团队规模与跨端协作证据不足。</span></div></div></div>' +
        '<div class="evidence" style="margin-top:12px">“负责中台组件库，覆盖 30+ 业务线，首屏耗时从 2.1s 降到 0.9s”<span class="src">简历 V2 · 项目经历第 2 条 · 置信度 0.9</span></div>' +
        '<div class="secthead"><h2>面试评价</h2><span class="hint">评价卡 · 待确认 1 条</span></div>' +
        '<div class="evalcard"><div class="eh"><span>王臻 · 二面 · 建议进入</span><span class="chip amber">待确认</span></div>' +
        '<div class="eb">技术深度扎实，能讲清取舍；沟通略被动，需要引导。<br><span class="mono" style="font-size:11px;color:var(--muted2)">技术 4/5 · 复杂度 4/5 · 协作 3/5 · 业务 3/5 · 来源：单聊 · 12-13 20:40</span></div></div>' +
        '<p class="note" style="margin-top:12px">综合评估报告（P1）在 V1.0 只留入口；AI 归纳内容一律标注「辅助参考」。</p>',
      timeline: '<ul class="timeline">' +
        [['12-14 08:52', '阶段变更', '复面已排期（周四下午，面试官王臻）', '群消息 · 张薇', '0.64'],
         ['12-13 20:40', '提交评价', '二面评价：建议进入（待确认）', '单聊 · 王臻', '0.91'],
         ['12-11 18:02', '结果记录', '一面通过', '评价 · 李耕', '0.88'],
         ['12-09 14:22', '面试安排', '二面时间初定周四', '群消息 · 张薇', '0.62'],
         ['12-08 11:18', '新增申请', '由张薇转推荐创建申请', '群消息 · 王臻', '0.93']].map(function (r) {
          return '<li><span class="t">' + r[0] + '</span><span class="e"><b>' + r[1] + '</b> · ' + r[2] +
            '<span style="display:block;font-size:12px;color:var(--muted2);margin-top:2px">' + r[3] + ' · 置信度 ' + r[4] + '</span></span></li>';
        }).join('') + '</ul><p class="note" style="margin-top:10px">点任一条证据可定位到原始消息（原型中给出 toast 反馈）。</p>'
    };
    $('#candDetail').innerHTML =
      '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding-top:14px">' +
      '<div><h2 style="font-size:20px">' + c.n + ' <span class="mono" style="font-size:13px;color:var(--muted2)">' + c.id + '</span></h2>' +
      '<div class="note">' + c.job + ' · 匹配 ' + c.sc + '（' + c.ver + '） · 归属 周敏</div></div>' +
      '<div style="display:flex;gap:8px;align-items:center">' + stChip +
      '<button class="btn ghost"' + (c.status !== 'active' ? ' disabled' : '') + '>推进阶段</button>' +
      '<button class="btn danger"' + (c.status !== 'active' ? ' disabled' : '') + '>终止申请</button></div></div>' +
      '<div class="statusbar"><span class="dot ' + (c.status === 'active' ? 'g' : (c.status === 'hired' ? 'g' : 'r')) + '"></span>' +
      '当前阶段 <b>' + c.stage + '</b> · 评价 <b>' + c.ev + '</b> · 简历 <b>' + c.resume + '</b>' +
      '<span style="margin-left:auto" class="mono">最近更新 ' + c.upd + '</span></div>' +
      '<div class="tabs">' + tabs.map(function (t) {
        return '<button class="tab ' + (t[0] === tab ? 'on' : '') + '" data-act="ctab" data-t="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="pane on">' + panes[tab] + '</div>';
  }

  /* ---------------- 未决项（就地处理，不设独立审核页） ---------------- */
  /* 文档冲突 doc_diff：只在同步页「冲突处理」模块裁决；与收件箱消息冲突 conflict 严格分开 */
  var CF_TYPE_CN = { stage_result: '阶段与结果', ownership: '岗位归属', new_row: '文档新增行', deleted_row: '文档删除行', field_backfill: '可补全字段', locked_field: '禁止文档改写' };
  function docTasks() { return S.review.tasks.doc.tasks; }
  function docPending() { return docTasks().filter(function (t) { return (t.status || 'pending') === 'pending'; }); }
  function docResolved() { return docTasks().filter(function (t) { return t.status === 'resolved'; }); }
  function cfNow() {
    var d = new Date();
    return '12-14 ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }
  function cfWayLabel(t, way) {
    if (way === 'accept_doc') return t.ctype === 'field_backfill' ? '接受补全' : '以文档为准';
    if (way === 'accept_system') return t.ctype === 'deleted_row' ? '保留系统记录' : (t.ctype === 'field_backfill' ? '保持为空' : '以系统为准');
    if (way === 'merge') return '人工合并';
    if (way === 'draft_created') return '建候选人草案';
    if (way === 'ignored') return t.ctype === 'new_row' ? '忽略此行' : '忽略差异';
    if (way === 'rollback') return '回滚';
    return way || '—';
  }
  function cfSheet(t) {
    if (t.ctype === 'new_row' || t.ctype === 'deleted_row' || t.ctype === 'field_backfill') return '候选人总';
    return t.job === '岗位' ? '岗位需求' : '候选人岗位申请';
  }
  function syncDocCounts() {
    var n = docPending().length;
    ['#fbConflict', '#dashDocConflict', '#syncConflictCount'].forEach(function (sel) {
      var el = $(sel);
      if (el) el.textContent = n;
    });
  }
  function pushSyncLog(t, wayLabel, who, roll) {
    SYNCLOG.unshift({ t: cfNow(), s: cfSheet(t), o: t.name + ' · ' + t.field, r: wayLabel, who: who || '周敏', roll: roll || '回滚' });
  }
  function resolveDoc(id, way, reason) {
    var arr = docTasks();
    for (var i = 0; i < arr.length; i++) {
      if (arr[i].id === id && (arr[i].status || 'pending') === 'pending') {
        var t = arr[i];
        t.status = 'resolved';
        t.resolution = way;
        t.resolvedBy = '周敏';
        t.resolvedAt = cfNow();
        t.reason = reason || '';
        pushSyncLog(t, cfWayLabel(t, way) + (reason ? '｜理由：' + reason : ''), '周敏', '回滚');
        syncDocCounts();
        return true;
      }
    }
    return false;
  }
  function rollbackDoc(id, reason) {
    var arr = docTasks();
    for (var i = 0; i < arr.length; i++) {
      if (arr[i].id === id && arr[i].status === 'resolved') {
        var t = arr[i];
        var prev = cfWayLabel(t, t.resolution);
        t.status = 'pending';
        t.rolledBackFrom = prev;
        t.resolution = '';
        t.reason = '';
        pushSyncLog(t, '回滚（原：' + prev + '）' + (reason ? '｜理由：' + reason : ''), '周敏', '—');
        syncDocCounts();
        return true;
      }
    }
    return false;
  }
  function findTask(id) {
    if (TASKS[id]) return TASKS[id];
    var found = null;
    Object.keys(S.review.tasks).forEach(function (g) {
      S.review.tasks[g].tasks.forEach(function (t) { if (t.id === id) found = t; });
    });
    return found;
  }
  function msgRef(mid) {
    var m = INBOX.filter(function (x) { return x.id === mid; })[0];
    return m ? (m.time + ' · ' + m.conv + ' · ' + m.from) : mid;
  }
  /* 确认写入：随写入关闭的确认项关掉，其余转成这条消息的待跟进项 */
  function closeTasksOf(mid) {
    var m = INBOX.filter(function (x) { return x.id === mid; })[0];
    if (!m) return 0;
    var closed = 0;
    m.open = m.open || [];
    (m.tasks || []).forEach(function (tid) {
      var t = TASKS[tid];
      if (!t) return;
      if (CLOSE_ON_WRITE[t.type]) closed++;
      else m.open.push(tid);
    });
    m.tasks = [];
    return closed;
  }
  /* 就地裁决一条未决项（含待确认里的确认项） */
  function settle(mid, tid) {
    var m = INBOX.filter(function (x) { return x.id === mid; })[0];
    if (!m) return 0;
    m.tasks = (m.tasks || []).filter(function (x) { return x !== tid; });
    m.open = (m.open || []).filter(function (x) { return x !== tid; });
    return (m.tasks || []).length + (m.open || []).length;
  }
  function pendingItems() {
    return INBOX.reduce(function (n, m) {
      return n + openN(m) + (m.state === 'review' ? (m.tasks || []).length : 0);
    }, 0);
  }
  function refreshBadges() {
    var n = pendingItems();
    var b = $('#navInbox');
    if (b) { b.textContent = n; b.style.display = n ? '' : 'none'; }
    var d = $('#dashReviewBtn');
    if (d) {
      d.textContent = n ? '待办 ' + n : '没有待办项';
      d.disabled = n === 0;
      d.setAttribute('data-go', '#/inbox?f=todo');
    }
  }

  /* ---------------- 文档同步 ---------------- */
  function cfActionBtn(t, way, label, needReason) {
    return '<button class="btn quiet" data-act="cfDo" data-id="' + t.id + '" data-way="' + way + '"' +
      (needReason ? ' data-need-reason="1"' : '') + '>' + label + '</button>';
  }
  function cfActionsHtml(t) {
    if (t.ctype === 'new_row') {
      return cfActionBtn(t, 'draft_created', '建候选人草案', false) + cfActionBtn(t, 'ignored', '忽略此行', true);
    }
    if (t.ctype === 'locked_field') {
      return cfActionBtn(t, 'accept_system', '以系统为准', false) +
        '<button class="btn quiet" disabled title="匹配分 / 面试评价 / JD 文本不接受文档侧改写，只能以系统为准">以文档为准</button>' +
        '<button class="btn quiet" disabled title="禁止文档改写">合并</button>';
    }
    if (t.ctype === 'field_backfill') {
      return cfActionBtn(t, 'accept_doc', '接受补全', false) + cfActionBtn(t, 'accept_system', '保持为空', false);
    }
    if (t.ctype === 'deleted_row') {
      return cfActionBtn(t, 'accept_system', '保留系统记录', false);
    }
    return cfActionBtn(t, 'accept_system', '以系统为准', false) + cfActionBtn(t, 'accept_doc', '以文档为准', true) + cfActionBtn(t, 'merge', '人工合并', true);
  }
  function renderSync() {
    var pending = docPending(), resolved = docResolved();
    var c = pending.length;
    syncDocCounts();
    $('#syncSummary').innerHTML =
      '<div><div class="k">本次写回</div><div class="v">18 行</div></div>' +
      '<div><div class="k">跳过</div><div class="v">2 行</div></div>' +
      '<div><div class="k">冲突</div><div class="v" style="color:var(--amber)">' + c + ' 条</div></div>' +
      '<div><div class="k">失败</div><div class="v" style="color:var(--red)">1 行</div></div>';
    $('#syncMap').innerHTML = TABLES.map(function (t) {
      var chip = t.res === 'ok' ? '<span class="chip green">' + t.c + '</span>'
        : (t.res === 'warn' ? '<span class="chip amber">' + t.c + '</span>' : '<span class="chip red">' + t.c + '</span>');
      return '<tr><td class="nm">' + t.n + '</td><td class="mono" style="color:var(--muted2)">' + t.key + '</td><td>' + t.map + '</td><td>' + chip + '</td></tr>';
    }).join('');
    if ($('#cfType')) $('#cfType').value = S.sync.ctype || 'all';
    if ($('#cfStatus')) $('#cfStatus').value = S.sync.cstatus || 'pending';
    var lockedN = pending.filter(function (t) { return t.ctype === 'locked_field'; }).length;
    var rowN = pending.filter(function (t) { return t.ctype === 'new_row' || t.ctype === 'deleted_row'; }).length;
    $('#syncConflictSummary').innerHTML =
      '<div><div class="k">待裁决</div><div class="v" style="color:var(--amber)">' + c + '</div></div>' +
      '<div><div class="k">今日已裁决</div><div class="v" style="color:var(--green2)">' + resolved.length + '</div></div>' +
      '<div><div class="k">锁定字段（仅可系统为准）</div><div class="v">' + lockedN + '</div></div>' +
      '<div><div class="k">新增 / 删除行</div><div class="v">' + rowN + '</div></div>';
    var typeF = S.sync.ctype || 'all';
    var status = S.sync.cstatus || 'pending';
    var pool = status === 'resolved' ? resolved : pending;
    var docs = pool.filter(function (t) { return typeF === 'all' || t.ctype === typeF; });
    if (status === 'resolved') {
      docs = docs.slice().sort(function (a, b) { return (a.resolvedAt || '') < (b.resolvedAt || '') ? 1 : -1; });
    }
    $('#syncConflicts').innerHTML = docs.length ? docs.map(function (t) {
      var typeLabel = CF_TYPE_CN[t.ctype] || '文档差异';
      if (status === 'resolved') {
        return '<div class="cf-resolved">' +
          '<div style="min-width:0"><b>' + esc(t.name) + '</b> <span class="lbl" style="margin-left:6px">' + esc(t.field) + '</span>' +
          '<div class="note" style="margin-top:2px">' + typeLabel + ' · <span class="mono">' + t.id + '</span> · 系统 ' + esc(t.sys.v) + ' ↔ 文档 ' + esc(t.doc.v) + '</div>' +
          (t.reason ? '<div class="note" style="margin-top:2px">理由：' + esc(t.reason) + '</div>' : '') +
          '</div>' +
          '<div style="text-align:right;margin-left:auto"><span class="chip green">' + cfWayLabel(t, t.resolution) + '</span>' +
          '<div class="note" style="margin-top:3px">' + esc(t.resolvedBy) + ' · ' + esc(t.resolvedAt) + '</div></div>' +
          '<button class="btn quiet" data-act="cfRollback" data-id="' + t.id + '">回滚</button>' +
          '</div>';
      }
      return '<div class="tcard ' + (t.sla === 'y' ? 'sla-y' : '') + '" style="margin-top:0">' +
        '<div class="th"><div><div class="obj" style="font-size:13px">' + esc(t.name) + '<em>' + esc(t.field) + '</em>' +
        '</div><div class="note" style="margin-top:2px">' + esc(t.job) + ' · <span class="mono">' + t.id + '</span></div></div>' +
        '<span style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><span class="chip amber">文档冲突</span><span class="chip grey">' + typeLabel + '</span></span></div>' +
        '<div class="tb" style="padding:10px 12px;gap:8px"><div class="duo">' +
        '<div><div class="h"><span>系统 · 主写入口</span></div><div class="v" style="font-size:13px">' + esc(t.sys.v) + '</div><div class="t">' + esc(t.sys.m) + '</div></div>' +
        '<div><div class="h"><span>腾讯文档</span></div><div class="v" style="font-size:13px">' + esc(t.doc.v) + '</div><div class="t">' + esc(t.doc.m) + '</div></div></div>' +
        '<div class="note"><b>默认建议：</b>' + esc(t.suggest) + '</div>' +
        (t.raw ? '<details class="raw"><summary>查看证据原文（含上下文）</summary><div class="rawbody"><span class="src">' + esc(t.raw.from) + '</span>' + esc(t.raw.line) + '</div></details>' : '') +
        '</div>' +
        '<div class="tfoot"><span class="why">' + esc(t.impact) + '</span><span style="display:flex;gap:6px;flex-wrap:wrap">' + cfActionsHtml(t) + '</span></div></div>';
    }).join('') : '<div class="cf-empty">' + (status === 'resolved' ? '还没有已裁决的文档冲突。' : '当前筛选下没有待裁决的文档冲突。') + '</div>';
    var bb = $('#cfBatch');
    if (bb) {
      bb.disabled = status === 'resolved' || !lockedN;
      bb.textContent = '批量恢复锁定字段（' + lockedN + '）';
    }
    $('#syncLog').innerHTML = SYNCLOG.map(function (l) {
      return '<tr><td class="mono">' + l.t + '</td><td>' + l.s + '</td><td>' + l.o + '</td><td>' + l.r + '</td><td>' + l.who + '</td>' +
        '<td><button class="btn quiet">' + l.roll + '</button></td></tr>';
    }).join('');
  }

  sniffSync();

  // 注册第一次渲染
  function sniffSync() {
    $('#syncRun').addEventListener('click', function () {
      if (S.sync.running) { toast('同步进行中，禁止重复触发'); return; }
      openModal({
        title: '本次将写回 18 行，确认执行？',
        body: '<ul class="impact">' +
          '<li><span>岗位需求</span><b class="mono">2 行</b></li>' +
          '<li><span>候选人总</span><b class="mono">5 行</b></li>' +
          '<li><span>候选人岗位申请（含 1 行文档冲突不覆盖）</span><b class="mono">6 行</b></li>' +
          '<li><span>招聘事件</span><b class="mono">8 行</b></li>' +
          '<li><span>面试评价</span><b class="mono">3 行</b></li>' +
          '<li><span>待办事项（1 行预计失败）</span><b class="mono">0 行</b></li></ul>' +
          '<p class="note" style="margin-top:10px">文档冲突不自动覆盖，会进入同步页「冲突处理」模块，与收件箱的消息冲突分开裁决。</p>',
        ok: '确认同步',
        onOk: runSync
      });
    });
    $('#syncNow').addEventListener('click', function () { $('#syncRun').click(); });
    $('#exportBtn').addEventListener('click', function () { toast('已导出 XLSX（兜底口径：与系统同源，只读）'); });
    var cft = $('#cfType');
    if (cft) cft.addEventListener('change', function () { S.sync.ctype = this.value; renderSync(); });
    var cfs = $('#cfStatus');
    if (cfs) cfs.addEventListener('change', function () { S.sync.cstatus = this.value; renderSync(); });
    var cfb = $('#cfBatch');
    if (cfb) cfb.addEventListener('click', function () {
      var list = docPending().filter(function (x) { return x.ctype === 'locked_field'; });
      if (!list.length) { toast('当前没有可批量恢复的锁定字段冲突'); return; }
      openModal({
        title: '批量恢复锁定字段（' + list.length + ' 条）',
        body: '<p class="note" style="margin:0">匹配分、面试评价、JD 文本不接受文档侧改写，将全部恢复为系统值并逐条写入 sync_logs。</p>' +
          '<ul class="impact" style="margin-top:8px">' + list.map(function (x) { return '<li><span>' + x.name + ' · ' + x.field + '</span><b class="mono">以系统为准</b></li>'; }).join('') + '</ul>',
        ok: '批量以系统为准',
        onOk: function () {
          list.forEach(function (x) { resolveDoc(x.id, 'accept_system', '批量恢复：锁定字段不接受文档改写'); });
          renderSync();
          toast('已批量恢复 ' + list.length + ' 条锁定字段并写入日志');
        }
      });
    });
    syncDocCounts();
  }

  function runSync() {
    S.sync.running = true;
    var bar = $('#syncBar');
    var p = 0;
    $('#syncResult').innerHTML = '';
    $('#syncProgressLabel').textContent = '同步中 · 禁止重复触发';
    bar.style.width = '0%';
    var timer = setInterval(function () {
      p += 12 + Math.random() * 10;
      if (p >= 100) {
        p = 100;
        clearInterval(timer);
        S.sync.running = false;
        $('#syncProgressLabel').textContent = '部分成功 · 12-14 09:20';
        var cn = docPending().length;
        $('#syncResult').innerHTML = '<span style="color:var(--amber)">写回 18 行 · 跳过 2 行 · 冲突 ' + cn + ' 条 · 失败 1 行（待办事项接口 502，可重试失败项）</span>';
        toast('同步完成：部分成功，1 行失败、' + cn + ' 条文档冲突待裁决');
      }
      bar.style.width = p.toFixed(0) + '%';
    }, 260);
  }

  /* ---------------- 设置 ---------------- */
  function renderSettings() {
    var ro = S.settings.readonly;
    $('#permChip').textContent = ro ? '当前角色 HR · 只读（隐藏保存）' : '当前角色 管理员 · 可改规则';
    $('#togglePerm').textContent = ro ? '切换为管理员' : '切换为只读角色';

    $('#setInteg').innerHTML = INTEG.map(function (it, i) {
      var chip = it.st === 'ok' ? '<span class="chip green">正常</span>' : (it.st === 'warn' ? '<span class="chip amber">权限不足</span>' : '<span class="chip red">未配置</span>');
      var extra = (S.settings.checked === i) ? '<div class="note" style="margin-top:4px">检测中 → 已重跑：' + (it.st === 'ok' ? '全部通过' : 'drive.file 仍未授权，写回会被拒（错误码 403）') + '</div>' : '';
      return '<div class="integ"><div><div class="n">' + it.n + '</div><div class="d">' + it.d + '</div>' + extra + '</div>' +
        '<div style="display:flex;align-items:center;gap:8px">' + chip + '<button class="btn quiet" data-act="recheck" data-i="' + i + '">重新检测</button></div></div>';
    }).join('');

    $('#setWeights').innerHTML = WEIGHTS.map(function (w, i) {
      return '<div class="wrow"><div class="k">' + w.n + '<span>' + w.s + '</span></div>' +
        '<input class="weight" type="number" min="0" max="100" step="5" value="' + S.settings.weights[i] + '" data-w="' + i + '"' +
        (ro ? ' disabled' : '') + ' aria-label="' + w.n + '权重"></div>';
    }).join('');
    updWeightSum();

    $('#setPerms').innerHTML = PERMS.map(function (p) {
      return '<tr><td>' + p.r + '</td><td style="color:var(--muted)">' + p.s + '</td><td>' + p.e + '</td></tr>';
    }).join('');

    $('#setMap').innerHTML = GROUPMAP.map(function (m) {
      var chip = m.j === '未绑定' ? '<span class="chip red">未绑定</span>' : m.j;
      return '<tr><td>' + m.g + '</td><td>' + chip + '</td><td class="mono" style="color:var(--muted2)">' + m.t + '</td></tr>';
    }).join('');

    $('#setRules').innerHTML = RULES.map(function (r) {
      return '<div class="integ"><div><div class="n">' + r.n + '</div><div class="d">' + r.d + '</div></div>' +
        '<span class="mono" style="font-size:12px">' + r.v + '</span></div>';
    }).join('');

    $('#setVersions').innerHTML = VERSIONS.map(function (v) {
      return '<div class="integ"><div><div class="n mono" style="font-size:12px">' + v.n + '</div><div class="d">生效 ' + v.t + '</div></div>' +
        '<span class="mono">' + v.v + '</span></div>';
    }).join('');
    $('#setAudit').textContent = '操作人 周敏 · 12-14 09:12 · 规则版本 rule-2024.12.14-2' + (ro ? ' · 当前只读，改动被拒' : '');
  }
  function updWeightSum() {
    var sum = S.settings.weights.reduce(function (a, b) { return a + (+b || 0); }, 0);
    var el = $('#wSum');
    el.textContent = sum + '%';
    el.className = sum === 100 ? '' : 'bad';
    var ro = S.settings.readonly;
    $('#wSave').disabled = ro || sum !== 100;
    $('#wHint').textContent = sum === 100
      ? '合计 100%，保存后生成新 rule_config_version，新规则在下次匹配生效。'
      : '合计 ' + sum + '%，不等于 100%，保存已禁用。';
  }

  /* ---------------- 群内助手 ---------------- */
  function renderWx() {
    var html =
      '<div class="wxmsg"><div class="from">张薇 09:12</div>@RecruitAI 林嘉树现在什么进度？</div>' +
      '<div class="wxcard"><div class="ch"><span>查询结果</span><span>09:12</span></div>' +
      '<div class="cb"><div style="display:flex;justify-content:space-between"><span>林嘉树 · 高级前端工程师</span><span class="mono">86</span></div>' +
      '<div style="color:var(--muted);font-size:12px">复面 · 已排期周四下午 · 停留 5 天（超时）</div></div>' +
      '<div class="cf"><button class="btn quiet" data-go="#/candidates">查看详情</button></div></div>' +
      '<div class="wxmsg"><div class="from">王臻 14:22</div>@RecruitAI 高梓宁二面过了，评价我晚点补</div>';

    if (S.wx.state === 'ask') {
      html += '<div class="wxcard"><div class="ch"><span>待确认写入</span><span>14:22</span></div>' +
        '<div class="cb"><div>将写入 · 高梓宁 / 算法工程师</div>' +
        '<div style="font-size:12px;color:var(--muted)">事件：二面结果 = 通过（置信度 0.71，写回后进待跟进）<br>目标申请 APL-0995 · 证据：本条消息</div></div>' +
        '<div class="cf"><button class="btn solid" data-act="wxOk">确认</button><button class="btn ghost" data-act="wxNo">取消</button></div></div>';
    } else if (S.wx.state === 'done') {
      html += '<div class="wxcard"><div class="ch"><span>已写入 · 回执</span><span>14:23</span></div>' +
        '<div class="cb"><div>高梓宁 · 二面结果已记录（待补评价）</div>' +
        '<div class="mono" style="font-size:12px;color:var(--muted)">事件 EVT-2318 · 申请 APL-0995 · 待跟进 t3</div></div>' +
        '<div class="cf"><button class="btn quiet" data-go="#/inbox?f=todo">去补评价</button></div></div>';
    } else {
      html += '<div class="wxcard grey"><div class="ch"><span>已取消</span><span>14:23</span></div>' +
        '<div class="cb">该次写入已被取消，不可再确认。如需记录请重新发起。</div></div>';
    }

    html += '<div class="wxmsg"><div class="from">李耕 15:02</div>@RecruitAI 帮我把苏晓棠推到 HR 面</div>' +
      '<div class="wxcard"><div class="ch"><span>错误提示</span><span>15:02</span></div>' +
      '<div class="cb"><div style="color:var(--red)">阶段流转被规则拦截</div>' +
      '<div style="font-size:12px;color:var(--muted)">「Offer 审批中」不可直接回退到 HR 面。建议：先关闭当前 Offer 流程，或改用「记录结果」。</div></div>' +
      '<div class="cf"><button class="btn quiet" data-go="#/candidates">打开申请</button></div></div>';
    $('#wxThread').innerHTML = html;
  }

  /* ---------------- 路由 ---------------- */
  var PAGES = { dashboard: 'p-dashboard', inbox: 'p-inbox', jobs: 'p-jobs', candidates: 'p-candidates', sync: 'p-sync', settings: 'p-settings', assistant: 'p-assistant' };
  function route() {
    var h = (location.hash || '#/dashboard').replace(/^#\//, '');
    var qi = h.indexOf('?');
    var query = qi >= 0 ? h.slice(qi + 1) : '';
    var path = qi >= 0 ? h.slice(0, qi) : h;
    var seg = path.split('/');
    var name = seg[0] || 'dashboard';
    if (name === 'review') name = 'inbox';
    if (!PAGES[name]) name = 'dashboard';
    closeDrawer();
    closeModal();
    $$('.page').forEach(function (p) { p.classList.remove('on'); });
    $('#' + PAGES[name]).classList.add('on');
    $$('.nav').forEach(function (n) {
      n.classList.toggle('on', n.getAttribute('href') === '#/' + name);
    });
    $('#main').scrollTop = 0;

    if (name === 'candidates') {
      var stage = '';
      query.split('&').forEach(function (kv) {
        var p = kv.split('=');
        if (p[0] === 'stage') stage = decodeURIComponent(p[1] || '');
      });
      if (stage) {
        var has = $$('#candStage option').some(function (o) { return o.value === stage; });
        if (has) $('#candStage').value = stage;
        renderCand();
        $('#candFilterHint').textContent = '筛选：' + stage;
      } else {
        renderCand();
      }
      $('#p-candidates .phead h1').textContent = seg[1] ? '候选人详情' : '候选人管理';
      if (seg[1]) {
        var cc = CANDS.filter(function (x) { return x.id === seg[1]; })[0];
        $('#candSub').textContent = cc ? (cc.n + ' · ' + cc.job + ' · 归属 周敏 · 申请 ' + cc.id) : '未找到该申请';
      } else {
        $('#candSub').textContent = '按「候选人 × 岗位申请」展示 · 当前筛选 ' + CANDS.length + ' 条';
      }
      var cid = seg[1];
      if (cid) {
        S.cand.id = cid;
        S.cand.tab = 'basic';
        $('#candListWrap').hidden = true;
        $('#candDetail').hidden = false;
        $('#candBack').hidden = false;
        renderCandDetail();
      } else {
        $('#candListWrap').hidden = false;
        $('#candDetail').hidden = true;
        $('#candBack').hidden = true;
      }
    }
    if (name === 'inbox') {
      var fv = '';
      query.split('&').forEach(function (kv) { var p = kv.split('='); if (p[0] === 'f') fv = decodeURIComponent(p[1] || ''); });
      if (fv) { S.inbox.filter = fv; if ($('#inboxFilter')) $('#inboxFilter').value = fv; }
      renderInbox();
      refreshBadges();
    }
    if (name === 'sync') renderSync();
    if (name === 'settings') renderSettings();
  }
  window.addEventListener('hashchange', route);

  /* ---------------- 全局事件 ---------------- */
  document.addEventListener('click', function (e) {
    var go = e.target.closest('[data-go]');
    if (go) { location.hash = go.getAttribute('data-go'); return; }

    var t = e.target.closest('[data-act]');
    if (!t) return;
    var act = t.getAttribute('data-act');

    if (act === 'mcheck') {
      e.stopPropagation();
      var id = t.getAttribute('data-id');
      S.inbox.sel[id] = t.checked;
      renderInbox();
      return;
    }
    if (act === 'msg') {
      var cb = t.querySelector('input[type=checkbox]');
      if (cb && e.target !== cb) msgDrawer(t.getAttribute('data-id'));
      return;
    }
    if (act === 'parse') {
      var mid = t.getAttribute('data-id');
      setMsgState(mid, 'parsing');
      closeDrawer();
      toast('解析中…');
      setTimeout(function () {
        setMsgState(mid, 'review');
        toast('解析完成：4 个字段低于阈值 0.85，转待确认');
      }, 1200);
      return;
    }
    if (act === 'ignore') { setMsgState(t.getAttribute('data-id'), 'ignored'); closeDrawer(); toast('已忽略，可随时恢复'); return; }
    if (act === 'restore') { setMsgState(t.getAttribute('data-id'), 'parsing'); closeDrawer(); toast('已恢复，重新解析中'); setTimeout(function () { renderInbox(); }, 1200); return; }
    if (act === 'confirmWrite') {
      var cmid = t.getAttribute('data-id');
      var mm = INBOX.filter(function (x) { return x.id === cmid; })[0];
      var cd = mm.d || {};
      var cTasks = (mm.tasks || []).map(function (tid) { return findTask(tid); }).filter(Boolean);
      var cClose = cTasks.filter(function (tk) { return tk.msg === cmid && CLOSE_ON_WRITE[tk.type]; }).length;
      var cKeep = cTasks.length - cClose;
      var cFields = (cd.base || []).filter(function (b) { return b[2] !== '保持不变'; })
        .map(function (b) { return b[0] + ' ' + b[1] + ' → ' + b[2]; }).join('；');
      openModal({
        title: '确认写入这条消息？',
        body: '<ul class="impact">' +
          '<li><span>更新申请</span><b>' + (cd.prev ? cd.prev[0][1] : '—') + '</b></li>' +
          '<li><span>写入字段</span><b>' + (cFields || '仅更新跟进记录') + '</b></li>' +
          '<li><span>随写入关闭</span><b>' + cClose + ' 条确认项</b></li>' +
          '<li><span>转入待跟进</span><b>' + cKeep + ' 条（信息缺失 / 结果冲突）</b></li></ul>' +
          '<p class="note" style="margin-top:8px">写入即视为已确认：随写入关闭的确认项同时消失；转待跟进的项继续挂在这条消息上，就地补完即消失。</p>',
        ok: '确认写入',
        onOk: function () {
          if (cd.cand && !mm.writes) {
            mm.writes = {
              obj: cd.cand[0][1] + ' · ' + cd.cand[1][1],
              app: (cd.prev ? String(cd.prev[0][1]).split(' ')[0] : '—'),
              rows: (cd.base || []).filter(function (b) { return b[2] !== '保持不变'; }),
              ev: (cd.writes && cd.writes.ev) || '—',
              dest: (cd.writes && cd.writes.dest) || '—'
            };
          }
          var closed = closeTasksOf(cmid);
          setMsgState(cmid, 'done');
          closeDrawer();
          refreshBadges();
          toast('已写入；关闭 ' + closed + ' 个确认项' + (openN(mm) ? '，' + openN(mm) + ' 项转入待跟进' : ''));
        }
      });
      return;
    }
    if (act === 'openMsg') {
      var omid = t.getAttribute('data-id');
      location.hash = '#/inbox';
      setTimeout(function () { msgDrawer(omid); }, 80);
      return;
    }
    if (act === 'manual') {
      var mmid = t.getAttribute('data-id');
      setMsgState(mmid, 'review');
      msgDrawer(mmid);
      toast('已转手动录入：按待确认处理，字段由你填写');
      return;
    }
    if (act === 'queue') { queueDrawer(t.getAttribute('data-id')); return; }
    if (act === 'handled') { closeDrawer(); toast('已标记处理，写回台账并留审计'); return; }
    if (act === 'openApp') { closeDrawer(); location.hash = '#/candidates/C-1042'; return; }
    if (act === 'funnel') { location.hash = '#/candidates?stage=' + encodeURIComponent(t.getAttribute('data-stage')); toast('已锁定阶段：' + t.getAttribute('data-stage')); return; }
    if (act === 'dist') { location.hash = '#/candidates?score=' + encodeURIComponent(t.getAttribute('data-range')); toast('按匹配区间筛选：' + t.getAttribute('data-range')); return; }
    if (act === 'metric') { location.hash = '#/candidates'; return; }

    if (act === 'job') { S.jobId = t.getAttribute('data-id'); renderJobs(); return; }
    if (act === 'recalc') { toast('已排入重算队列：3 份匹配报告，约 40 秒'); return; }

    if (act === 'cand') { S.cand.id = t.getAttribute('data-id'); S.cand.tab = 'basic'; $('#candListWrap').hidden = true; $('#candDetail').hidden = false; $('#candBack').hidden = false; renderCandDetail(); return; }
    if (act === 'ctab') { S.cand.tab = t.getAttribute('data-t'); renderCandDetail(); return; }
    if (act === 'reveal') { toast('已展开联系方式；本次查看已记入审计日志'); t.textContent = '138****6621'; t.disabled = true; return; }

    if (act === 'cfDo') {
      var cid = t.getAttribute('data-id'), cway = t.getAttribute('data-way');
      var ctask = docTasks().filter(function (x) { return x.id === cid; })[0];
      if (!ctask) return;
      var cLabel = cfWayLabel(ctask, cway);
      var cNeed = !!t.getAttribute('data-need-reason');
      var submitCf = function () {
        var ta = document.querySelector('#mBody textarea');
        var reason = (cNeed && ta) ? ta.value.trim() : '';
        if (cNeed && !reason) { toast('理由必填，请填写后再次提交'); return; }
        resolveDoc(cid, cway, reason);
        renderSync();
        refreshBadges();
        toast('已裁决：' + cLabel + '，已写入 sync_logs，可在「已裁决」回滚');
      };
      if (cNeed) {
        openModal({
          title: cLabel + '：请填写理由',
          body: '<div style="display:grid;gap:8px"><span class="lbl">理由（必填，写入裁决日志并与 sync_logs 双向可查）</span>' +
            '<textarea class="inp" style="height:80px;width:100%;padding:6px 8px" placeholder="例：HR 已在文档侧确认改期，系统记录尚未同步"></textarea></div>' +
            '<p class="note" style="margin-top:8px">提交后写回所选一侧，状态转已裁决，可在已裁决列表回滚。</p>',
          ok: '提交裁决',
          onOk: submitCf
        });
        var ta0 = document.querySelector('#mBody textarea');
        var ok0 = $('#mOk');
        if (ta0 && ok0) {
          ok0.disabled = true;
          ta0.addEventListener('input', function () { ok0.disabled = !ta0.value.trim(); });
        }
      } else {
        submitCf();
      }
      return;
    }
    if (act === 'cfRollback') {
      var rbId = t.getAttribute('data-id');
      openModal({
        title: '回滚这次裁决？',
        body: '<div style="display:grid;gap:8px"><span class="lbl">回滚理由（必填）</span>' +
          '<textarea class="inp" style="height:72px;width:100%;padding:6px 8px" placeholder="例：文档改动实际是误改，需要恢复待裁决"></textarea></div>' +
          '<p class="note" style="margin-top:8px">回滚将生成反向 sync_logs，冲突回到待裁决列表并标注“曾回滚”。</p>',
        ok: '确认回滚',
        onOk: function () {
          var ta2 = document.querySelector('#mBody textarea');
          var r2 = ta2 ? ta2.value.trim() : '';
          if (!r2) { toast('回滚理由必填，请填写后再次提交'); return; }
          rollbackDoc(rbId, r2);
          renderSync();
          refreshBadges();
          toast('已回滚：冲突回到待裁决，并写入反向日志');
        }
      });
      var ta3 = document.querySelector('#mBody textarea');
      var ok3 = $('#mOk');
      if (ta3 && ok3) {
        ok3.disabled = true;
        ta3.addEventListener('input', function () { ok3.disabled = !ta3.value.trim(); });
      }
      return;
    }
    if (act === 'okTask' || act === 'okOpen' || act === 'rejOpen') {
      var smid = t.getAttribute('data-id'), stid = t.getAttribute('data-tid');
      var left = settle(smid, stid);
      refreshBadges();
      renderInbox();
      msgDrawer(smid);
      toast((act === 'rejOpen' ? '已驳回 ' : '已确认 ') + stid + '，这条消息还剩 ' + left + ' 项');
      return;
    }
    if (act === 'noop') { closeDrawer(); toast('原型演示：该动作在正式版接后端接口'); return; }
    if (act === 'retryFail') { toast('已重试 1 行失败项：写入成功（幂等，按 task_id 去重）'); return; }
    if (act === 'recheck') {
      var i = +t.getAttribute('data-i');
      S.settings.checked = i;
      t.textContent = '检测中…';
      t.disabled = true;
      setTimeout(function () { S.settings.checked = i; renderSettings(); toast('检测完成：' + (INTEG[i].st === 'ok' ? '全部通过' : '仍有权限不足项')); }, 900);
      return;
    }
    if (act === 'wxOk') { S.wx.state = 'done'; renderWx(); toast('已写入：事件 EVT-2318，申请 APL-0995'); return; }
    if (act === 'wxNo') { S.wx.state = 'cancel'; renderWx(); toast('已取消该次写入'); return; }
  });

  document.addEventListener('input', function (e) {
    var w = e.target.closest('[data-w]');
    if (w) {
      S.settings.weights[+w.getAttribute('data-w')] = +w.value || 0;
      updWeightSum();
    }
  });

  $('#inboxFilter').addEventListener('change', function (e) { S.inbox.filter = e.target.value; renderInbox(); });
  $('#inboxReset').addEventListener('click', function () {
    S.inbox.filter = 'todo'; S.inbox.sel = {};
    $('#inboxFilter').value = 'todo';
    $$('#p-inbox .sel').forEach(function (s) { s.selectedIndex = 0; });
    renderInbox(); toast('已重置筛选');
  });
  $('#checkAll').addEventListener('change', function (e) {
    INBOX.forEach(function (m) { S.inbox.sel[m.id] = e.target.checked; });
    renderInbox();
  });
  $('#batchClear').addEventListener('click', function () { S.inbox.sel = {}; renderInbox(); });
  $('#batchParse').addEventListener('click', function () {
    var sel = Object.keys(S.inbox.sel).filter(function (k) { return S.inbox.sel[k]; });
    var todo = sel.filter(function (id) {
      var m = INBOX.filter(function (x) { return x.id === id; })[0];
      return m.state === 'failed';
    });
    if (!todo.length) { toast('所选消息里没有失败项；已写入与已忽略不会被重复解析'); return; }
    todo.forEach(function (id) { setMsgState(id, 'parsing'); });
    toast('已重试 ' + todo.length + ' 条失败消息' + (sel.length > todo.length ? '，跳过 ' + (sel.length - todo.length) + ' 条' : ''));
    setTimeout(function () { todo.forEach(function (id) { setMsgState(id, 'review'); }); toast('重试完成，转待确认'); }, 1400);
  });
  $('#batchWrite').addEventListener('click', function () { toast('已提交写入；写不进去的字段留在各自的「待跟进」里'); });

  $('#candStage').addEventListener('change', renderCand);
  $('#candBack').addEventListener('click', function () {
    $('#candDetail').hidden = true; $('#candListWrap').hidden = false; $('#candBack').hidden = true;
    location.hash = '#/candidates';
  });

  $('#newJob').addEventListener('click', function () {
    openDrawer({
      ey: '岗位',
      title: '新建岗位',
      sub: '建完可上传 JD 让 AI 解析出必备 / 优先 / 职责 / 维度四栏',
      body: '<div style="display:grid;gap:10px">' +
        '<label class="lbl">岗位名<input class="inp" style="width:100%;margin-top:4px" placeholder="如 高级前端工程师"></label>' +
        '<label class="lbl">部门<input class="inp" style="width:100%;margin-top:4px" placeholder="如 研发部"></label>' +
        '<label class="lbl">需求人数<input class="inp" style="width:100%;margin-top:4px" value="1"></label>' +
        '<label class="lbl">用人经理<input class="inp" style="width:100%;margin-top:4px" placeholder="如 王臻"></label></div>' +
        '<p class="note" style="margin-top:12px">保存后进入岗位详情，JD 区默认「未上传」。</p>',
      foot: '<button class="btn solid" data-act="noop">创建并去上传 JD</button><button class="btn ghost" data-act="noop">取消</button>'
    });
  });
  $('#jdParse').addEventListener('click', function () { toast('JD 解析中：四栏骨架屏 → 待确认'); });

  $('#togglePerm').addEventListener('click', function () {
    S.settings.readonly = !S.settings.readonly;
    renderSettings();
    toast(S.settings.readonly ? '已切换为只读角色：保存按钮隐藏，改动被拒' : '已切换为管理员');
  });
  $('#recheck').addEventListener('click', function () { toast('正在重新检测三项集成…'); setTimeout(function () { toast('检测完成：腾讯文档仍缺 drive.file 授权'); }, 900); });
  $('#wReset').addEventListener('click', function () {
    S.settings.weights = [30, 25, 25, 10, 10];
    renderSettings();
    toast('已恢复默认 30 / 25 / 25 / 10 / 10');
  });
  $('#wSave').addEventListener('click', function () {
    if (S.settings.readonly) { toast('只读角色不可保存'); return; }
    toast('已保存：新规则在下次匹配生效，已生成 rule-2024.12.14-3');
  });

  /* ---------------- 启动 ---------------- */
  renderDash();
  renderInbox();
  renderJobs();
  renderCand();
  renderSettings();
  renderWx();
  refreshBadges();
  route();
})();
