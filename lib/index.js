// local-novelist-v2：全量 229 维的人味写作器。
// 未启用的对话里，它不占输入框上方，也不会往输入框塞任何东西。
import { readFileSync, writeFileSync } from 'node:fs'
import { metrics, score, fixes } from './style.js'
import { punctProfile, ideoProfile, detectGenre, negativeProfile, tensorLookup } from './dims.js'
import { vecProfile, vecInfo } from './vec.js'
import { humanScore } from './lrscore.js'
import { dimProfile } from './dims.js'
import { 判面, 意图, 打分, 指标, 就绪 as 数据就绪, 概况 } from './接入.js'
import { 计划, 处方文本 } from './计划.js'
import { 搜指令去重 } from './搜.js'
import { 语文查 } from './语文.js'
import { 推边界 } from './边界2.js'
import { 抽约束, 查违反 } from './第五维.js'

export const name = 'local-novelist-v2'

function loadModel() {
  try {
    return JSON.parse(readFileSync(new URL('./model.json', import.meta.url), 'utf8'))
  } catch {
    return null
  }
}

// 会话开关：只存 sessionId → 时间戳，不存任何对话内容
const STATE = new URL('./state.json', import.meta.url)
let state = { sessions: {} }
try {
  state = JSON.parse(readFileSync(STATE, 'utf8'))
} catch { /* 首次运行 */ }

function save() {
  try { writeFileSync(STATE, JSON.stringify(state)) } catch { /* 只读环境也不影响使用 */ }
}
const isOn = sid => !!(sid && state.sessions[sid])
function turnOn(sid) { state.sessions[sid] = Date.now(); save() }
function turnOff(sid) { delete state.sessions[sid]; save() }

const M = loadModel()
const V = (M && M.vars) || {}
const r1 = x => Math.round(x * 10) / 10
const band = k => (V[k] ? `${r1(V[k].p10)}–${r1(V[k].p90)}` : '—')
const med = k => (V[k] ? r1(V[k].p50) : '—')

// 只给数字和禁令，不解释
function directive() {
  const books = (M && M.books) || 0
  const yi = M && M.chars ? (M.chars / 1e8).toFixed(2) : '—'
  const pb = Math.round((V.paraSingle ? V.paraSingle.p50 : 0.43) * 100)
  return [
    `用中文写小说，按真人语料参数（${books} 本 / ${yi} 亿字统计）：`,
    `句子：中位 ${med('sentP50')} 字，P90 ${med('sentP90')} 字；每十句至少三句 ≤8 字，至少一句 ≥40 字；别句句等长。`,
    `段落：约 ${pb}% 的段落只有一句；允许一个词成段。`,
    `对话：占 ${Math.round((V.dlgRatio ? V.dlgRatio.p10 : 0.03) * 100)}–${Math.round((V.dlgRatio ? V.dlgRatio.p90 : 0.45) * 100)}% 篇幅，单句约 ${med('dlgLen')} 字；标签用“说 / 道 / 问”，不用“缓缓道”“淡淡道”。`,
    `每千字大致：的 ${med('deK')}，了 ${med('leK')}，着 ${med('zheK')}，语气词 ${med('particleK')}，逗号 ${med('commaK')}。`,
    `每千字“仿佛/宛如/似乎/一丝/一抹/缓缓/心中/眸光/嘴角/岁月/命运”合计不超过 ${V.moodK ? Math.max(2, Math.round(V.moodK.p50)) : 2} 次。`,
    `每千字至少 ${V.concreteK ? Math.round(V.concreteK.p10) : 10} 个实物词（门/窗/烟/雨/碗/钱/饭），${V.sensoryK ? Math.max(1, Math.round(V.sensoryK.p10)) : 2} 个身体感觉（疼/冷/烫/涩/腥）。`,
    `禁止：排比三连、段末总结句、直接命名情绪（"他很愤怒"）、对称对仗、每段都以景起兴、成语堆砌。`,
    `要做：让人说半句话；写错一次再改口；用物件代替心情；留一个不解释的动作；允许句子不完整。`,
  ].join('\n')
}

