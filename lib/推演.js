// 推演：从最低维一路推到手法，把链条摊开给 AI 看
// 不是给结论，是给“怎么从一维算出结论”
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const 目录 = join(dirname(fileURLToPath(import.meta.url)), '数据')
const 读 = n => JSON.parse(readFileSync(join(目录, n), 'utf8'))

let D = null
function 载() {
  if (D) return D
  const 维定 = 读('维度.json')
  const 词表 = 读('词表.json')
  const 下标 = new Map(词表.map((w, i) => [w, i]))
  const 元 = 读('词情感向量.json')
  const 维 = 元.维度
  const k = 维.length
  // 词情感向量.bin
  const buf = readFileSync(join(目录, '词情感向量.bin'))
  const 尺度 = buf.readFloatLE(4)
  const 中位 = new Float64Array(k)
  for (let d = 0; d < k; d++) 中位[d] = buf.readFloatLE(8 + d * 4)
  const 数据起 = 8 + k * 4
  const n = (buf.length - 数据起) / k
  const 轴定 = 读('三维轴.json')
  // 平面甲
  const pb = readFileSync(join(目录, '平面甲.bin'))
  const pn = pb.readUInt32LE(0)
  const 甲 = new Array(pn)
  let off = 4
  for (let i = 0; i < pn; i++) {
    const c = pb.readUInt32LE(off); off += 4
    const a = []
    for (let j = 0; j < c; j++) {
      a.push([pb.readUInt32LE(off), pb.readInt32LE(off + 4) / 100]); off += 8
    }
    甲[i] = a
  }
  D = { 维定, 词表, 下标, 维, k, buf, 尺度, 中位, 数据起, n, 轴定, 甲, 语境: 读('语境.json'), 语境名: 读('语境名.json').名, 语境轴: 读('语境轴.json').轴, 语境子: 读('语境子空间.json'), 题材: 读('题材.json'), 乙: 读('乙_用法库.json') }
  return D
}

// 取一个词的 125 维
export function 词向量(词) {
  const d = 载()
  const i = d.下标.get(词)
  if (i == null) return null
  const v = new Float64Array(d.k)
  const base = d.数据起 + i * d.k
  for (let x = 0; x < d.k; x++) v[x] = d.buf.readInt8(base + x) * d.尺度 + d.中位[x]
  return v
}

// 一段话 → 125 维（按词表能匹配的词平均）
export function 段向量(文本) {
  const d = 载()
  const acc = new Float64Array(d.k); let cnt = 0
  let i = 0
  while (i < 文本.length) {
    let hit = false
    for (let L = Math.min(4, 文本.length - i); L >= 2; L--) {
      const w = 文本.slice(i, i + L)
      const idx = d.下标.get(w)
      if (idx != null) {
        const base = d.数据起 + idx * d.k
        for (let x = 0; x < d.k; x++) acc[x] += d.buf.readInt8(base + x) * d.尺度 + d.中位[x]
        cnt++; i += L; hit = true; break
      }
    }
    if (!hit) i++
  }
  if (!cnt) return null
  for (let x = 0; x < d.k; x++) acc[x] /= cnt
  return acc
}

const 余弦 = (a, b) => {
  let s = 0, na = 0, nb = 0
  for (let i = 0; i < a.length; i++) { s += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i] }
  return s / (Math.sqrt(na) * Math.sqrt(nb) + 1e-9)
}
const 距离 = (a, b) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0))

