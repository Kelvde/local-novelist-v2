// 手法：人定义的 39 个方向，从词向量投影，文本即时算
// 不占段向量的轴——手法是「同一位置被读成什么」，是风，不是位置
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const 目录 = join(dirname(fileURLToPath(import.meta.url)), '数据')
const 读 = n => JSON.parse(readFileSync(join(目录, n), 'utf8'))

let D = null
function 载() {
  if (D) return D
  const 元 = 读('词手法向量.json')
  const 词表 = 读('词表.json')
  const n = 元.手法.length
  const buf = readFileSync(join(目录, '词手法向量.bin'))
  const 尺度 = buf.readFloatLE(4)
  const 中位 = new Float64Array(n)
  for (let i = 0; i < n; i++) 中位[i] = buf.readFloatLE(8 + i * 4)
  D = { 名: 元.手法, 词表, 下标: new Map(词表.map((w, i) => [w, i])), buf, 尺度, 中位, 起: 8 + n * 4, n }
  return D
}

// 一段文字 → 39 个手法方向的强度（各自减去中位，跨零 = 该手法在场）
export function 手法强度(文本) {
  const d = 载()
  const acc = new Float64Array(d.n); let 计 = 0
  let i = 0
  while (i < 文本.length) {
    let hit = false
    for (let L = Math.min(4, 文本.length - i); L >= 2; L--) {
      const w = 文本.slice(i, i + L)
      const idx = d.下标.get(w)
      if (idx != null) {
        const base = d.起 + idx * d.n
        for (let x = 0; x < d.n; x++) acc[x] += d.buf.readInt8(base + x) * d.尺度 + d.中位[x]
        计++; i += L; hit = true; break
      }
    }
    if (!hit) i++
  }
  if (!计) return null
  const out = {}
  for (let x = 0; x < d.n; x++) out[d.名[x]] = +(acc[x] / 计).toFixed(3)
  return out
}

// 主导手法：强度最高的三个，以及它是否显著（>0.15）
export function 主导手法(文本, 几个 = 3) {
  const s = 手法强度(文本)
  if (!s) return null
  const 排 = Object.entries(s).sort((a, b) => b[1] - a[1]).slice(0, 几个)
  return { 主导: 排.map(([k, v]) => ({ 手法: k.replace('手法·', ''), 强度: v })), 全部: s }
}