let last = null

// 写前处方：只给坐标和调色板，约 50 字，不塞长篇参数
function 处方(素材, 人物 = []) {
  try {
    // 在场者：只认边界推出来的“说过话的人”（句式可靠）
    // 人名自动抽取不可靠（真实人名不在 10 万词表里），需要时由用户显式指定
    let 在场 = []
    try {
      const 边 = 推边界(素材)
      在场 = [...(边.说过话 || []), ...(边.明确沉默 || [])].slice(0, 6)
    } catch {}

    // 第五维：从素材里抽作者硬约束
    let 约束 = []
    try { 约束 = 抽约束(素材) } catch {}

    const p = 计划({ 素材, 人物, 在场, 字: 400 })
    const 文 = 处方文本(p)
    const 骨 = p.段.map((d, i) => `段${i + 1}(${d.length}句): ${d.join(' / ')}`).join('\n')
    let 尾 = ''
    if (约束.length) 尾 += '\n\n【第五维·硬约束】\n' + 约束.map(c => `  [${c.来源}] ${c.约束}`).join('\n')
    return '\n\n【处方】\n' + 文 + '\n\n【骨架】\n' + 骨 + 尾
  } catch (e) { return '\n\n【处方生成失败】' + e.message }
}

// 语文检查：给一段文字，返回错误和提示
function 语文体检(文本) {
  try { return 语文查(文本) } catch { return { 错误: [], 提示: [] } }
}

function 载入乙() {
  try {
    return JSON.parse(readFileSync(new URL('./数据/乙_用法库.json', import.meta.url), 'utf8'))
  } catch { return {} }
}

function negLabel(n) {
  if (n.offTopic > 0.47) return '离题偏多'
  if (n.paraCV > 0.79) return '段长过齐'
  if (n.paraCV < 0.40) return '段长过均'
  if (n.adjRepeat > 0.05) return '重复偏多'
  return '自然'
}

function negNote(n) {
  return `CV${n.paraCV} 重复${n.adjRepeat} 离题${n.offTopic}（人类 CV0.40-0.79 重复≤0.05 离题0.06-0.47）`
}

function punctLabel(p) {
  if (p.bad.length) return '异常引号'
  const over = p.rows.filter(r => r.state === 'over')
  const under = p.rows.filter(r => r.state === 'under')
  if (!over.length && !under.length) return '正常'
  return (over.length ? '偏多:' + over[0].name : '') + (under.length ? ' 偏少:' + under[0].name : '')
}

function punctNote(p) {
  if (p.bad.length) return p.bad[0].ch + p.bad[0].ch.replace('“','”') + ' 在 43GB 人类小说里出现 0 次'
  const bad = [...p.rows.filter(r => r.state === 'over'), ...p.rows.filter(r => r.state === 'under')]
  if (!bad.length) return '标点密度落在人类 P10–P90 区间内'
  const r = bad[0]
  return r.name + ' ' + r.value + '/千字，人类 ' + r.p10 + '–' + r.p90
}

function analyse(text, source) {
  const m = metrics(text)
  if (!m) return null
  const sc = score(m, M)
  const learned = humanScore(text)
  const prof = dimProfile(text)
  // 新数据层：125 维判面 + 语文硬指标
  let 面 = null, 语 = null
  if (数据就绪()) {
    try { 面 = 判面(text); 语 = 指标(text) } catch { /* 数据缺失不影响旧路径 */ }
  }
  last = { source, m, sc, learned, prof, 面, 语, at: Date.now() }
  return last
}

// 点一次就启用本对话并继续执行；没点过的对话不会有任何动作
function ensure(scope) {
  const sid = scope.sessionId
  if (!sid) return null
  if (!isOn(sid)) { turnOn(sid); return 'new' }
  return 'on'
}

