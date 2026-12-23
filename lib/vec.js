// 词向量空间：8000 词 × 200 维，从 43GB 人类小说 PPMI+SVD 得到
// 维度方向由锚词平均向量定义，不写规则
import { readFileSync } from 'node:fs'

const buf = readFileSync(new URL('./emb.bin', import.meta.url))
const n = buf.readUInt32LE(0), d = buf.readUInt32LE(4)
const scale = new Float32Array(n)
for (let i = 0; i < n; i++) scale[i] = buf.readFloatLE(8 + i * 4)
const qOff = 8 + n * 4
const q = new Int8Array(buf.buffer, buf.byteOffset + qOff, n * d)
const WORDS = JSON.parse(readFileSync(new URL('./emb.words.json', import.meta.url), 'utf8'))
const DIRS = JSON.parse(readFileSync(new URL('./dirs.json', import.meta.url), 'utf8'))
const IDX = new Map(WORDS.map((w, i) => [w, i]))

// 每个方向在词表上的投影分布（用于 z-score 标准化）
const DIR_STAT = {}
{
  const dn = Object.keys(DIRS)
  const acc = {}
  for (const n of dn) acc[n] = { s: 0, s2: 0 }
  let cnt = 0
  for (let i = 0; i < n; i++) {
    const v = vec(i)
    if (!v) continue
    cnt++
    for (const nm of dn) {
      const p = dot(v, DIRS[nm])
      acc[nm].s += p
      acc[nm].s2 += p * p
    }
  }
  for (const nm of dn) {
    const mu = acc[nm].s / cnt
    const sd = Math.sqrt(Math.max(1e-9, acc[nm].s2 / cnt - mu * mu))
    DIR_STAT[nm] = { mu, sd }
  }
}

function dot(a, b) {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * b[i]
  return s
}

// 取词向量（反量化后归一化）
function vec(i) {
  const out = new Float32Array(d)
  let norm = 0
  for (let k = 0; k < d; k++) {
    const v = q[i * d + k] * scale[i]
    out[k] = v
    norm += v * v
  }
  norm = Math.sqrt(norm) || 1
  for (let k = 0; k < d; k++) out[k] /= norm
  return out
}
const VEC_CACHE = new Map()
function getVec(w) {
  if (VEC_CACHE.has(w)) return VEC_CACHE.get(w)
  const i = IDX.get(w)
  const v = i === undefined ? null : vec(i)
  VEC_CACHE.set(w, v)
  return v
}

// 最大匹配分词（只用词表内的词）
export function tokenize(text) {
  const out = []
  let i = 0
  while (i < text.length) {
    let matched = false
    for (const L of [4, 3, 2]) {
      const w = text.slice(i, i + L)
      if (w.length === L && IDX.has(w)) { out.push(w); i += L; matched = true; break }
    }
    if (!matched) i += 1
  }
  return out
}

// 文本向量 = 命中词向量的平均
// 带位置的分词：[{w, start, end}]
export function tokenizePos(text) {
  const out = []
  const n = text.length
  let i = 0
  while (i < n) {
    let matched = false
    const maxL = Math.min(6, n - i)
    for (let L = maxL; L >= 2; L--) {
      const w = text.slice(i, i + L)
      if (IDX.has(w)) { out.push({ w, start: i, end: i + L }); i += L; matched = true; break }
    }
    if (!matched) i++
  }
  return out
}

export function textVec(text) {
  const toks = tokenize(text)
  if (!toks.length) return null
  const acc = new Float32Array(d)
  let used = 0
  for (const t of toks) {
    const v = getVec(t)
    if (!v) continue
    for (let k = 0; k < d; k++) acc[k] += v[k]
    used++
  }
  if (!used) return null
  let norm = 0
  for (let k = 0; k < d; k++) { acc[k] /= used; norm += acc[k] * acc[k] }
  norm = Math.sqrt(norm) || 1
  for (let k = 0; k < d; k++) acc[k] /= norm
  return { vec: acc, tokens: toks, used }
}

// 投影到各维度方向，按词的显著度加权
// 单字情绪：分词只收 2 字以上，哭/笑/怒/怕 这些会被丢掉，单独补
const CHAR_DIM = {
  哭: '悲', 泣: '悲', 泪: '悲', 哀: '悲', 惨: '悲',
  笑: '喜', 乐: '喜', 欢: '喜',
  怒: '怒', 恨: '怒', 恼: '怒', 吼: '怒',
  怕: '惧', 惊: '惊', 吓: '惊', 慌: '惊',
  抖: '惧', 颤: '惧', 寒: '惧',
  羞: '羞', 愧: '羞',
  忍: '忍', 憋: '忍', 压: '忍',
  孤: '孤', 冷: '孤', 空: '孤',
  温: '温', 柔: '温', 轻: '温',
}

