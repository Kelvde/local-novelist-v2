// 查重：新章和前面所有章比，找重复
// 重复有四种：整句、片段、道具、句式
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const 目录 = join(dirname(fileURLToPath(import.meta.url)), '数据')
const 章目录 = join(目录, '章节')

function 确保目录() { if (!existsSync(章目录)) mkdirSync(章目录, { recursive: true }) }

// 切句
function 切句(t) {
  return t.split(/[。！？…\n]+/).map(x => x.replace(/[“”\s]/g, '')).filter(x => x.length >= 4)
}

// 切片段（n-gram）
function 切片(t, n = 8) {
  const 净 = t.replace(/[^\u4e00-\u9fa5]/g, '')
  const 出 = new Set()
  for (let i = 0; i + n <= 净.length; i++) 出.add(净.slice(i, i + n))
  return 出
}

// 句式：把具体词换掉，留骨架
function 句式(s) {
  return s
    .replace(/[\u4e00-\u9fa5]{1,3}(说|道|问|答|喊)/g, 'X$1')
    .replace(/[他她我你][们]?/g, 'P')
    .replace(/没有|不|没/g, 'NEG')
    .replace(/[\u4e00-\u9fa5]{2,4}(着|了|过)/g, 'V')
}

// 存一章
export function 存章(名, 正文) {
  确保目录()
  writeFileSync(join(章目录, `${名}.txt`), 正文)
  return { 存了: 名, 字: 正文.length }
}

// 列出已有章节
export function 章列表() {
  确保目录()
  return readdirSync(章目录).filter(f => f.endsWith('.txt')).map(f => f.replace(/\.txt$/, '')).sort()
}

// 查重：新章 vs 已有章
export function 查重(新章正文, 选项 = {}) {
  const 已有 = 章列表()
  if (!已有.length) return { 说明: '还没有存过章节，无从比较', 重复: [] }

  const 新句 = 切句(新章正文)
  const 新片 = 切片(新章正文)
  const 新式 = 新句.map(句式)
  const 新道 = 抽道具(新章正文)

  const 重句 = [], 重片 = [], 重式 = [], 重道 = []
  for (const 章 of 已有) {
    const 旧 = readFileSync(join(章目录, `${章}.txt`), 'utf8')
    // 拿已存的章节复查时，别和它自己比（否则永远报「整句重复」）
    if (旧.trim() === 新章正文.trim()) continue
    const 旧句 = new Set(切句(旧))
    const 旧片 = 切片(旧)
    const 旧式 = new Map()
    切句(旧).map(句式).forEach((s, i) => { if (s.length >= 6) 旧式.set(s, 切句(旧)[i]) })
    const 旧道 = 抽道具(旧)

    for (const s of 新句) if (旧句.has(s) && s.length >= 6) 重句.push({ 章, 句: s })
    for (const p of 新片) if (旧片.has(p)) 重片.push({ 章, 片: p })
    for (const s of 新式) {
      if (s.length >= 6 && 旧式.has(s)) 重式.push({ 章, 式: s, 原文: 旧式.get(s) })
    }
    for (const d of 新道) if (旧道.includes(d)) 重道.push({ 章, 道具: d })
  }

  // 片段合并：把重叠的 n-gram 拼成一条长片段
  const 片计 = new Map()
  for (const x of 重片) 片计.set(x.片, (片计.get(x.片) || 0) + 1)
  const 片排 = 合并重叠([...片计.entries()].sort((a, b) => b[1] - a[1])).slice(0, 15)

  return {
    已有章: 已有,
    重复: [
      ...重句.map(x => ({ 型: '整句', ...x })),
      ...片排.map(([片, 次]) => ({ 型: '片段', 片, 次 })),
      ...重式.slice(0, 10).map(x => ({ 型: '句式', ...x })),
      ...重道.map(x => ({ 型: '道具', ...x })),
    ],
    计数: { 整句: 重句.length, 片段: 片排.length, 句式: 重式.length, 道具: [...new Set(重道.map(x => x.道具))].length },
  }
}

// 把互相重叠的 n-gram 合成一条
function 合并重叠(条) {
  const 用 = new Set()
  const 出 = []
  for (const [片, 次] of 条) {
    if (用.has(片)) continue
    let 合 = 片
    let 变 = true
    while (变) {
      变 = false
      for (const [其他] of 条) {
        if (其他 === 合 || 用.has(其他)) continue
        // 首尾重叠 4 字以上就接上
        for (let k = 4; k < Math.min(合.length, 其他.length); k++) {
          if (合.endsWith(其他.slice(0, k))) { 合 = 合 + 其他.slice(k); 用.add(其他); 变 = true; break }
          if (合.startsWith(其他.slice(-k))) { 合 = 其他.slice(0, -k) + 合; 用.add(其他); 变 = true; break }
        }
      }
    }
    用.add(片)
    if (合.length >= 8) 出.push([合, 次])
  }
  return 出
}

