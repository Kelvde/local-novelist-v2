// 维度 / 语境 / 题材 / 三维坐标 / 标点 / 负指标
// 数据来源：43GB 人类小说全量统计（100K 词表、300 维词向量、200 语境簇、30 题材）
import { readFileSync } from 'node:fs'
import { textVec, tokenize } from './vec.js'

const P = JSON.parse(readFileSync(new URL('./params.json', import.meta.url), 'utf8'))
const DIMS = P.dims || {}
const PLANES = P.planes || []
const GENRES = P.genres || {}
const GENDIMS = P.genre_dims || {}
const STATS = P.stats || {}

// 语境中心
const ctxBuf = readFileSync(new URL('./ctx.bin', import.meta.url))
const CTX_K = P.ctx?.k || 0
const CTX_D = P.ctx?.dim || 0
const CTX = new Int8Array(ctxBuf.buffer, ctxBuf.byteOffset, CTX_K * CTX_D)

// 平面索引：assoc[a][b]
const ASSOC = new Map()
for (const [a, b, s] of PLANES) {
  if (!ASSOC.has(a)) ASSOC.set(a, new Map())
  if (!ASSOC.has(b)) ASSOC.set(b, new Map())
  ASSOC.get(a).set(b, s)
  ASSOC.get(b).set(a, s)
}
const planeVal = (a, b) => (ASSOC.get(a)?.get(b) ?? 0)

const count = (t, w) => t.split(w).length - 1

// ── 语境：文本向量到 200 个中心的最近邻 ──
export function detectScene(text) {
  const v = textVec(text)
  if (!v || !CTX_K) return null
  let best = -1, bestS = -2
  for (let c = 0; c < CTX_K; c++) {
    let s = 0
    for (let k = 0; k < CTX_D; k++) s += v[k] * CTX[c * CTX_D + k]
    if (s > bestS) { bestS = s; best = c }
  }
  return { scene: `语境${best}`, id: best, sim: +bestS.toFixed(3) }
}

// ── 维度命中 ──
export function detectDims(text) {
  const n = text.length
  if (n < 100) return null
  const k = 1000 / n
  const out = {}
  for (const [name, d] of Object.entries(DIMS)) {
    let c = 0
    for (const [w] of d.markers) c += count(text, w)
    if (c > 0) out[name] = { count: c, per1k: +(c * k).toFixed(2) }
  }
  return out
}

// ── 维度画像 ──
export function dimProfile(text) {
  const hits = detectDims(text)
  if (!hits) return null
  const sc = detectScene(text)
  const rows = Object.entries(hits)
    .map(([name, h]) => ({ name, actual: h.count, per1k: h.per1k }))
    .sort((a, b) => b.per1k - a.per1k)
  return { scene: sc?.scene || '—', sceneId: sc?.id ?? -1, top: rows.slice(0, 5), all: rows }
}

// ── 三维坐标：维度 × 二维关系 × 当前语境 ──
// p[v] = 自身命中 × (1 + Σ_u 关联(v,u)·命中(u) / 归一化)
export function tensorLookup(text) {
  const hits = detectDims(text)
  if (!hits) return null
  const names = Object.keys(hits)
  if (!names.length) return null
  const total = names.reduce((s, n) => s + hits[n].count, 0) || 1
  const p = {}
  for (const v of names) {
    let boost = 0
    for (const u of names) {
      if (u === v) continue
      boost += planeVal(v, u) * (hits[u].count / total)
    }
    p[v] = +(hits[v].count * (1 + boost / Math.max(1, names.length))).toFixed(2)
  }
  const rows = Object.entries(p).map(([name, v]) => ({ name, coord: v }))
    .sort((a, b) => b.coord - a.coord)
  return { top: rows.slice(0, 6), all: rows, scene: detectScene(text)?.scene }
}

// ── 题材 ──
export function detectGenre(text) {
  let best = null, bestN = 0
  for (const [g, ws] of Object.entries(GENRES)) {
    let c = 0
    for (const w of ws) c += count(text, w)
    if (c > bestN) { bestN = c; best = g }
  }
  if (!best) return null
  const d = GENDIMS[best] || {}
  const dims = Object.entries(d).sort((a, b) => b[1] - a[1]).slice(0, 5)
  return { genre: best, hits: bestN, dims }
}

// ── 标点 ──
const PUNCT_KEYS = ['，', '。', '！', '？', '、', '；', '：', '…', '—', '“', '”']
export function punctProfile(text) {
  const n = text.length
  if (n < 100) return null
  const k = 1000 / n
  const rows = []
  const bad = []
  const pct = STATS.punct_pct || {}
  for (const ch of PUNCT_KEYS) {
    const c = count(text, ch)
    const v = +(c * k).toFixed(2)
    const q = pct[ch]
    let state = 'ok', p10 = null, p90 = null
    if (q) {
      p10 = q[0]; p90 = q[2]
      if (v > p90 * 1.5) state = 'over'
      else if (p10 > 0.5 && v < p10 * 0.4) state = 'under'
    }
    rows.push({ ch, name: ch, value: v, count: c, state, p10, p90 })
  }
  // 异常引号
  for (const ch of ['“', '”', '『', '』']) {
    const c = count(text, ch)
    if (c > 0) bad.push({ ch, count: c })
  }
  return { n, rows, bad }
}

