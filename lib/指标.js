// 语文硬指标：全部来自语料实测基准，可验证
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const 目录 = join(dirname(fileURLToPath(import.meta.url)), '数据')
const 读JSON = n => JSON.parse(readFileSync(join(目录, n), 'utf8'))

export const 人类基准 = {
  // 干净样本：163 万段 / 377 万句，已去单字垃圾段
  // （旧值来自被切坏的分段：段P50 写成 8，实际是 36）
  句长: { P10: 1, P25: 5, P50: 16, P75: 30, P90: 48 },
  句长变异: 0.996,
  短句占比: 0.324,
  长句占比: 0.156,
  段长P50: 36,
  段长P25: 19,
  段长P75: 66,
  段长变异: 1.008,
  // 标点：全量 43 亿字实测（逗号 2.556 亿个 = 59/千字）
  省略每千字: 2.5,
  逗号每千字: [40, 77],
  叹号每千字: [1.0, 6.0],
  破折千: [0.1, 1.5],
  套话每千字: [0, 2],
}

export function 指标(文本) {
  const 句 = 文本.split(/[。！？…]+/).map(x => x.replace(/[“”\s]/g, '')).filter(x => x.length > 0)
  if (句.length < 3) return null
  const 长 = 句.map(x => x.length).sort((a, b) => a - b)
  const 均 = a => a.reduce((x, y) => x + y, 0) / a.length
  const 标 = a => { const m = 均(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length) }
  const 位 = p => 长[Math.min(长.length - 1, Math.floor(长.length * p))] || 0
  const 字 = 文本.replace(/\s/g, '').length
  const 千字 = 1000 / (字 || 1)
  const 计 = ch => (文本.split(ch).length - 1)
  const 的 = 计('的'), 地 = 计('地'), 得 = 计('得'), 三 = 的 + 地 + 得 || 1
  const 套 = ['心中一动','不由自主','不知为何','仿佛','似乎','一丝','一抹','不由得','缓缓','微微'].reduce((s, w) => s + 计(w), 0)
  const 段长排 = 文本.split('\n').filter(x => x.trim()).map(p => p.trim().length).sort((a, b) => a - b)
  const 位段 = p => 段长排[Math.min(段长排.length - 1, Math.floor(段长排.length * p))] || 0
  return {
    字数: 字, 句数: 长.length,
    句长: { P10: 位(0.1), P25: 位(0.25), P50: 位(0.5), P75: 位(0.75), P90: 位(0.9) },
    短句占比: +(长.filter(x => x <= 8).length / 长.length).toFixed(3),
    长句占比: +(长.filter(x => x >= 40).length / 长.length).toFixed(3),
    每千字: {
      逗号: +(计('，') * 千字).toFixed(1),
      了: +(计('了') * 千字).toFixed(1),
      着: +(计('着') * 千字).toFixed(1),
      的: +(的 * 千字).toFixed(1),
    },
    的地得: { 的: +(的 / 三 * 100).toFixed(1), 地: +(地 / 三 * 100).toFixed(1), 得: +(得 / 三 * 100).toFixed(1) },
    套话: 套, 套话每千字: +(套 * 千字).toFixed(2),
    省略每千字: +(计('…') * 千字).toFixed(2),
    // 判别式：AI 与人类的真正差异所在
    句长变异: +(标(长) / (均(长) || 1)).toFixed(3),
    段长P50: 位段(0.5),
    段长变异: +(标(段长排) / (均(段长排) || 1)).toFixed(3),
  }
}

// 按强度取期望（极强档本来就全是短句，变异低是正常的）
export function 强度期望(强) {
  if (强 == null) return null
  try {
    const 表 = JSON.parse(readFileSync(new URL('./数据/强度节奏.json', import.meta.url), 'utf8'))
    const 档们 = Object.entries(表.档)
    const 命中 = 档们.find(([, d]) => 强 >= d.下限 && 强 < d.上限) || 档们[档们.length - 1]
    return { 档: 命中[0], ...命中[1] }
  } catch { return null }
}