// 抽道具：具体名词（复用 搜.js 的逻辑）
import { 搜词 } from './搜.js'
function 抽道具(t) { return 搜词(t) }

// 生成可读报告
export function 查重报告(r) {
  if (r.说明) return [r.说明]
  const L = [`和已有 ${r.已有章.length} 章比：整句 ${r.计数.整句} / 片段 ${r.计数.片段} / 句式 ${r.计数.句式} / 道具 ${r.计数.道具}`]
  const 严重 = r.重复.filter(x => x.型 === '整句' || (x.型 === '片段' && x.次 >= 2))
  if (严重.length) {
    L.push('  ⚠ 明显的重复：')
    for (const x of 严重.slice(0, 8)) {
      if (x.型 === '整句') L.push(`    和「${x.章}」整句相同：${x.句}`)
      else L.push(`    片段「${x.片}」在 ${x.次} 章里都出现`)
    }
  }
  const 式 = r.重复.filter(x => x.型 === '句式').slice(0, 5)
  if (式.length) {
    L.push('  句式重复（换了词但骨架一样）：')
    for (const x of 式) L.push(`    ${x.原文}  ← 和「${x.章}」一个架子`)
  }
  const 道 = r.重复.filter(x => x.型 === '道具')
  if (道.length) {
    const 见 = new Set()
    const 列 = []
    for (const x of 道) if (!见.has(x.道具)) { 见.add(x.道具); 列.push(x.道具) }
    L.push(`  道具重复：${列.join(' ')} —— 同一个东西用了不止一次，确认是不是有意的`)
  }
  if (!严重.length && !式.length && !道.length) L.push('  ✓ 没发现明显重复')
  return L
}

// ── 短句重复与固定搭配 ──
// 「很短」这种 2 字的东西，8 字窗口抓不到，但它是最典型的 AI 痕迹
const 功能词 = new Set(['的了着是在有和就也都很不我你他她它们这那什么自己一个没有可以就是还是已经因为所以但是',
  '的', '了', '着', '是', '在', '有', '和', '就', '也', '都', '很', '不', '他', '她', '我', '你'])

export function 查复读(全文) {
  // 一、短句：≤8 字的独立句子，出现两次以上
  const 句们 = 全文.split(/[。！？…\n]+/).map(s => s.replace(/[“”"'「」\s]/g, '')).filter(Boolean)
  const 短句 = new Map()
  for (const s of 句们) if (s.length >= 2 && s.length <= 8) 短句.set(s, (短句.get(s) || 0) + 1)
  const 短句重 = [...短句.entries()].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1])

  // 二、固定搭配：2–5 字的片段，出现三次以上（去掉纯功能词）
  const 片 = new Map()
  for (let n = 2; n <= 5; n++) {
    for (let i = 0; i + n <= 全文.length; i++) {
      const s = 全文.slice(i, i + n)
      if (/[，。！？…\n“”]/.test(s)) continue
      if (功能词.has(s)) continue
      // 至少要有一个实词
      if ([...s].every(c => 功能词.has(c))) continue
      片.set(s, (片.get(s) || 0) + 1)
    }
  }
  let 搭配重 = [...片.entries()].filter(([, c]) => c >= 3)
    .sort((a, b) => (b[1] * b[0].length) - (a[1] * a[0].length))
  // 去碎片：短片段被长片段包含、次数又一样，就删掉短的
  搭配重 = 搭配重.filter(([s, c]) =>
    !搭配重.some(([t, d]) => t !== s && t.includes(s) && d >= c && t.length > s.length))
  // 至少要含两个实字
  搭配重 = 搭配重.filter(([s]) => [...s].filter(ch => !功能词.has(ch)).length >= 2)
  搭配重 = 搭配重.slice(0, 15)

  return { 短句重, 搭配重 }
}

// 位置复用：同一个短句总跟在同类动词后面
export function 查位置(全文) {
  const 模式 = /(笑|说|看|道|问|答|点头|摇头|皱眉|叹气)([^。！？…\n]{0,10})[。！？…]/g
  const 位 = new Map()
  for (const m of 全文.matchAll(模式)) {
    const 后 = m[2].replace(/[，,\s]/g, '')
    if (后.length >= 1 && 后.length <= 6) {
      const k = m[1] + '→' + 后
      位.set(k, (位.get(k) || 0) + 1)
    }
  }
  return [...位.entries()].filter(([, c]) => c >= 2)
}
