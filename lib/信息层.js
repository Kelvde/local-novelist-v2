// 信息层：谁知道什么
// 知识由三样决定：他在哪（轨迹）、谁跟他说（相交）、说没说（手法）
import { 建人设 } from './人物.js'

// 手法 → 传达概率（数据依据：隐瞒→手法·正面，怀疑→悬念/设问，尴尬→冷场）
export const 传达率 = {
  平铺: 0.70,   // 直接说
  夸张: 0.60,
  反讽: 0.15,   // 说了反话，信息没过去
  克制: 0.25,
  留白: 0.10,
  正面: 0.45,   // 人在场，但不主动说
  悬念: 0.20,
  冷场: 0.10,   // 都知道，都不说
  设问: 0.30,
}

// 一条事实
export function 建事实(名, 初始持有者 = [], 不可逆 = false) {
  return { 名, 持有: new Set(初始持有者), 不可逆 }
}

// 一场戏：在场的人 + 手法 → 事实传不传
export function 传一次(事实们, 在场者, 手法) {
  const p = 传达率[手法] ?? 0.5
  const 记录 = []
  for (const f of 事实们) {
    // 在场的人里，谁已经知道
    const 知者 = 在场者.filter(x => f.持有.has(x))
    const 不知者 = 在场者.filter(x => !f.持有.has(x))
    if (!知者.length || !不知者.length) continue
    // 知者传，每人独立按概率
    for (const 不知 of 不知者) {
      if (Math.random() < p) {
        f.持有.add(不知)
        记录.push({ 事实: f.名, 从: 知者[0], 到: 不知, 手法, 成功: true })
      } else {
        记录.push({ 事实: f.名, 从: 知者[0], 到: 不知, 手法, 成功: false })
      }
    }
  }
  return 记录
}

// 整场推演：给轨迹、事实、每人手法倾向
export function 推演信息(轨迹, 事实们, 名们, 手法们, 阈 = 0.6) {
  const 日志 = []
  for (let t = 0; t < 轨迹.length; t++) {
    const 帧 = 轨迹[t]
    // 找同场组
    const 组 = []
    const 已 = new Set()
    for (let i = 0; i < 帧.length; i++) {
      for (let j = i + 1; j < 帧.length; j++) {
        let s = 0
        for (let k = 0; k < 帧[i].length; k++) { const d = 帧[i][k] - 帧[j][k]; s += d * d }
        if (Math.sqrt(s) < 阈) {
          const 并 = 组.find(g => g.includes(i) || g.includes(j))
          if (并) { if (!并.includes(i)) 并.push(i); if (!并.includes(j)) 并.push(j) }
          else 组.push([i, j])
          已.add(i); 已.add(j)
        }
      }
    }
    for (const g of 组) {
      const 在场 = g.map(i => 名们[i])
      // 手法取在场者的第一个（简化）
      const 手法 = 手法们[g[0]] || '平铺'
      const r = 传一次(事实们, 在场, 手法)
      if (r.length) 日志.push({ 步: t, 在场, 手法, 记录: r })
    }
  }
  return 日志
}

// 信息差：每条事实谁有谁没有
export function 信息差(事实们, 名们) {
  return 事实们.map(f => ({
    事实: f.名,
    知道: 名们.filter(n => f.持有.has(n)),
    不知道: 名们.filter(n => !f.持有.has(n)),
  }))
}


// 信息差 → 情感 → 手法（上一轮实测的四类映射）
export const 信息状态情感 = {
  我知道你不知道: { 情感: ['隐瞒', '算计', '控制'], 手法: '正面' },
  你知道我不知道: { 情感: ['怀疑', '焦虑', '期待'], 手法: '悬念' },
  都知道但不说: { 情感: ['隐忍', '羞愧', '尴尬'], 手法: '冷场' },
  都缺: { 情感: ['示弱', '索取', '服从'], 手法: '反讽' },
}