// 和人类基准比，返回偏离项
export function 偏离(文本, 选项 = {}) {
  const m = 指标(文本), 出 = []
  if (!m) return 出
  const 基 = { ...人类基准 }
  // 有强度就用强度档的期望覆盖
  const 期 = 强度期望(选项.强度)
  if (期) {
    基.句长变异 = 期.变异
    基.段长P50 = 期.段长
    基.段长P75 = Math.round(期.段长 * 1.6)
    基.句长 = { ...基.句长, P50: 期.句中位, P90: 期.句P90 }
  }
  if (m.句长.P50 < 基.句长.P25) 出.push(`句长偏短：P50 ${m.句长.P50}，人类 ${基.句长.P50}`)
  if (m.句长.P50 > 基.句长.P75) 出.push(`句长偏长：P50 ${m.句长.P50}，人类 ${基.句长.P50}`)
  if (!期 && m.短句占比 > 基.短句占比 * 1.5) 出.push(`短句过多：${(m.短句占比*100).toFixed(0)}%，人类 ${(基.短句占比*100).toFixed(0)}%`)
  if (!期 && m.长句占比 < 基.长句占比 * 0.5) 出.push(`长句过少：${(m.长句占比*100).toFixed(0)}%，人类 ${(基.长句占比*100).toFixed(0)}%`)
  if (m.每千字.逗号 < 基.逗号每千字[0]) 出.push(`逗号过少：${m.每千字.逗号}，人类 ${基.逗号每千字[0]}–${基.逗号每千字[1]}`)
  // 判别式：这三条是 AI 最容易暴露的地方
  if (m.句长变异 < 基.句长变异 * 0.75) 出.push(`句子太均匀：变异 ${m.句长变异}，这一档期望 ${基.句长变异}`)
  const 极短阈 = Math.max(2, Math.ceil(基.句长.P50 * 0.35))
  if (m.句长.P10 > 极短阈) 出.push(`缺极短句：P10 ${m.句长.P10}，这一档期望 ≤${极短阈}`)
  if (m.段长P50 > 基.段长P75) 出.push(`段落太长：P50 ${m.段长P50} 字，这一档期望 ${基.段长P50}`)
  if (期 && m.段长P50 < 基.段长P50 * 0.5) 出.push(`段落太短：P50 ${m.段长P50} 字，这一档期望 ${基.段长P50}——句子该连成片，不是一句一段`)
  if (m.省略每千字 < 1.0) 出.push(`省略号太少：${m.省略每千字}/千字，人类 2.5，AI 0.76 —— 说明没写“说不下去”`)
  if (m.每千字.逗号 > 基.逗号每千字[1]) 出.push(`逗号过多：${m.每千字.逗号}`)
  if (m.套话每千字 > 基.套话每千字) 出.push(`套话 ${m.套话每千字}/千字，上限 ${基.套话每千字}`)
  return 出
}


// 情绪强度：文本向量在 39 维空间的模长
// 全量分位：P10 0.637 / P50 0.922 / P90 1.278 / P99 1.645
export const 强度分位 = { P10: 0.637, P25: 0.766, P50: 0.922, P75: 1.096, P90: 1.278, P99: 1.645 }

export function 强度档(强) {
  if (强 < 0.637) return '极弱'
  if (强 < 0.766) return '弱'
  if (强 < 0.922) return '偏弱'
  if (强 < 1.096) return '中'
  if (强 < 1.278) return '偏强'
  if (强 < 1.645) return '强'
  return '极强'
}

// 和目标强度比：差多少
export function 强度偏离(强, 目标) {
  if (目标 == null) return []
  const 档 = 强度档(强)
  const 目标档 = 强度档(目标)
  if (档 === 目标档) return []
  const 序 = ['极弱','弱','偏弱','中','偏强','强','极强']
  const 差 = 序.indexOf(档) - 序.indexOf(目标档)
  const 出 = [`强度 ${强.toFixed(2)}（${档}），目标是 ${目标.toFixed(2)}（${目标档}）`]
  if (差 <= -2) 出.push(`差 ${-差} 档 —— 情绪没写出来，该炸的地方写成叙述了`)
  else if (差 === -1) 出.push('低一档 —— 情绪偏轻')
  else if (差 === 1) 出.push('高一档 —— 情绪过头')
  else 出.push(`高 ${差} 档 —— 用力过猛`)
  return 出
}