export function punctPattern(text) {
  const paras = text.split('\n')
  const cnt = new Map()
  let total = 0
  for (const p of paras) {
    const marks = p.match(/[，。！？、；：…—“”]/g) || []
    for (let i = 0; i + 1 < marks.length; i++) {
      const key = marks[i] + marks[i + 1]
      cnt.set(key, (cnt.get(key) || 0) + 1)
      total++
    }
  }
  const rows = [...cnt.entries()].map(([k, v]) => ({ key: k, n: v, pct: +(v / (total || 1) * 100).toFixed(2) }))
    .sort((a, b) => b.n - a.n).slice(0, 8)
  return { rows, total }
}

// ── 负指标 ──
export function negativeProfile(text) {
  const paras = text.split('\n').map(s => s.trim()).filter(Boolean)
  if (paras.length < 2) return null
  const lens = paras.map(p => p.length)
  const mu = lens.reduce((a, b) => a + b, 0) / lens.length
  const sd = Math.sqrt(lens.reduce((a, b) => a + (b - mu) ** 2, 0) / lens.length)
  const cv = +(sd / (mu || 1)).toFixed(2)
  const grams = p => { const s = new Set(); for (let i = 0; i + 1 < p.length; i++) s.add(p.slice(i, i + 2)); return s }
  let rep = 0, rn = 0
  for (let i = 0; i + 1 < paras.length; i++) {
    const a = grams(paras[i]), b = grams(paras[i + 1])
    if (!a.size || !b.size) continue
    let inter = 0
    for (const g of a) if (b.has(g)) inter++
    rep += inter / (a.size + b.size - inter)
    rn++
  }
  const MARK = '说问道笑喊叫看走跑站坐拿放打开关'
  const off = paras.filter(p => ![...p].some(c => MARK.includes(c)) && !p.includes('“')).length / paras.length
  return { paraCV: cv, adjRepeat: +(rep / (rn || 1)).toFixed(3), offTopic: +off.toFixed(2), paras: paras.length }
}

// ── 人物倾向：用行为类维度反推 ──
const IDEO = {
  '利己型': { '占便宜': 2.0, '推卸': 1.8, '算计': 1.5, '索取': 1.2, '利他': -1.5, '给予': -1.0 },
  '利他型': { '利他': 2.0, '给予': 1.5, '服从': 1.2, '占便宜': -1.2 },
  '控制型': { '控制': 2.0, '支配': 1.8, '服从': -1.0 },
  '隐忍型': { '隐忍': 2.0, '隐瞒': 1.5, '示弱': 0.6 },
  '攻击型': { '攻击': 2.0, '狠': 1.5, '救': -0.8 },
  '示弱型': { '示弱': 2.0, '服从': 1.0, '攻击': -1.0 },
  '欺骗型': { '骗': 2.0, '隐瞒': 1.5, '推卸': 0.6 },
  '憨厚型': { '憨厚': 2.0, '利他': 1.0, '给予': 1.0, '算计': -1.2, '骗': -1.0 },
  '精明型': { '精明': 2.0, '算计': 1.5, '占便宜': 0.6, '憨厚': -1.0 },
  '狠辣型': { '狠': 2.0, '攻击': 1.5, '悲悯': -1.2 },
}
export function ideoProfile(text) {
  const hits = detectDims(text)
  if (!hits) return null
  const beh = {}
  for (const [k, v] of Object.entries(hits)) beh[k] = v.per1k
  const out = []
  for (const [name, ws] of Object.entries(IDEO)) {
    let s = 0
    for (const [b, w] of Object.entries(ws)) s += (beh[b] || 0) * w
    out.push({ name, score: +s.toFixed(2) })
  }
  out.sort((a, b) => b.score - a.score)
  return { behaviors: beh, top: out.filter(x => x.score > 0).slice(0, 4), all: out }
}

export function sentences() { return [] }
export function statsInfo() { return { segments: STATS.segments, chars: STATS.chars, dims: Object.keys(DIMS).length, ctx: CTX_K, genres: Object.keys(GENRES).length } }

// ── 篇章层：维度转移 ──
const TRANS = JSON.parse(readFileSync(new URL('./trans.json', import.meta.url), 'utf8'))

// 给定当前段的维度分布，预测下一段该写什么
export function nextDims(text, k = 5) {
  const d = dimProfile(text)
  if (!d || !d.top.length) return null
  const acc = {}
  let wsum = 0
  for (const { name, actual } of d.top) {
    const t = TRANS[name]
    if (!t) continue
    const w = actual
    wsum += w
    for (const [n, l] of Object.entries(t.lift)) {
      acc[n] = (acc[n] || 0) + l * w
    }
  }
  if (!wsum) return null
  const out = Object.entries(acc)
    .map(([name, v]) => ({ name, score: +(v / wsum).toFixed(2) }))
    .sort((a, b) => b.score - a.score)
  return {
    cur: d.top.slice(0, 3).map(x => x.name),
    next: out.filter(x => x.score > 1.5).slice(0, k),
    slen: d.top[0] && TRANS[d.top[0].name] ? TRANS[d.top[0].name].slen : null,
  }
}
