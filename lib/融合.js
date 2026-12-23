// 融合层：性格 → 手法权重 / 场景 → 手法子类 / 人物 → 团
import { readFileSync } from 'node:fs'

let 甲 = null, 乙 = null
function 载() {
  if (甲) return { 甲, 乙 }
  const p = n => new URL('./数据/' + n, import.meta.url)
  甲 = JSON.parse(readFileSync(p('甲_权重表.json'), 'utf8'))
  try { 乙 = JSON.parse(readFileSync(p('乙_用法库.json'), 'utf8')) } catch { 乙 = {} }
  return { 甲, 乙 }
}

// 性格 → 该用什么描写手法
export function 性格手法(性格名) {
  const { 甲 } = 载()
  const 映 = 甲['性格→手法'] || {}
  const 直 = 映[性格名]
  if (直) return { 性格: 性格名, 手法: 直, 强度: 甲.性格?.[性格名]?.强度 }
  // 模糊匹配
  const 键 = Object.keys(映).find(k => k.includes(性格名) || 性格名.includes(k))
  if (键) return { 性格: 键, 手法: 映[键], 强度: 甲.性格?.[键]?.强度, 匹配: '模糊' }
  // 该性格的偏移里没有手法维度：人类写它时不靠手法
  const 有 = 甲['性格']?.[性格名]
  if (有) return { 性格: 性格名, 手法: { 平铺: 1 }, 强度: 有.强度, 说明: '不靠手法，直接写' }
  return null
}

// 手法 → 它最常写哪些性格
export function 手法性格(手法名) {
  const { 甲 } = 载()
  const 映 = 甲['性格→手法'] || {}
  const 出 = []
  for (const [性, 手] of Object.entries(映)) {
    // 排除“手法·X”本身被当成性格（它是手法维度，不是性格）
    if (性.startsWith('手法·')) continue
    if (手[手法名] !== undefined) 出.push({ 性格: 性, 权重: 手[手法名], 强度: 甲.性格?.[性]?.强度 })
  }
  出.sort((a, b) => b.权重 - a.权重)
  return 出.slice(0, 8)
}

// 语境 → 反讽子类
export function 语境手法(语境号) {
  const { 乙 } = 载()
  const 子 = 乙.手法子类 || {}
  const 名 = Object.entries(子.族 || {}).find(([, 语]) => 语.includes('语境' + 语境号))
  if (名) return { 语境: '语境' + 语境号, 子类: 名[0], 比例: 子.比例?.[名[0]] }
  const 子名 = { 0: '悬念型', 1: '悬念型', 2: '象征型', 3: '悬念型', 4: '悬念型', 5: '铺垫型' }[语境号]
  return 子名 ? { 语境: '语境' + 语境号, 子类: 子名, 比例: 子.比例?.[子名] } : null
}

// 情感 → 人类常用手法占比
export function 情感手法(情感名) {
  const { 乙 } = 载()
  const 表 = 乙.情感手法?.各维度手法占比 || {}
  return 表[情感名] || null
}

export function 概况() {
  const { 甲, 乙 } = 载()
  return {
    性格数: Object.keys(甲['性格'] || {}).length,
    手法映射: Object.keys(甲['性格→手法'] || {}).length,
    区段甲: Object.keys(甲), 区段乙: Object.keys(乙),
  }
}
