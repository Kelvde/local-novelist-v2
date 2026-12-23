// 动作层：一个动作 = 部位 + 动词 + 对象 + 状态
// 同一动作，不同人物做的样子不一样——由他的表达力和强度决定
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const 目录 = join(dirname(fileURLToPath(import.meta.url)), '数据')
const 读 = n => JSON.parse(readFileSync(join(目录, n), 'utf8'))

let D = null
function 载() {
  if (!D) D = { 结构: 读('动作结构.json'), 动作表: 读('动作.json') }
  return D
}

export function 取结构(动词) {
  const d = 载()
  return d.结构[动词] || null
}

// 情感 → 动作（从动作表里取）
export function 情感动作(维度们) {
  const d = 载()
  const 见 = []
  for (const k of 维度们) for (const w of (d.动作表[k] || [])) if (!见.includes(w)) 见.push(w)
  return 见.slice(0, 12)
}

// 人物 × 动作：他怎么做这个动作
// 表达弱 → 动作幅度小、部位靠下（手、指、肩）、状态是“没/不”
// 表达强 → 幅度大、部位靠上（头、眼、脸）、状态是“猛地/一下”
export function 配人物(动词, 人物) {
  const 结 = 取结构(动词)
  if (!结) return null
  const 弱 = 人物?.表达力?.档 === '弱'
  const 部位 = 结.部位 || [], 对象 = 结.对象 || [], 伴随 = 结.伴随 || [], 状态 = 结.状态 || []
  const 下位 = ['手指', '指甲', '指节', '手腕', '手背', '手心', '牙关', '牙根', '喉咙', '肩', '背']
  const 上位 = ['头', '眼', '眼睛', '脸', '眉', '眉心', '嘴角', '下巴', '额头']
  const 选部位 = 弱
    ? (部位.filter(x => 下位.includes(x)).length ? 部位.filter(x => 下位.includes(x)) : 部位.slice(0, 2))
    : (部位.filter(x => 上位.includes(x)).length ? 部位.filter(x => 上位.includes(x)) : 部位.slice(0, 2))
  return {
    动词,
    部位: 选部位.slice(0, 3),
    对象: 对象.slice(0, 3),
    伴随: 伴随.slice(0, 3),
    状态: 状态.slice(0, 2),
    写法: 弱
      ? '部位用靠下的（手指/指甲/指节/牙关/喉咙），后面接否定收住：没有松、没动、没抬眼'
      : '部位用靠上的（头/眼/脸/眉）或整体（拳头/手臂），中间插一个“猛地/一下”，后面接状态词',
  }
}

// 一场戏里的动作建议：给情感 + 人物 → 可写的动作
export function 建议(情感维度们, 人物们) {
  const 动作们 = 情感动作(情感维度们)
  const 出 = []
  for (const w of 动作们.slice(0, 8)) {
    const 人 = 人物们?.[0]
    const r = 配人物(w, 人)
    if (r) 出.push(r)
  }
  return 出
}

// 动作由“人物 × 上下文”共同决定
// 人物池：他这种情绪会做的
// 场景池：这场戏逼出来的
// 交集：最贴切；人物独有：保留个性；场景独有：环境强加
export function 配动作(人物维度们, 场景名) {
  const 表 = 读('动作.json')
  const 子 = 读('语境子空间.json')
  const 人池 = new Set()
  for (const d of 人物维度们 || []) for (const w of (表[d] || [])) 人池.add(w)
  const 场池 = new Set()
  const s = 子[场景名]
  // 只用情绪/社交维度，叙事和手法维度不产生身体动作
  const 排除 = /^(叙事|手法|环境|视|听|嗅|味|触|认知)/
  if (s) for (const d of s.正.filter(x => !排除.test(x)).slice(0, 15))
    for (const w of (表[d] || [])) 场池.add(w)
  const 交 = [...人池].filter(w => 场池.has(w))
  const 人独 = [...人池].filter(w => !场池.has(w))
  const 场独 = [...场池].filter(w => !人池.has(w))
  return {
    核心: 交.slice(0, 6),        // 人物和场景都指向的，最该用
    个性: 人独.slice(0, 6),      // 只有他会做的
    逼出: 场独.slice(0, 6),      // 场景强加给所有人的
    说明: 交.length
      ? '核心动作两边都对得上，优先用'
      : '人物和场景没有交集，用“个性”+ 少量“逼出”',
  }
}
