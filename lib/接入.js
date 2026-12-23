// 读取十二步产出的数据，供面板和写作使用
import { readFileSync } from 'node:fs'

const 目录 = new URL('./数据/', import.meta.url)
const 读 = (名) => readFileSync(new URL(名, 目录))
const 读JSON = (名) => JSON.parse(读(名).toString('utf8'))

let 缓存 = null
function 载入() {
  if (缓存) return 缓存
  const 词表 = 读JSON('词表.json')
  const 维度 = 读JSON('维度.json')
  const b = 读('词情感向量.bin')
  const k = b.readUInt32LE(0)
  const 尺度 = b.readFloatLE(4)
  const 中位 = []
  for (let i = 0; i < k; i++) 中位.push(b.readFloatLE(8 + i * 4))
  const 数据 = new Int8Array(b.buffer, b.byteOffset + 8 + k * 4, 词表.length * k)
  缓存 = {
    词表, 维度, k, 尺度, 中位, 数据,
    词下标: new Map(词表.map((w, i) => [w, i])),
    维名: Object.keys(维度),
    语境: 读JSON('语境.json'),
    题材: 读JSON('题材.json'),
    手法: 读JSON('手法.json'),
    甲: 读JSON('甲_权重表.json'),
    乙: 读JSON('乙_用法库.json'),
  }
  return 缓存
}

// 最长匹配分词
export function 分词(文本) {
  const { 词下标 } = 载入()
  const 出 = []
  let i = 0
  while (i < 文本.length) {
    let 命中 = false
    for (let L = Math.min(6, 文本.length - i); L >= 2; L--) {
      const w = 文本.slice(i, i + L)
      if (词下标.has(w)) { 出.push(w); i += L; 命中 = true; break }
    }
    if (!命中) i++
  }
  return 出
}

// 文本 → 125 维分布（词向量平均）
// 虚词/泛词：不承载情感，跳过（不能用词频排名代替，高频动词也被排在前面）
const 泛词 = new Set(['没有','一个','自己','什么','他们','我们','这个','那个','时候','知道',
  '觉得','可能','已经','还是','这样','如果','因为','所以','现在','一些','可以','应该','需要',
  '不是','就是','还有','以及','但是','然后','于是','而且','或者','虽然','因此','别的','别的',
  '一样','多少','怎么','这里','那里','起来','出来','过来','下来','上去','进去','回来','的话'])

// 字向量：未登录词的字合成回退
let 字表 = null
function 载字() {
  if (字表) return 字表
  try {
    const 字 = 读JSON('字向量.json')
    const buf = readFileSync(new URL('./数据/字情感向量.bin', import.meta.url))
    const k = buf.readUInt32LE(0)
    const 尺度 = buf.readFloatLE(4)
    const 中位 = new Float32Array(k)
    for (let d = 0; d < k; d++) 中位[d] = buf.readFloatLE(8 + d*4)
    const 基 = 8 + k*4
    const 数 = (buf.length - 基) / k
    const 下标 = new Map(字.map((c, i) => [c, i]))
    字表 = { 字, 下标, k, 尺度, 中位, buf, 基 }
  } catch { 字表 = null }
  return 字表
}

// 未登录词：用它的字合成一个 125 维向量
function 字合成(w) {
  const Z = 载字()
  if (!Z) return null
  const 和 = new Float32Array(Z.k)
  let 计 = 0
  for (const c of w) {
    const i = Z.下标.get(c)
    if (i === undefined) continue
    const o = Z.基 + i * Z.k
    for (let d = 0; d < Z.k; d++) 和[d] += Z.buf.readInt8(o + d) * Z.尺度 + Z.中位[d]
    计++
  }
  if (!计) return null
  for (let d = 0; d < Z.k; d++) 和[d] /= 计
  return 和
}

// 标记表：词 → 它作为标记的维度下标
let 标记表 = null
function 载标记() {
  if (标记表) return 标记表
  const T = 载入()
  标记表 = new Map()
  for (const [名, d] of Object.entries(T.维度)) {
    const k = T.维名.indexOf(名)
    if (k < 0) continue
    for (const w of (d.标记 || [])) {
      if (!标记表.has(w)) 标记表.set(w, [])
      标记表.get(w).push(k)
    }
  }
  return 标记表
}