export function vecProfile(text) {
  const toks = tokenize(text)
  if (!toks.length) return null
  const dirNames = Object.keys(DIRS)
  const raw = Object.fromEntries(dirNames.map(k => [k, 0]))
  let used = 0
  for (const t of toks) {
    const v = getVec(t)
    if (!v) continue
    // 该词在各维度上的投影
    const proj = dirNames.map(name => {
      const dir = DIRS[name]
      let s = 0
      for (let k = 0; k < d; k++) s += v[k] * dir[k]
      return s
    })
    // 显著度 = 最大绝对投影（情感词高，虚词低）
    const sal = Math.max(...proj.map(Math.abs))
    if (sal < 0.05) continue
    // 中心化：减掉该词自身的平均投影，去掉"通用正/负"成分，只留相对偏向
    const pm = proj.reduce((a, b) => a + b, 0) / proj.length
    for (let i = 0; i < dirNames.length; i++) raw[dirNames[i]] += (proj[i] - pm) * sal
    used++
  }
  // 单字补充
  const charHits = {}
  for (const ch of text) {
    const d = CHAR_DIM[ch]
    if (d) charHits[d] = (charHits[d] || 0) + 1
  }
  const charTotal = Object.values(charHits).reduce((a, b) => a + b, 0)
  if (charTotal > 0) {
    // 按当前 raw 的量级定权重，避免被词淹没
    const mag = Math.max(0.3, Math.max(...Object.values(raw).map(Math.abs)))
    for (const [d, c] of Object.entries(charHits)) {
      raw[d] = (raw[d] || 0) + mag * 0.8 * (c / charTotal)
    }
    used += 1
  }
  if (!used) return null
  const tv = { tokens: toks, used }
  const tot = Object.values(raw).reduce((a, b) => a + Math.abs(b), 0) || 1
  const out = Object.entries(raw)
    .map(([k, v]) => ({ name: k, w: +(v / tot).toFixed(3) }))
    .sort((a, b) => b.w - a.w)
  return { top: out, tokens: tv.tokens.slice(0, 24), used: tv.used }
}

export function vecInfo() { return { words: n, dims: d, dirs: Object.keys(DIRS) } }

// 逐句维度评估：每句算向量，对比目标
// target = {维度: 期望值 0-1}，未列的视为 0
export function sentenceCheck(text, target, opts = {}) {
  // 不切引号内部：先按句末切，再把被引号截断的片段拼回去
  const raw = text.split(/(?<=[。！？…])/).map(s => s.trim()).filter(Boolean)
  const sents = []
  let buf = ''
  for (const s of raw) {
    buf += s
    const open = (buf.match(/“/g) || []).length
    const close = (buf.match(/”/g) || []).length
    if (open > close) continue
    if (buf.length >= 4) sents.push(buf)
    buf = ''
  }
  if (buf.length >= 4) sents.push(buf)
  const rows = []
  for (let i = 0; i < sents.length; i++) {
    const s = sents[i]
    const p = vecProfile(s)
    if (!p) { rows.push({ i, s, dims: null }); continue }
    const got = {}
    for (const t of p.top) got[t.name] = t.w
    // 与目标比：目标高但没命中 → 缺；目标低但很高 → 过
    const miss = [], over = []
    for (const [d, want] of Object.entries(target)) {
      const have = got[d] || 0
      if (want >= 0.5 && have < want * 0.5) miss.push(d)
      if (want <= 0.2 && have > 0.4) over.push(d)
    }
    rows.push({ i, s, dims: got, miss, over })
  }
  const missCount = {}
  for (const r of rows) for (const d of (r.miss || [])) missCount[d] = (missCount[d] || 0) + 1
  return { rows, missCount, n: rows.length }
}

// 按人物/线索分配目标维度，逐句核对
// plan = [{ who:'林昭', target:{忍:0.6} }, ...]；句中含 who 或所在段含 who 则套用
export function planCheck(text, plan) {
  const r = sentenceCheck(text, {})   // 只切句
  const out = []
  for (const row of r.rows) {
    const hit = plan.find(p => row.s.includes(p.who))
    if (!hit) { out.push({ ...row, target: null }); continue }
    const p = vecProfile(row.s)
    if (!p) { out.push({ ...row, target: hit.who, miss: [] }); continue }
    const got = {}
    for (const t of p.top) got[t.name] = t.w
    const miss = []
    for (const [d, want] of Object.entries(hit.target)) {
      if ((got[d] || 0) < want * 0.5) miss.push(d)
    }
    out.push({ ...row, target: hit.who, dims: got, miss })
  }
  return out
}

