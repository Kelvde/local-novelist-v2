// 人数：从素材的情感坐标推，不靠人给
// 准确率 44.3%（三档，基线 30.1%）、59.2%（二分类，基线 50.3%）—— 弱，但比瞎猜强
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const 目录 = join(dirname(fileURLToPath(import.meta.url)), '数据')
const 读 = n => JSON.parse(readFileSync(join(目录, n), 'utf8'))

let D = null
function 载() {
  if (D) return D
  const 雾 = 读('雾.json'), 规 = 读('场景规模.json')
  D = { 主: 雾.主方向, 均值: 雾.均值, 标准差: 雾.标准差, 质心: 规.质心, 阈值: 规.阈值 }
  return D
}

export function 预测人数(v229) {
  if (!v229 || !v229.length) return null
  const d = 载()
  const m = d.主.length
  const q = new Float64Array(m)
  for (let i = 0; i < m; i++) {
    let s = 0
    const a = d.主[i]
    for (let j = 0; j < v229.length; j++) s += a[j] * v229[j]
    q[i] = s          // 与质心同一尺度：都用标准化前的原始投影
  }
  const 距 = {}
  for (const [档, c] of Object.entries(d.质心)) {
    let s = 0
    for (let i = 0; i < m; i++) { const t = q[i] - c[i]; s += t * t }
    距[档] = Math.sqrt(s)
  }
  const 排 = Object.entries(距).sort((a, b) => a[1] - b[1])
  const 档 = 排[0][0]
  const 区间 = d.阈值[档] || [2, 3]
  // 三档内取中位人数（少 2 / 中 6 / 多 12）
  const 人数 = 档 === '少' ? 2 : 档 === '中' ? 6 : 12
  return {
    档, 人数,
    置信: 排.length > 1 ? +(1 - 排[0][1] / 排[1][1]).toFixed(2) : 0,
    距离: Object.fromEntries(Object.entries(距).map(([k, v]) => [k, +v.toFixed(2)])),
  }
}

// 生成占位在场者（不需要真名）
export function 占位在场(人数) {
  return Array.from({ length: Math.max(1, 人数) }, (_, i) => `人${i + 1}`)
}

// 规则推人数：从原文的显式说法 + 人物动作推
// 比过时的质心模型可靠（质心是旧 125 维口径，坐标系已换）
export function 规则人数(文本) {
  const 命中 = []
  const 加 = (re, n, why) => { if (re.test(文本)) 命中.push([n, why]) }
  加(/一个人|独自|单独|孤零零|没人|空无一人|只有[他她我]|只身/, 1, '独处')
  加(/两个人|两人|他们俩|她们俩|我俩|咱俩|两个人/, 2, '两人')
  加(/三个人|三人|几个人围|一圈人/, 3, '三人')
  加(/四个人|四人/, 4, '四人')
  加(/一群人|人群|街上全是人|挤满|围了一圈|一屋子/, 12, '一群')
  // 代词对：他+她 同时出现，至少两人
  const 有他 = /他/.test(文本), 有她 = /她/.test(文本)
  if (有他 && 有她) 命中.push([2, '他她同现'])
  // 说话标记：「说」「问」「答」前面的主语个数
  const 说话 = (文本.match(/[^，。！？]{0,4}(说|问|答|喊|叫|道)[：:，,"“]/g) || []).length
  if (说话 >= 2) 命中.push([Math.min(4, 说话), `说话 ${说话} 次`])
  if (!命中.length) return { 人数: 2, 依据: '没线索，按最常见的两人算', 置信: 'low' }
  // 取最大的（人多会包含人少的情况）
  命中.sort((a, b) => b[0] - a[0])
  return { 人数: 命中[0][0], 依据: 命中.map(x => x[1]).join(' / '), 置信: 命中.length > 1 ? 'mid' : 'low' }
}