export function 判面(文本) {
  const T = 载入()
  const M = 载标记()
  const 记号 = 分词(文本)
  if (!记号.length) return null
  const 和 = new Float64Array(T.k)
  let 计 = 0
  for (const w of 记号) {
    const i = T.词下标.get(w)
    if (i === undefined) {
      // 未登录词：字向量合成，补上 17% 命中率之外的 83%
      const 合 = 字合成(w)
      if (合) { for (let d = 0; d < T.k; d++) 和[d] += 合[d]; 计++ }
      continue
    }
    // 只跳过真正的虚词/泛词，不按词频排名一刀切
    if (泛词.has(w)) continue
    const 基 = i * T.k
    for (let d = 0; d < T.k; d++) 和[d] += T.数据[基 + d] * T.尺度 + T.中位[d]
    // 标记加权：该词若是某维度的标记词，直接给该维度加分
    const 标 = M.get(w)
    if (标) for (const d of 标) 和[d] += 0.6
    计++
  }
  if (!计) return null
  const 排 = []
  for (let d = 0; d < T.k; d++) 排.push({ 名: T.维名[d], 值: 和[d] / 计 })
  排.sort((a, b) => b.值 - a.值)
  return { 词数: 记号.length, 排行: 排, 顶级: 排.slice(0, 8) }
}

// ── 语境先验与动态修正 ──
let 先验表 = null
function 载先验() {
  if (先验表) return 先验表
  try {
    const p = new URL('./数据/语境先验.json', import.meta.url)
    先验表 = JSON.parse(readFileSync(p, 'utf8'))
  } catch { 先验表 = { 语境: [], 维度: [], 先验: [] } }
  return 先验表
}

// 整段落在哪个语境
export function 判语境(文本) {
  // 硬规则：没有明确情感词/情境时，不给情感目标——不硬套
  // 之前「他站起来」被判成喜/怒，就是段向量里中性词的共现方向被当成了情感
  if (!情境.length && 目标.length && 目标.every(x => x.值 < 0.4)) 目标.length = 0
  const 面 = 判面(文本)
  const P = 载先验()
  if (!面 || !P.先验.length) return null
  // 用 top-K 维度集合做匹配：比连续值的余弦稳，不会被大量小值摊平
  const 前 = 面.排行.filter(x => x.值 > 0).slice(0, 15)
  const 权重 = new Map(前.map((x, i) => [x.名, 1 / (i + 1)]))    // 排名越前权重越大
  const 分 = P.先验.map((行, i) => {
    let 得 = 0, 总 = 0
    for (let k = 0; k < 行.length; k++) {
      const 先值 = 行[k] / 10000
      总 += 先值
      得 += 先值 * (权重.get(P.维度[k]) || 0)
    }
    return { 语境: P.语境[i], 段数: P.各簇段数[i], 分: +(得 / (总 || 1)).toFixed(3) }
  })
  分.sort((x, y) => y.分 - x.分)
  return { 最匹配: 分[0], 全部: 分 }
}

// 用语境先验修正一句的排行
export function 修正(排行, 语境名, 权重 = 0.35) {
  const P = 载先验()
  const i = P.语境.indexOf(语境名)
  if (i < 0) return 排行
  const 先 = P.先验[i]
  // 先验按最大项归一到 0–1，再乘上“判面最大值 × 权重”，保证同量级
  const 先大 = Math.max(...先) / 10000 || 1
  const 量 = Math.max(...排行.map(x => Math.abs(x.值))) * 权重
  const 后 = 排行.map(x => {
    const k = P.维度.indexOf(x.名)
    const 拉 = k >= 0 ? (先[k] / 10000) / 先大 : 0
    return { ...x, 值: +(x.值 + 量 * 拉).toFixed(5) }
  })
  后.sort((a, b) => b.值 - a.值)
  return 后
}

