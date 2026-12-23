// 人物 = 几团雾 = 一组维度权重
// 想什么、干什么、怎么做、往哪走，都从这块雾区算
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const 目录 = join(dirname(fileURLToPath(import.meta.url)), '数据')
const 读 = n => JSON.parse(readFileSync(join(目录, n), 'utf8'))

let D = null
function 载() {
  if (D) return D
  const 雾 = 读('雾.json')
  const N = 雾.点数, m = 雾.维
  const b = readFileSync(join(目录, '雾点.bin'))
  const 点 = new Float32Array(N * m)
  const f16 = h => {
    const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff
    if (e === 0) return s * f * 2 ** -24
    if (e === 31) return s * (f ? NaN : Infinity)
    return s * (1 + f / 1024) * 2 ** (e - 15)
  }
  for (let i = 0; i < N * m; i++) 点[i] = f16(b.readUInt16LE(i * 2))
  // 伪逆：125 → 39 的转置映射（把 39 维点还原成 125 维语义）
  D = { N, m, 点, 主: 雾.主方向, 维: 读('词情感向量.json').维度 }
  return D
}

// 把 39 维雾点还原成 125 维语义
function 还原(点) {
  const d = 载()
  const out = new Float64Array(125)
  for (let j = 0; j < 125; j++) {
    let s = 0
    for (let i = 0; i < d.m; i++) s += d.主[i][j] * 点[i]
    out[j] = s
  }
  return out
}

// 人设 → 目标区 + 方向 + 手法
export function 建人设(权重) {
  const d = 载()
  const p = new Float64Array(125)
  let 范 = 0
  for (const [k, v] of Object.entries(权重)) {
    const i = d.维.indexOf(k)
    if (i >= 0) { p[i] = v; 范 += v * v }
  }
  if (!范) return null
  范 = Math.sqrt(范)
  for (let i = 0; i < 125; i++) p[i] /= 范
  // 把 125 维权重压到 39 维：q_i = Σ_j 主[i][j] · p_j
  const N = d.N, m = d.m
  const q = new Float32Array(m)
  for (let i = 0; i < m; i++) {
    let s = 0
    const a = d.主[i]
    for (let j = 0; j < 125; j++) s += a[j] * p[j]
    q[i] = s
  }
  // 雾里每个点在这个方向上的投影
  const 分 = new Float32Array(N)
  for (let n = 0; n < N; n++) {
    let s = 0
    for (let i = 0; i < m; i++) s += d.点[n * m + i] * q[i]
    分[n] = s
  }
  // 取前 2000 点
  const 序 = Array.from({ length: N }, (_, i) => i).sort((a, b) => 分[b] - 分[a]).slice(0, 2000)
  const 中 = new Float32Array(m)
  for (const i of 序) for (let j = 0; j < m; j++) 中[j] += d.点[i * m + j]
  for (let j = 0; j < m; j++) 中[j] /= 序.length
  const 语 = 还原(中)
  // 该区最强的维度
  const 排 = [...语.keys()].sort((a, b) => 语[b] - 语[a])
  // 动作：用人设本身的维度（不是雾区的强维度），取语料里真实出现的动词
  let 动作 = []
  try {
    const 动作表 = 读('动作.json')
    const 见 = new Set()
    const 按权 = Object.entries(权重).sort((a, b) => b[1] - a[1])
    for (const [k] of 按权) {
      for (const w of (动作表[k] || [])) if (!见.has(w)) { 见.add(w); 动作.push(w) }
      if (动作.length >= 12) break
    }
  } catch {}

  return {
    峰值: +分[序[0]].toFixed(3),
    动作,
    目标区: 中,
    语义: 语,
    最强维度: 排.slice(0, 6).map(i => [d.维[i], +语[i].toFixed(3)]),
    目标手法: (() => {
      const 乙 = 读('乙_用法库.json')
      const 偏 = 乙.手法情感.偏离平铺
      let 最 = null
      for (const [名, o] of Object.entries(偏)) {
        let s = 0, n = 0
        for (const [k, v] of Object.entries(o)) {
          const i = d.维.indexOf(k)
          if (i >= 0) { s += v * 语[i]; n += v * v }
        }
        const 余 = s / (Math.sqrt(n) + 1e-9)
        if (!最 || 余 > 最.余) 最 = { 名, 余 }
      }
      return 最?.名
    })(),
  }
}


// 表达力：社交维度 + 言语手法的总量
// 通道窄的人只能走神态/动作/白描/留白，走不了反讽/排比/设问
export const 言语维 = ['社交·威胁','社交·承诺','社交·求助','社交·冲突','社交·安抚','社交·试探','社交·拒绝',
  '手法·设问','手法·反问','手法·排比','手法·反讽','手法·夸张','手法·双关','手法·借代','炫耀','算计','骗']
export const 内敛维 = ['心理·神态暗示','暗示·沉默','暗示·欲言又止','暗示·话中有话','心理·独白',
  '手法·白描','手法·克制','手法·留白','手法·顶真','隐忍','忍','麻木','孤独','认知·犹豫']

export function 表达力(语) {
  const d = 载()
  const 取 = (列) => {
    let s = 0, n = 0
    for (const k of 列) { const i = d.维.indexOf(k); if (i >= 0) { s += Math.max(0, 语[i]); n++ } }
    return n ? s / n : 0
  }
  const 言 = 取(言语维), 内 = 取(内敛维)
  const 比 = 言 / (言 + 内 + 1e-9)
  return {
    言语: +言.toFixed(3), 内敛: +内.toFixed(3), 比: +比.toFixed(3),
    档: 比 > 0.55 ? '强' : 比 > 0.40 ? '中' : '弱',
    可用手法: 比 > 0.55
      ? ['反讽','排比','夸张','设问','反问','双关','正面']
      : 比 > 0.40
      ? ['平铺','设问','悬念','对比']
      : ['白描','克制','留白','顶真','神态'],
  }
}