export function 推演(输入) {
  const d = 载()
  let v = 词向量(输入)
  let 名 = 输入
  let 词性 = '词'
  if (!v) { v = 段向量(输入); 名 = '这段素材'; 词性 = '段' }
  if (!v) return null

  const L = []
  L.push(`输入：${输入.length > 40 ? 输入.slice(0, 40) + '…' : 输入}（${词性}）`)

  // ── 一维：125 个权重，带符号 ──
  const 序 = [...v.keys()].sort((a, b) => v[b] - v[a])
  const 正 = 序.slice(0, 5).map(i => `${d.维[i]} ${v[i].toFixed(3)}`)
  const 负 = 序.slice(-5).reverse().map(i => `${d.维[i]} ${v[i].toFixed(3)}`)
  L.push(`\n一维  词的权重（正=趋向，负=抑制，负不是弱，是反）`)
  L.push(`  正 ${正.join('  ')}`)
  L.push(`  负 ${负.join('  ')}`)

  // ── 二维：和谁共现 ──
  if (词性 === '词') {
    const i = d.下标.get(输入)
    const 邻 = (d.甲[i] || []).slice(0, 8)
      .map(([y, s]) => `${d.词表[y]}(${s.toFixed(2)})`)
    L.push(`\n二维  它和谁一起出现`)
    L.push(`  ${邻.join('  ') || '（无共现记录）'}`)
  }

  // ── 三维：投影到三个轴 ──
  const 轴 = d.轴定.轴, 均 = d.轴定.均值
  const c = v.map((x, i) => x - 均[i])
  const 坐标 = 轴.map(a => a.reduce((s, x, i) => s + x * c[i], 0))
  L.push(`\n三维  在空间里的位置（前 3 轴解释 ${(d.轴定.解释率.reduce((a, b) => a + b, 0) * 100).toFixed(1)}%）`)
  L.push(`  (${坐标.map(x => x.toFixed(3)).join(', ')})`)

  // ── 四维：属于哪个场景 ──
  // 三维最近中心（短文本不可靠，只作参考）
  const 语 = d.语境.中心.map((cen, i) => ({ i, d: 距离(坐标, cen) })).sort((a, b) => a.d - b.d)
  const 题 = d.题材.中心.map((cen, i) => ({ i, d: 距离(坐标, cen) })).sort((a, b) => a.d - b.d)
  L.push(`\n四维  最近的中心（短文本仅供参考，节奏请自己判断）`)
  const 语名 = d.语境名
  L.push(`  语境 ${语名[语[0].i]}（距 ${语[0].d.toFixed(3)}）  次近 ${语名[语[1].i]}（${语[1].d.toFixed(3)}）`)
  L.push(`  题材 ${题[0].i}（距 ${题[0].d.toFixed(3)}）  次近 ${题[1].i}（${题[1].d.toFixed(3)}）`)

  // ── 3.5 维：偏移成什么手法 ──
  const 偏 = d.乙.手法情感.偏离平铺
  const 平 = d.乙.手法情感.均值 || {}
  // 偏移 = 当前向量 − 平铺基线；再和每种手法的偏离向量算余弦
  const 差 = v.map((x, i) => x - (平[d.维[i]] ?? 0))
  const 法 = Object.entries(偏).map(([名, o]) => {
    const t = new Float64Array(d.k)
    for (const [维名, x] of Object.entries(o)) {
      const idx = d.维.indexOf(维名)
      if (idx >= 0) t[idx] = x
    }
    return { 名, s: 余弦(差, t) }
  }).sort((a, b) => b.s - a.s)
  L.push(`\n3.5维 这个位置偏移成什么手法（和手法偏离向量的内积）`)
  L.push('  ' + 法.slice(0, 4).map(x => `${x.名} ${x.s.toFixed(3)}`).join('  '))

  return L.join('\n')
}


// 反推：正文落在哪 → 和素材该落的地方比
// 这是“用同一套推导验证”，不是查指标
export function 对齐(素材, 正文) {
  const a = 推演(素材), b = 推演(正文)
  if (!a || !b) return null
  const 取 = t => {
    const o = {}
    let 拿到手法 = false
    for (const line of t.split('\n')) {
      if (line.startsWith('  语境 ')) o.语境 = line.trim()
      else if (line.startsWith('  题材 ')) o.题材 = line.trim()
      else if (!拿到手法 && /^  (平铺|反讽|克制|留白|夸张) -?\d/.test(line)) {
        // 这一行是「手法 分数  手法 分数 …」，取分数最高的那个
        const 项 = [...line.trim().matchAll(/(平铺|反讽|克制|留白|夸张)\s+(-?\d+\.\d+)/g)]
          .map(m => ({ 名: m[1], 分: Number(m[2]) }))
        if (项.length) { 项.sort((x, y) => y.分 - x.分); o.手法 = 项[0].名 }
        拿到手法 = true
      }
      else if (line.startsWith('  正 ')) o.正 = line.trim()
    }
    return o
  }
  const A = 取(a), B = 取(b)
  const 语A = (A.语境 || '').match(/语境 (\S+?)（/)?.[1]
  const 语B = (B.语境 || '').match(/语境 (\S+?)（/)?.[1]
  const 法A = A.手法
  const 法B = B.手法
  const L = []
  L.push(`素材该落：手法 ${法A}`)
  L.push(`正文实际：手法 ${法B}`)
  if (法A && 法B) L.push(法A === 法B ? '✓ 手法对上了' : `✗ 手法偏了：该 ${法A}，写成 ${法B}`)
  return L.join('\n')
}


// 只要定位结果，不要整条链
export function 定位(输入) {
  const t = 推演(输入)
  if (!t) return null
  const 取 = (re) => t.match(re)?.[1]
  const 法 = t.split('\n').find(l => /^  (平铺|反讽|克制|留白|夸张)/.test(l))
  return {
    语境: 取(/语境 (\S+?)（/),
    题材: 取(/题材 (\d+)（/),
    手法: 法 ? 法.trim().split(/\s+/)[0] : null,
  }
}
