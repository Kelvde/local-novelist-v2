// 骨架：按语境采句长/段长，不同场景不同节奏
// 数据来自 语境语文.json（30 万段按语境分组实测）
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const 目录 = join(dirname(fileURLToPath(import.meta.url)), '数据')
let 语文 = null
function 载() {
  if (!语文) { try { 语文 = JSON.parse(readFileSync(join(目录, '语境语文.json'), 'utf8')) } catch { 语文 = null } }
  return 语文
}

// 按百分位插值采样：给 P10/P25/P50/P75/P90，还原分布形状
function 采样(P) {
  const u = Math.random()
  const P25 = P.P25 ?? 1, P50 = P.P50 ?? 16, P75 = P.P75 ?? 30
  const P10 = P.P10 ?? Math.max(1, Math.round(P25 * 0.4))
  const P90 = P.P90 ?? Math.round(P75 * 1.6)
  const 点 = [[0, P10], [0.10, P10], [0.25, P25], [0.50, P50], [0.75, P75], [0.90, P90], [1, P90 + (P90 - P75)]]
  for (let i = 1; i < 点.length; i++) {
    if (u <= 点[i][0]) {
      const [u0, v0] = 点[i - 1], [u1, v1] = 点[i]
      const t = u1 > u0 ? (u - u0) / (u1 - u0) : 0
      return Math.max(1, Math.round(v0 + (v1 - v0) * t))
    }
  }
  return P.P50
}

export function 骨架(选项 = {}) {
  const d = 载()
  const 语 = 选项.语境 && d && d[选项.语境] ? d[选项.语境] : null
  // 强度优先：它比场景类型的影响大一倍
  let 强 = null
  if (选项.强度 != null) {
    try {
      const 表 = JSON.parse(readFileSync(join(目录, '强度节奏.json'), 'utf8'))
      const 档们 = Object.entries(表.档)
      const v = 选项.强度
      const 命中 = 档们.find(([, d]) => v >= d.下限 && v < d.上限) || 档们[档们.length - 1]
      强 = { 档: 命中[0], ...命中[1] }
    } catch {}
  }
  const 基句 = 强
    ? { P10: Math.max(1, Math.round(强.句中位 * 0.2)), P25: Math.max(1, Math.round(强.句中位 * 0.55)),
        P50: 强.句中位, P75: Math.round(强.句中位 * 1.5), P90: 强.句P90 }
    : 语 ? 语.句长 : { P10: 1, P25: 5, P50: 16, P75: 30, P90: 48 }
  const 句比 = 选项.句比 || 1, 段比 = 选项.段比 || 1
  const 句P = 句比 === 1 ? 基句 : {
    P10: Math.max(1, Math.round(基句.P10 * 句比)), P25: Math.max(1, Math.round(基句.P25 * 句比)),
    P50: Math.max(1, Math.round(基句.P50 * 句比)), P75: Math.max(1, Math.round(基句.P75 * 句比)),
    P90: Math.max(1, Math.round(基句.P90 * 句比)),
  }
  const 基段 = 强
    ? { P25: Math.round(强.段长 * 0.6), P50: 强.段长, P75: Math.round(强.段长 * 1.6) }
    : 语 ? 语.段长 : { P25: 19, P50: 36, P75: 66 }
  const 段P = 段比 === 1 ? 基段 : {
    P25: Math.max(1, Math.round(基段.P25 * 段比)),
    P50: Math.max(1, Math.round(基段.P50 * 段比)),
    P75: Math.max(1, Math.round(基段.P75 * 段比)),
  }
  const 目标字 = 选项.字 || 400
  const 段 = []
  let 已写 = 0, 保护 = 0
  while (已写 < 目标字 && 保护 < 300) {
    保护++
    const 目标段长 = Math.max(1, Math.round(采样(段P) * 0.8))
    const 段句 = []
    let 本段 = 0
    while (本段 < 目标段长) {
      const L = 采样(句P)
      // 加上这一句比停下更远，就停
      if (本段 > 0 && 本段 + L - 目标段长 > 目标段长 - 本段) break
      段句.push(L); 本段 += L; 已写 += L
    }
    if (!段句.length) { const L = 采样(句P); 段句.push(L); 已写 += L }
    段.push(段句)
  }
  const 全部 = 段.flat().sort((a, b) => a - b)
  const 均 = 全部.reduce((a, b) => a + b, 0) / (全部.length || 1)
  const 标 = Math.sqrt(全部.reduce((a, b) => a + (b - 均) ** 2, 0) / (全部.length || 1))
  const 位 = p => 全部[Math.min(全部.length - 1, Math.floor(全部.length * p))] || 0
  const 段长 = 段.map(x => x.reduce((a, b) => a + b, 0)).sort((a, b) => a - b)
  return {
    语境: 选项.语境 || '全局',
    强度档: 强?.档 || null,
    字: 已写, 段数: 段.length, 句数: 全部.length,
    段中位: 段长[Math.floor(段长.length / 2)] || 0,
    P10: 位(0.1), P25: 位(0.25), P50: 位(0.5), P75: 位(0.75), P90: 位(0.9),
    变异: +(标 / (均 || 1)).toFixed(3),
    段,
  }
}

export function 骨架文本(r) {
  return `语境 ${r.语境}：句 P50 ${r.P50} / P90 ${r.P90} / 变异 ${r.变异}，段中位 ${r.段中位}\n` +
    r.段.map((d, i) => `段${i + 1}(${d.length}句): ` + d.join(' / ')).join('\n')
}