// 逐句打分（带动态修正）
export function 逐句(文本, 目标 = []) {
  const 境 = 判语境(文本)
  const 语境 = 境 ? 境.最匹配.语境 : null
  const 行 = []
  for (const para of 文本.split('\n')) {
    const p = para.trim()
    if (!p) continue
    for (const s of p.split(/(?<=[。！？…])/)) {
      const t = s.replace(/[“”“”]/g, '').trim()
      if (t.length < 4) continue
      const 面 = 判面(t)
      if (!面) continue
      const 排行 = 语境 ? 修正(面.排行, 语境) : 面.排行
      const 前 = 排行.filter(x => x.值 > 0.0005).slice(0, 6)
      let 判定 = '中性'
      if (目标.length && 目标.some(t2 => 前.some(x => x.名 === t2 || x.名.startsWith(t2.split('·')[0] + '·')))) 判定 = '达成'
      else if (目标.length && 前.length && 目标.some(t2 => {
        const 族 = { 喜: ['哀','怒'], 怒: ['喜','温柔','感激'], 哀: ['喜'], 惧: ['喜'], 示弱: ['怒','攻击','轻蔑'], 攻击: ['示弱','温柔'] }
        return (族[t2] || []).some(f => 前[0].名 === f || 前[0].名.startsWith(f + '·'))
      })) 判定 = '反向'
      行.push({ 句: t, 判定, 顶级: 前.slice(0, 3).map(x => ({ 名: x.名, 值: +x.值.toFixed(4) })) })
    }
  }
  const 计 = { 达成: 0, 中性: 0, 反向: 0 }
  for (const r of 行) 计[r.判定]++
  return { 语境, 行, ...计, 总数: 行.length,
    通过: 计.反向 === 0 && 计.达成 >= 2 && 行.length > 0 && 计.中性 / 行.length >= 0.5 }
}

// 素材 → 情境 → 目标维度 → 调色板
import { 段向量 } from './推演.js'

export function 意图(文本) {
  const T = 载入()
  const 情境表 = T.手法.情境词表 || {}
  // 欠债/跪求/隐瞒等是"句子处境"，归手法管，不是情感目标
  const 情境 = []
  for (const [名, 词] of Object.entries(情境表)) {
    for (const w of 词) if (文本.includes(w)) { 情境.push(名); break }
  }
  const 手法处境 = [...情境]   // 交给手法层用
  // 情境 → 目标维度：只用文本里真正出现的词，不用整组锚词
  // 之前把整组锚词向量平均，导致「他打开一本书」命中任意情境后被带偏
  const T2 = 载入()
  const 和 = new Float64Array(T2.k)
  let 计 = 0
  // 处境词不再算进情感目标；情感目标只看文本里真正的情感词（段向量）
  // 之前「他打开一本书」命中情境后被整组锚词带偏，就是这里错了
  const 目标 = []
  let 和用 = 和, 计用 = 计
  // 没有命中预设情境：直接用梗概里所有词的向量，不返回空
  if (!计用) {
    const v = 段向量(文本)
    if (v) { 和用 = v; 计用 = 1 }
  }
  if (计用) {
    const 排 = []
    for (let d = 0; d < T2.k; d++) 排.push({ 名: T2.维名[d], 值: 和用[d] / 计用 })
    排.sort((a, b) => b.值 - a.值)
    const 顶 = 排[0].值
    // 目标情感只取"情感/情绪"类；手法、动作、环境不是情感目标
    // 之前「他站起来」被判成「救」，就是动作类维度混进了目标
    const 非情感 = /^手法·|^动作·|^社交·|^环境·|^感官·|^认知·|^叙事·|^心理·|^暗示·/
    const 动作裸 = new Set(['救','给予','索取','骗','赌','攻击','逃避','推卸','占便宜','控制','支配','服从','隐瞒','算计','炫耀','示弱','忍','笑','嗅','触','味','呼吸','利他'])
    for (const x of 排) {
      if (目标.length >= 4) break
      if (非情感.test(x.名) || 动作裸.has(x.名)) continue
      if (x.值 >= 顶 * 0.4 && x.值 > 0.15) 目标.push({ 名: x.名, 值: +x.值.toFixed(3) })
    }
  }
  // 硬规则：没有明确情感词/情境时，不给情感目标——不硬套
  // 之前「他站起来」被判成喜/怒，就是段向量里中性词的共现方向被当成了情感
  if (!情境.length && 目标.length && 目标.every(x => x.值 < 0.4)) 目标.length = 0
  const 面 = 判面(文本)
  const 调色板 = {}
  for (const t of 目标) 调色板[t.名] = (T.维度[t.名]?.标记 || []).slice(0, 10)
  const 词数 = 面 ? 面.词数 : 0
  // 置信：命中预设情境 = 高；否则看词表覆盖，太少了就是猜的
  const 置信 = 情境.length ? 'high' : (词数 >= 5 ? 'mid' : 'low')
  const 说明 = 置信 === 'low'
    ? `只匹配到 ${词数} 个词（词表 10 万），结果仅供参考`
    : null
  return { 情境, 手法处境, 目标, 调色板, 词数, 置信, 说明 }
}

