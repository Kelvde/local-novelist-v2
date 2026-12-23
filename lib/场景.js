// 场景层：切场 + 人数倾向
// 切场：雾里相邻段落距离突变
// 人数：场景平均向量离哪个质心最近（三档准确 43%，基线 32%）
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const 目录 = join(dirname(fileURLToPath(import.meta.url)), '数据')
const 读 = n => JSON.parse(readFileSync(join(目录, n), 'utf8'))

export function 切场(向量们, 倍 = 2) {
  if (!向量们 || 向量们.length < 4) return [[0, 向量们?.length || 0]]
  const 距 = []
  for (let i = 1; i < 向量们.length; i++) {
    let s = 0
    for (let j = 0; j < 向量们[i].length; j++) { const t = 向量们[i][j] - 向量们[i - 1][j]; s += t * t }
    距.push(Math.sqrt(s))
  }
  const 均 = 距.reduce((a, b) => a + b, 0) / 距.length
  const 标 = Math.sqrt(距.reduce((a, b) => a + (b - 均) ** 2, 0) / 距.length)
  const 阈 = 均 + 倍 * 标
  const 边 = [0]
  距.forEach((x, i) => { if (x > 阈) 边.push(i + 1) })
  边.push(向量们.length)
  return 边.slice(0, -1).map((s, i) => [s, 边[i + 1]])
}

let 投影 = null
function 取投影() {
  if (!投影) 投影 = 读('雾.json').主方向
  return 投影
}

export function 人数倾向(输入向量) {
  const d = 读('场景规模.json')
  const 名 = ['少', '中', '多']
  const 均 = d.均
  // 125 维 → 39 维
  const A = 取投影()
  const 场景向量 = A.map(a => a.reduce((s, x, j) => s + x * 输入向量[j], 0))
  // 中心化后比余弦（量级不可比）
  const q = 场景向量.map((x, j) => x - 均[j])
  const qn = Math.sqrt(q.reduce((a, b) => a + b * b, 0)) + 1e-9
  let 最 = null
  for (const n of 名) {
    const c = d.质心[n]
    const cn = Math.sqrt(c.reduce((a, b) => a + b * b, 0)) + 1e-9
    let s = 0
    for (let j = 0; j < c.length; j++) s += q[j] * c[j]
    const 余 = s / (qn * cn)
    if (!最 || 余 > 最.余) 最 = { 名: n, 余 }
  }
  return { 档: 最.名, 人数区间: d.阈值[最.名], 每场段数: d.每场段数, 余弦: +最.余.toFixed(3) }
}


// 人数序列：每场判一次，场内固定
// 人不会凭空进出——场景边界才是人物进出的唯一合法位置
export function 人数序列(场景向量们, 倍 = 2) {
  const 场 = 切场(场景向量们, 倍)
  return 场.map(([s, e]) => {
    const 均 = new Float64Array(场景向量们[0].length)
    for (let i = s; i < e; i++) for (let j = 0; j < 均.length; j++) 均[j] += 场景向量们[i][j]
    for (let j = 0; j < 均.length; j++) 均[j] /= (e - s)
    const r = 人数倾向(均)
    return { 起: s, 止: e, 段数: e - s, ...r }
  })
}

// 场间检查：人数跳变必须有理由
export function 跳变检查(序列) {
  const 出 = []
  for (let i = 1; i < 序列.length; i++) {
    const a = 序列[i - 1].档, b = 序列[i].档
    if (a !== b) {
      const 级 = { 少: 0, 中: 1, 多: 2 }
      const 跳 = Math.abs(级[a] - 级[b])
      出.push({ 场: i, 从: a, 到: b, 跨级: 跳, 提示: 跳 >= 2 ? '跳了两级，需要交代人物怎么来的' : '' })
    }
  }
  return 出
}
