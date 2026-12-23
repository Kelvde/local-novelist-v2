// 题材：定义出来的（锚词），不是聚类出来的
// 写之前先判题材，再取这个题材的签名——签名就是这类小说里常出现的东西
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const 目录 = join(dirname(fileURLToPath(import.meta.url)), '数据')
const 读 = n => JSON.parse(readFileSync(join(目录, n), 'utf8'))

let D = null
function 载() {
  if (!D) D = 读('题材锚.json')
  return D
}

// 判题材：看文本里命中哪些锚词
export function 判题材(文本) {
  const d = 载()
  const 命 = []
  for (const [名, v] of Object.entries(d)) {
    const 中 = v.锚词.filter(w => 文本.includes(w))
    if (中.length) 命.push({ 名, 命中: 中, 分: 中.length / v.锚词.length })
  }
  命.sort((a, b) => b.分 - a.分 || b.命中.length - a.命中.length)
  return 命
}

// 取签名：这个题材里常出现的东西
export function 取签名(题材名) {
  const d = 载()
  return d[题材名]?.签名 || []
}

// 写之前的题材资料：判题材 + 给签名 + 给该注意的
export function 题材资料(文本) {
  const 命 = 判题材(文本)
  if (!命.length) {
    return { 判出: [], 说明: '没命中任何题材锚词。要么题材偏门，要么素材太短——这时候自己定，不要硬套。' }
  }
  const 主 = 命[0]
  return {
    判出: 命.slice(0, 3).map(x => ({ 题材: x.名, 命中: x.命中, 占比: +x.分.toFixed(2) })),
    主: 主.名,
    签名: 取签名(主.名),
    来源: 载()[主.名]?.来源 || '语料',
    建议搜索: !!载()[主.名]?.建议搜索,
    次: 命[1] ? { 题材: 命[1].名, 签名: 取签名(命[1].名) } : null,
  }
}

// 全部题材
export function 题材表() {
  return Object.keys(载())
}

// 加题材：用户提供名字和锚词，签名从语料算
// 特殊题材（特摄、克苏鲁、废土……）语料里少，锚词要用户给
import { writeFileSync } from 'node:fs'

export function 加题材(名, 锚词们) {
  const 词表 = new Set(读('词表.json'))
  const 有 = 锚词们.filter(w => 词表.has(w))
  const 缺 = 锚词们.filter(w => !词表.has(w))
  if (有.length < 3) return { 成: false, 原因: `只有 ${有.length} 个锚词在词表里，至少要 3 个`, 缺 }

  // 从平面甲算签名
  const b = readFileSync(join(目录, '平面甲.bin'))
  const n = b.readUInt32LE(0)
  const 词 = 读('词表.json')
  const 下标 = new Map(词.map((w, i) => [w, i]))
  let off = 4
  const 表 = new Map()
  for (let i = 0; i < n; i++) {
    const k = b.readUInt32LE(off); off += 4
    const a = []
    for (let j = 0; j < k; j++) { a.push([b.readUInt32LE(off), b.readInt32LE(off + 4) / 100]); off += 8 }
    表.set(i, a)
  }
  const 计 = new Map(), 强 = new Map()
  for (const w of 有) {
    const i = 下标.get(w); if (i == null) continue
    for (const [y, p] of (表.get(i) || []).slice(0, 30)) {
      计.set(y, (计.get(y) || 0) + 1)
      强.set(y, (强.get(y) || 0) + p)
    }
  }
  const 签 = [...计.entries()].filter(([y, c]) => c >= 2 && (强.get(y) || 0) > 0 && !有.includes(词[y]))
    .sort((a, b) => b[1] - a[1]).slice(0, 15).map(([y]) => 词[y])

  // 写回
  const 全 = 读('题材锚.json')
  全[名] = { 锚词: 有, 签名: 签, 来源: '用户', 建议搜索: true }
  writeFileSync(join(目录, '题材锚.json'), JSON.stringify(全, null, 1))
  return { 成: true, 名, 锚词: 有, 缺, 签名: 签, 总数: Object.keys(全).length }
}
