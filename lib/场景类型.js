// 场景类型：由信息结构定义，不是情感聚类
// 独处 / 日常 / 亲密 / 机锋 / 对峙 / 权力 / 推进
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const 目录 = join(dirname(fileURLToPath(import.meta.url)), '数据')
const 读 = n => JSON.parse(readFileSync(join(目录, n), 'utf8'))

// 判一个人在场时的信息位置
function 位置(事实们, 人, 在场者) {
  const 持有 = 事实们.filter(f => f.持有.has(人))
  const 别人有 = 事实们.filter(f => !f.持有.has(人) && 在场者.some(o => o !== 人 && f.持有.has(o)))
  const 别人没有 = 事实们.filter(f => f.持有.has(人) && 在场者.some(o => o !== 人 && !f.持有.has(o)))
  return { 持有: 持有.length, 缺: 别人有.length, 独有: 别人没有.length }
}

// 主判定
export function 判场景类型(事实们, 在场者, 情感 = {}) {
  const n = 在场者.length
  const 位 = Object.fromEntries(在场者.map(p => [p, 位置(事实们, p, 在场者)]))

  // 无信息差
  const 总差 = 在场者.reduce((s, p) => s + 位[p].缺 + 位[p].独有, 0)

  if (n <= 1) return { 型: '独处', 依据: `在场 ${n} 人，没有信息交换`, 节奏: '亲密' }
  if (总差 === 0) {
    const 亲 = (情感['亲密'] || 0) + (情感['温柔'] || 0) + (情感['心动'] || 0)
    return 亲 > 0.2
      ? { 型: '亲密', 依据: '信息完全对等，无保留', 节奏: '亲密' }
      : { 型: '日常', 依据: '信息完全对等，无张力', 节奏: '日常' }
  }

  // 有信息差
  const 独有者 = 在场者.filter(p => 位[p].独有 > 0)
  const 缺者 = 在场者.filter(p => 位[p].缺 > 0)
  const 都独有 = 独有者.length === n && 缺者.length === n
  const 单向 = 独有者.length === 1 && 缺者.length === n - 1

  const 疑 = (情感['怀疑'] || 0) + (情感['认知·推测'] || 0) + (情感['社交·试探'] || 0)
  const 瞒 = (情感['隐瞒'] || 0) + (情感['算计'] || 0)
  const 控 = (情感['控制'] || 0) + (情感['支配'] || 0) + (情感['控制欲'] || 0)
  const 服 = (情感['服从'] || 0) + (情感['示弱'] || 0) + (情感['敬畏'] || 0)
  const 推 = (情感['叙事·递进'] || 0) + (情感['认知·决断'] || 0)

  // 顺序就是优先级：单向推进 > 地位压制 > 互相试探 > 对峙
  if (单向 && 推 > 0.2) return { 型: '推进', 依据: `${独有者[0]} 独有信息，单向传递`, 节奏: '推进' }
  if (控 > 0.25 || 服 > 0.25) return { 型: '权力',
    依据: 控 > 服 ? `信息不对称，一方在压（控 ${控.toFixed(2)}）` : `信息不对称，一方在服（服 ${服.toFixed(2)}）`,
    节奏: '权力' }
  if (都独有 && 疑 > 0.15 && 瞒 > 0.1) return { 型: '机锋', 依据: '双方各有保留，互相试探', 节奏: '机锋' }
  if (都独有) return { 型: '对峙', 依据: '双方各有保留，谁也不交底', 节奏: '对峙' }
  return { 型: '对峙', 依据: '信息不对称，方向未定', 节奏: '对峙' }
}

// 场景类型 → 节奏（实测的六种）
export function 取节奏(型) {
  const d = 读('语境语文.json')
  const 映 = { 独处: '亲密', 日常: '日常', 亲密: '亲密', 机锋: '机锋', 对峙: '对峙', 权力: '权力', 推进: '推进' }
  const k = 映[型] || 型
  const v = d[k]
  if (!v) return null
  return { 语境: k, 句P50: v.句长.P50, 句P90: v.句长.P90, 段中位: v.段长.P50,
           短句: v.短句占比, 长句: v.长句占比 }
}