// 句子/整段打分
export function 打分(文本, 目标 = []) {
  // 硬规则：没有明确情感词/情境时，不给情感目标——不硬套
  // 之前「他站起来」被判成喜/怒，就是段向量里中性词的共现方向被当成了情感
  if (!情境.length && 目标.length && 目标.every(x => x.值 < 0.4)) 目标.length = 0
  const 面 = 判面(文本)
  if (!面) return null
  const 前 = 面.排行.filter(x => x.值 > 0.0005).slice(0, 6)
  let 判定 = '中性'
  if (目标.length) {
    if (目标.some(t => 前.some(x => x.名 === t))) 判定 = '达成'
  }
  return { 判定, 顶级: 前.slice(0, 3).map(x => ({ 名: x.名, 值: +x.值.toFixed(3) })), 词数: 面.词数 }
}

// 语文硬指标
const 套话 = ['仿佛', '宛如', '似乎', '一丝', '一抹', '缓缓', '心中', '眸光', '嘴角', '岁月', '命运']
export function 指标(文本) {
  const 字 = 文本.length
  if (!字) return null
  const 千字 = 1000 / 字
  const 句 = 文本.split('\n').filter(x => x.trim())
    .flatMap(p => p.split(/(?<=[。！？])/))
    .map(s => s.replace(/[“”\s]/g, '')).filter(s => s.length > 3)
  const 长 = 句.map(s => s.length).sort((a, b) => a - b)
  const 位 = p => 长[Math.min(长.length - 1, Math.floor(长.length * p))] || 0
  const 计 = w => 文本.split(w).length - 1
  const 套 = 套话.reduce((a, w) => a + 计(w), 0)
  const 均 = a => a.reduce((x, y) => x + y, 0) / (a.length || 1)
  const 标 = a => Math.sqrt(均(a.map(x => (x - 均(a)) ** 2)))
  const 段长 = 文本.split('\n').filter(x => x.trim()).map(p => p.trim().length).sort((a, b) => a - b)
  const 位段 = p => 段长[Math.min(段长.length - 1, Math.floor(段长.length * p))] || 0
  return {
    字数: 字, 句数: 句.length,
    P10: 位(0.1), P50: 位(0.5), P90: 位(0.9),
    短句比: +(长.filter(x => x <= 8).length / Math.max(1, 长.length)).toFixed(3),
    长句比: +(长.filter(x => x >= 40).length / Math.max(1, 长.length)).toFixed(3),
    逗号每千字: +(计('，') * 千字).toFixed(1),
    套话每千字: +(套 * 千字).toFixed(2),
    句长变异: +(标(长) / (均(长) || 1)).toFixed(3),
    段长P50: 位段(0.5),
    段长变异: +(标(段长) / (均(段长) || 1)).toFixed(3),
  }
}

export function 就绪() {
  try { 载入(); return true } catch { return false }
}

export function 概况() {
  const T = 载入()
  return {
    词数: T.词表.length, 维度数: T.k,
    语境数: T.语境.k, 题材数: T.题材.k,
    手法: Object.keys(T.手法.结构倾向 || {}),
    高频短语数: Object.keys(T.乙.高频短语 || {}).length,
    整句数: Object.keys(T.乙.整句 || {}).length,
  }
}