// 给一场戏里的每个人判信息状态
export function 判状态(事实们, 在场者) {
  const 出 = {}
  for (const 人 of 在场者) {
    const 有 = 事实们.filter(f => f.持有.has(人))
    const 无 = 事实们.filter(f => !f.持有.has(人))
    if (有.length && 无.length) {
      // 他有别人没有的 → 知情者；也有别人有他没有的 → 不知情者
      出[人] = { 状态: 有.length >= 无.length ? '我知道你不知道' : '你知道我不知道',
                 持有: 有.map(f => f.名), 缺: 无.map(f => f.名) }
    } else if (有.length) {
      出[人] = { 状态: '都知道但不说', 持有: 有.map(f => f.名), 缺: [] }
    } else {
      出[人] = { 状态: '都缺', 持有: [], 缺: 无.map(f => f.名) }
    }
  }
  return 出
}

// 完整一环：判状态 → 取手法 → 传信息
export function 走一环(事实们, 在场者) {
  const 状 = 判状态(事实们, 在场者)
  const 记录 = []
  for (const [人, v] of Object.entries(状)) {
    const 手 = 信息状态情感[v.状态].手法
    记录.push({ 人, 状态: v.状态, 情感: 信息状态情感[v.状态].情感, 手法: 手,
                持有: v.持有, 缺: v.缺 })
  }
  // 用在场者里第一个知情者的手法去传
  const 主 = 记录.find(x => x.状态 === '我知道你不知道') || 记录[0]
  const 传 = 主 ? 传一次(事实们, 在场者, 主.手法) : []
  return { 记录, 传 }
}

// 强度从信息层推出来，不是从词向量算
// 强度 = 信息差 × 不可逆 × 在乎程度 × 在场人数
export function 算强度(事实们, 在场者, 选项 = {}) {
  const n = 在场者.length
  if (!n) return { 强度: 0, 分解: {} }

  // 一、信息差：几条事实是有人知道有人不知道的
  let 差 = 0
  for (const f of 事实们) {
    const 知 = 在场者.filter(x => f.持有.has(x)).length
    if (知 > 0 && 知 < n) 差 += 2 * (知 / n) * (1 - 知 / n) * 4   // 最不均时最大
  }

  // 二、不可逆：这条事实一旦成立就回不去
  const 不可逆 = 事实们.reduce((s, f) => s + (f.不可逆 ? 1 : 0), 0)
  const 逆系数 = 1 + 不可逆 * 0.8

  // 三、在乎程度：在场者的人设里，情感维度有多高
  const 在乎 = 选项.在乎 ?? 0.5

  // 四、在场人数：人多压力大，但边际递减
  const 人系数 = Math.log2(n + 1) / 2

  const 强度 = 0.30 + 差 * 0.30 * 逆系数 * 在乎 * 人系数
  return {
    强度: +Math.min(2.0, 强度).toFixed(3),
    分解: { 信息差: +差.toFixed(2), 不可逆, 在乎, 在场: n, 人系数: +人系数.toFixed(2) },
  }
}

// 从素材自动推事实（信息差）：谁瞒着什么
// 没给「事实」时用它——不然信息差恒为 0，强度永远 0.3，场型永远「日常」
export function 推事实(素材, 在场者 = []) {
  const 出 = []
  if (!素材) return 出
  const 名们 = (在场者 || []).filter(Boolean)
  if (!名们.length) return 出
  const 最近 = (idx) => {
    let best = null, bestPos = -1
    for (const n of 名们) {
      const p = 素材.lastIndexOf(n, idx)
      if (p >= 0 && p > bestPos) { bestPos = p; best = n }
    }
    return best || 名们[0]
  }
  const 规则 = [
    [/瞒|骗|偷偷|藏[着起]|不告诉|没告诉|隐瞒/, '瞒着的事', true],
    [/欠[了着]?|还债|还钱|借钱|欠人|欠下/, '欠债', true],
    [/死[了]?|杀|害死|没了/, '死', true],
    [/要卖|卖掉|卖出|不卖|想卖/, '要卖的东西', false],
    [/不知道|以为|听说/, '不知道的事', false],
  ]
  const 已 = new Set()
  for (const [re, 名, 逆] of 规则) {
    const m = re.exec(素材)
    if (!m || 已.has(名)) continue
    const 谁 = 最近(m.index)
    if (!谁) continue
    出.push([名, [谁], 逆])
    已.add(名)
  }
  return 出
}