export function apply(ctx) {
  ctx.inject(['dshGo'], (ctx) => {
    // 加号面板工具 1：先体检草稿，再把指令写进输入框
    ctx.dshGo.on('novel2', (scope, event) => {
      const st = ensure(scope)
      if (st === null) return { toast: '请在对话里点这个工具' }
      const d = String(scope.draft || '').trim()
      let note = d ? '素材收到，发出去就行' : '写人物、地点、一句冲突'
      if (d.length >= 40) {
        const r = analyse(d, 'draft')
        if (r) {
          const bad = fixes(r.sc.items, 2)
          note = bad.length ? `人味 ${r.sc.total}：${bad[0]}` : `人味 ${r.sc.total}，可以写`
        }
      }
      const 方 = d ? 处方(d) : ''
      return { insert: ((d ? `人味：\n${d}` : '人味：') + 方).slice(0, 1900), toast: note.slice(0, 40) }
    })

    // 加号面板工具 2：接着写
    ctx.dshGo.on('cont2', (scope, event) => {
      const st = ensure(scope)
      if (st === null) return { toast: '请在对话里点这个工具' }
      const d = String(scope.draft || '').trim()
      if (!d) return { toast: '先写两句开头，再点接着写' }
      // 续写也要搜，只搜还没搜过的
      let 搜 = ''
      try { 搜 = '\n\n' + 搜指令去重(d, '', true).join('\n') } catch {}
      return {
        insert: `人味：接着写\n${d}${搜}`.slice(0, 1900),
        toast: '接着写（含搜资料）',
      }
    })

    // 长按回复：去 AI 味
    ctx.dshGo.on('fix2', (scope, event) => {
      if (ensure(scope) === null) return { toast: '请在对话里长按' }
      const msg = String(scope.message || '').trim()
      if (msg.length < 40) return { toast: '这条太短，没什么可改的' }
      const r = analyse(msg, 'message')
      if (!r) return { toast: '读不出足够的中文句子' }
      const 语 = 语文体检(msg)
      const 语注 = 语.错误.length ? `语文 ${语.错误.length} 处：${语.错误[0]}` : (语.提示.length ? `语文提示：${语.提示[0]}` : '语文无误')
      const bad = fixes(r.sc.items, 3)
      return {
        insert: '人味：把上面那条改成人写的，别解释。',
        toast: bad.length ? `检出 ${bad.length} 处偏离` : '整体还行，句子偏匀',
      }
    })

    // 长按回复：体检
    ctx.dshGo.on('scan2', (scope, event) => {
      const msg = String(scope.message || '').trim()
      if (!msg) return { toast: '没有内容' }
      const r = analyse(msg, 'message')
      if (!r) return { toast: '中文太少，测不准' }
      const bad = fixes(r.sc.items, 2)
      const 面 = r.面 ? '｜' + r.面.顶级.slice(0, 2).map(x => x.名).join(' ') : ''
      return { toast: `人味 ${r.learned}%${面}${bad.length ? '：' + bad[0] : ''}`.slice(0, 40) }
    })

    // 面板：模型参数 + 本对话开关
    ctx.dshGo.panel('dna2', {
      view: (scope) => ({
        type: 'stack',
        title: '人味参数',
        children: [
          { type: 'callout', tone: 'info', text: { $: 'data.head' } },
          { type: 'callout', tone: { $: 'data.switchTone' }, text: { $: 'data.switchText' } },
          { type: 'metric', label: '当前人味分', value: { $: 'data.score' }, caption: { $: 'data.scoreNote' }, tone: { $: 'data.tone' } },
          { type: 'metric', label: '识别场景', value: { $: 'data.scene' }, caption: { $: 'data.sceneNote' } },
          { type: 'metric', label: '标点', value: { $: 'data.punct' }, caption: { $: 'data.punctNote' }, tone: { $: 'data.punctTone' } },
          { type: 'metric', label: '人物倾向', value: { $: 'data.ideo' }, caption: { $: 'data.ideoNote' } },
          { type: 'metric', label: '向量情绪', value: { $: 'data.vecTop' }, caption: { $: 'data.vecNote' }, tone: { $: 'data.vecTone' } },
          { type: 'metric', label: '229维判面', value: { $: 'data.面顶' }, caption: { $: 'data.面注' }, tone: 'info' },
          { type: 'metric', label: '语文指标', value: { $: 'data.语值' }, caption: { $: 'data.语注' }, tone: { $: 'data.语调' } },
          { type: 'metric', label: '语境·题材', value: { $: 'data.境题' }, caption: { $: 'data.境注' }, tone: 'info' },
          { type: 'metric', label: '题材', value: { $: 'data.genre' }, caption: { $: 'data.genreNote' } },
          { type: 'metric', label: '自然度', value: { $: 'data.negTop' }, caption: { $: 'data.negNote' }, tone: { $: 'data.negTone' } },
          { type: 'chart', kind: 'bar', categories: ['1–10', '11–20', '21–30', '31–40', '41–60', '60+'], series: [{ name: '人类', values: humanHist() }], caption: '人类句长分布（字）' },
          { type: 'list', items: { $: 'data.items' } },
          { type: 'callout', tone: { $: 'data.tipTone' }, text: { $: 'data.tip' } },
          { type: 'actions', items: scope.sessionId ? [
            { label: '启用本对话', action: 'on', style: 'primary' },
            { label: '关闭', action: 'off' },
            { label: '写进输入框', action: 'inject' },
          ] : [
            { label: '刷新', action: 'refresh' },
          ] },
        ],
      }),
      data: (scope, emit) => {
        const on = isOn(scope.sessionId)
        const sc = last ? last.sc : null
        emit({
          head: `${(M && M.books) || 0} 本整本读完 · ${M && M.chars ? (M.chars / 1e8).toFixed(2) : '—'} 亿字 · ${(M && M.params ? M.params.bigrams + M.params.chars + M.params.four : 0)} 维参数压成 14 条刻度`,
          switchTone: on ? 'good' : 'info',
          switchText: on ? '本对话已启用，其他对话不受影响' : '本对话未启用：加号面板和长按菜单只会提示，不会改动输入框',
          score: last && last.learned != null ? String(last.learned) : (sc ? String(sc.total) : '—'),
          scoreNote: last && last.learned != null ? `229 维情感模型 · ${last.source === 'draft' ? '草稿' : '最近一条'}` : '点“人味开写”或长按回复体检',
          面顶: last && last.面 ? last.面.顶级.slice(0, 2).map(x => x.名 + x.值.toFixed(2)).join(' ') : '—',
          面注: last && last.面 ? `${last.面.词数} 词落在 229 维，取前二` : '素材或正文里有词才会算',
          语值: last && last.语 ? `P50 ${last.语.P50}字` : '—',
          语注: last && last.语 ? `短句${(last.语.短句比*100).toFixed(0)}% 长句${(last.语.长句比*100).toFixed(0)}% 套话${last.语.套话每千字}` : '句长·短句·长句·套话',
          语调: last && last.语 && (last.语.短句比 > 0.30 || last.语.套话每千字 > 2) ? 'warn' : 'good',
          境题: last && last.面 ? '6 语境 / 5 题材（全量聚类）' : '—',
          境注: '语境由坐标聚类推出，题材由语境残差推出',
          genre: last && last.genre ? last.genre : '—',
          genreNote: last && last.genre ? '5 题材簇（残差聚类）' : '未命中题材词',
          negTop: last && last.neg ? negLabel(last.neg) : '—',
          negNote: last && last.neg ? negNote(last.neg) : '段长变异 / 相邻段重复 / 离题段',
          negTone: last && last.neg && (last.neg.offTopic > 0.47 || last.neg.paraCV > 0.79) ? 'warn' : 'good',
          vecTop: last && last.vec && last.vec.top.length ? last.vec.top[0].name + last.vec.top[0].w : '—',
          vecNote: last && last.vec
            ? last.vec.top.slice(0, 4).map(x => x.name + x.w).join(' · ') + `  (${vecInfo().words}词/${vecInfo().dims}维)`
            : '8000 词 × 200 维向量空间',
          vecTone: last && last.vec && last.vec.top.length && last.vec.top[0].w > 0.3 ? 'good' : 'warn',
          ideo: last && last.ideo && last.ideo.top.length ? last.ideo.top[0].name : '—',
          ideoNote: last && last.ideo && last.ideo.top.length
            ? last.ideo.top.slice(0, 3).map(x => x.name + x.score).join(' · ') + '（行为反推）'
            : '23 项行为 → 12 种人格',
          punct: last && last.punct ? punctLabel(last.punct) : '—',
          punctNote: last && last.punct ? punctNote(last.punct) : '逗号/句号/感叹号对比人类分布',
          punctTone: last && last.punct && (last.punct.bad.length || last.punct.rows.some(r => r.state === 'over' || r.state === 'under')) ? 'warn' : 'good',
          scene: last && last.prof && last.prof.scene ? last.prof.scene : '—',
          sceneNote: last && last.prof && last.prof.top && last.prof.top.length
            ? '情绪密度：' + last.prof.top.slice(0, 3).map(x => x.name.replace('emotion.', '').replace('psych.', '') + ' ' + x.actual + '/' + x.expected).join(' · ')
            : '37 维情绪标记 · 43GB 人类小说统计',
          tone: sc ? (sc.total >= 80 ? 'good' : sc.total >= 60 ? 'warn' : 'bad') : 'info',
          items: sc ? listItems(sc) : [],
          tipTone: sc && fixes(sc.items, 1).length ? 'warn' : 'good',
          tip: sc ? (fixes(sc.items, 2).join('；') || '各项都在人类区间内') : '先测一次，这里只列偏离项',
        })
        return () => {}
      },
      actions: {
        on: (scope) => { turnOn(scope.sessionId); return { refresh: true, toast: '已启用本对话' } },
        off: (scope) => { turnOff(scope.sessionId); return { refresh: true, toast: '已关闭本对话' } },
        inject: (scope) => (isOn(scope.sessionId)
          ? { insert: directive().slice(0, 1900), toast: '参数已写进输入框' }
          : { toast: '先启用本对话' }),
      },
    })
  })
}

function humanHist() {
  const h = (M && M.sent_hist) || []
  if (!h.length) return [34, 26, 18, 11, 7, 3]
  const buckets = [[1, 10], [11, 20], [21, 30], [31, 40], [41, 60], [61, 123]]
  const out = buckets.map(([a, b]) => h.slice(a, b + 1).reduce((x, y) => x + y, 0))
  const tot = out.reduce((x, y) => x + y, 0) || 1
  return out.map(x => Math.round(x / tot * 1000) / 10)
}

function listItems(sc) {
  const bad = sc.items.filter(i => i.verdict !== 'ok').slice(0, 6)
  if (!bad.length) return [{ title: '全部在区间内', subtitle: '14 项刻度都没跑偏', trailing: '✓', tone: 'good' }]
  return bad.map(it => {
    const s = it.scale || 1
    const you = it.unit === '成' ? `${Math.round(it.x * 100)}%` : `${r1(it.x * s)}`
    return {
      title: it.label,
      subtitle: `你 ${you} · 人类 ${r1(it.lo * s)}–${r1(it.hi * s)}`,
      trailing: it.verdict === 'warn' ? '偏' : '×',
      tone: it.verdict === 'warn' ? 'warn' : 'bad',
    }
  })
}