// 短句维度判定：用标记命中，不用向量平均
// 每句返回命中了哪些维度（按标记数量排序）
export function sentenceHits(s, topN = 3) {
  const toks = tokenizePos(s)
  if (!toks.length) return []
  const NEG = ['不','没','别','无','未','非','莫']
  const isNeg = (t) => {
    const pre = s.slice(Math.max(0, t.start - 2), t.start)
    const post = s.slice(t.end, Math.min(s.length, t.end + 3))
    return NEG.some(x => pre.includes(x)) || post.includes('没有') || post.includes('没')
  }
  const raw = {}
  for (const name of Object.keys(DIRS)) raw[name] = 0
  let n = 0
  for (const t of toks) {
    const i = IDX.get(t.w)
    if (i === undefined) continue
    const v = vec(i)
    const sign = isNeg(t) ? -1 : 1
    for (const name of Object.keys(DIRS)) {
      const st = DIR_STAT[name]
      raw[name] += sign * (dot(v, DIRS[name]) - st.mu) / (st.sd || 1)
    }
    n++
  }
  if (!n) return []
  // 标记命中加成
  const P = JSON.parse(readFileSync(new URL('./params.json', import.meta.url), 'utf8'))
  const dims = P.dims || {}
  for (const [name, d] of Object.entries(dims)) {
    const short = name.replace(/^(emotion|psych|rhet|desc)\./, '')
    let c = 0
    for (const [w] of d.markers) if (w.length >= 2 && s.includes(w)) c += 1
    if (c > 0) {
      const key = DIRS[name] ? name : (DIRS[short] ? short : null)
      if (key) raw[key] += c * 0.6
    }
  }
  // 单字情绪
  for (const [ch, d] of Object.entries(CHAR_DIM)) {
    if (s.includes(ch) && DIRS[d]) raw[d] += 0.5
  }
  const tot = Object.values(raw).reduce((a, b) => a + Math.abs(b), 0)
  if (tot < 1e-6) return []
  const out = Object.entries(raw).map(([name, v]) => ({ name, w: v / tot }))
  out.sort((a, b) => b.w - a.w)
  return out.filter(x => x.w > 0).slice(0, topN)
}

export function paragraphProfile(text, topN = 4) {
  const paras = text.split(/\n+/).map(s => s.trim()).filter(s => s.length >= 20)
  return paras.map((p, i) => {
    const v = vecProfile(p)
    if (!v) return { i, head: p.slice(0, 18), len: p.length, top: [], neutral: true }
    const ws = v.top.map(x => Math.abs(x.w))
    const mu = ws.reduce((a, b) => a + b, 0) / ws.length
    // 只保留超过均值 1.5 倍的，其余视为噪声
    const sig = v.top.filter(x => Math.abs(x.w) > mu * 1.5).slice(0, topN)
    return {
      i, head: p.slice(0, 18), len: p.length,
      top: sig.map(x => ({ name: x.name, w: x.w })),
      neutral: sig.length === 0,
    }
  })
}

// 分句级维度：按逗号/顿号/分号/冒号切开，每句单独评估
export function clauseProfile(text) {
  const out = []
  let pi = 0, si = 0
  for (const para of text.split('\n')) {
    const p = para.trim()
    if (!p) continue
    const sents = p.split(/(?<=[。！？…])/).map(x => x.trim()).filter(x => x.length >= 4)
    for (const s of sents) {
      si++
      const clean = s.replace(/[“”“”『』]/g, '')
      const parts = clean.split(/[，、；：]/).map(x => x.trim()).filter(x => x.length >= 3)
      const clauses = []
      for (const c of parts) {
        const hits = sentenceHits(c, 2)
        const mx = hits.length ? Math.abs(hits[0].w) : 0
        const sig = hits.filter(x => Math.abs(x.w) >= mx * 0.7)
        clauses.push({ text: c, dims: sig.map(x => ({ name: x.name, w: +x.w.toFixed(2) })) })
      }
      out.push({ pi, si, sent: s, clauses })
    }
    pi++
  }
  return out
}
