// 一条命令跑完三种检查：指标 / 语文 / 手法对齐
import { readFileSync } from 'node:fs'
import { 指标, 偏离 } from './指标.js'
import { 语文查 } from './语文.js'
import { 对齐 } from './推演.js'
import { 核查清单, 搜什么, 搜过 } from './搜.js'
import { 查重, 查重报告, 查复读, 查位置 } from './查重.js'
import { 查逻辑 } from './逻辑.js'
import { 主导手法 } from './手法.js'
import { 判方言 } from './方言.js'

const 参数 = process.argv.slice(2)
let 正文 = '', 素材 = '', 目标 = null, 强度 = null
for (let i = 0; i < 参数.length; i++) {
  if (参数[i] === '--素材') 素材 = 参数[++i]
  else if (参数[i] === '--目标') 目标 = 参数[++i]
  else if (参数[i] === '--强度') 强度 = Number(参数[++i])
  else if (!正文) 正文 = 参数[i]
}
if (!正文 && 参数[0] && 参数[0].startsWith('/')) 正文 = readFileSync(参数[0], 'utf8')
if (!正文) { console.log('用法: node 检.js "<正文>" [--素材 "<原文>"] [--目标 示弱]'); process.exit(1) }

const m = 指标(正文)
const 偏 = 偏离(正文, { 强度 })
const 语 = 语文查(正文)

console.log('=== 指标 ===')
if (!m) console.log('  读不出足够句子')
else {
  console.log(`  字数 ${m.字数}  句数 ${m.句数}  P10 ${m.句长.P10} / P50 ${m.句长.P50} / P90 ${m.句长.P90}`)
  console.log(`  变异 ${m.句长变异}  段中位 ${m.段长P50}  短句 ${(m.短句占比*100).toFixed(0)}%  长句 ${(m.长句占比*100).toFixed(0)}%`)
  console.log(`  ${偏.length ? '✗ ' + 偏.join('；') : '✓ 无偏离'}`)
}

console.log('=== 语文 ===')
console.log(`  ${语.错误.length ? '✗ ' + 语.错误.join('；') : '✓ 无错误'}${语.提示.length ? '（提示 ' + 语.提示.length + ' 条）' : ''}`)

let 手法偏 = false
if (素材) {
  console.log('=== 手法对齐 ===')
  const r = 对齐(素材, 正文)
  console.log(r ? r.split('\n').map(x => '  ' + x).join('\n') : '  算不出')
  if (r && r.includes('✗')) 手法偏 = true
}

// 方言：只查对话（引号里），叙述不该带方言
try {
  const 对话 = (正文.match(/“[^”]*”/g) || []).join('')
  if (对话.length > 8) {
    const r = 判方言(对话)
    if (r.方言 && r.纯度 < 0.6) console.log(`  方言混杂：${JSON.stringify(r.分)}——一个人不会同时说两种方言`)
  }
  // 叙述部分带方言 = 错位
  // 无引号对话（网文常见）要排除：单独成行、没有动作主语的短行算对话
  const 叙述 = 正文.split('\n').map(行 => {
    const t = 行.trim()
    if (!t) return ''
    if (/^[“"]/.test(t)) return ''                       // 有引号，肯定是对话
    if (t.length <= 16 && !/[他她]/.test(t)) return ''     // 短行且不是第三人称叙述，按对话算
    if (/[说问道答][，。]/.test(t) && t.length <= 40) return ""
    if (t.length <= 12 && !/(走|站|坐|拿|说|看|听|敲|放|推|抬)/.test(t)) return ''
    return t
  }).filter(Boolean).join('\n')
  const r2 = 判方言(叙述)
  if (r2.方言 && r2.分[r2.方言] >= 3) console.log(`  叙述里出现${r2.方言}方言 ${r2.分[r2.方言]} 处——方言只用在对话`)
} catch {}

// 修辞比例：七成该是消极修辞（平铺），手法是调味
try {
  const 段们 = 正文.split(/\n/).filter(x => x.trim().length > 10)
  if (段们.length >= 5) {
    let 平 = 0, 有手法 = 0
    for (const d of 段们) {
      const r = 主导手法(d, 1)
      if (!r) continue
      const 顶 = r.主导[0]
      if (顶 && 顶.强度 >= 0.15) 有手法++; else 平++
    }
    const 比 = 有手法 / Math.max(1, 平 + 有手法)
    if (比 > 0.6) console.log(`  手法比例 ${(比*100).toFixed(0)}%——七成才该是消极修辞，你这里手法太密`)
  }
} catch {}

// 逻辑：结局依赖的物件有没有交代来源 / 三连排比
try {
  const 逻 = 查逻辑(正文)
  if (逻.length) { console.log('=== 逻辑 ==='); 逻.forEach(x => console.log('  ' + x)) }
} catch {}

// 查重：和前几章比
let 查重过 = true
try {
  const r = 查重(正文)
  console.log('=== 查重 ===')
  查重报告(r).forEach(x => console.log('  ' + x))
  if (r.重复) {
    const 严重 = r.重复.filter(x => x.型 === '整句' || (x.型 === '片段' && x.次 >= 2))
    if (严重.length) 查重过 = false
  }
  const 复 = 查复读(正文)
  if (复.短句重.length) console.log('  短句重复：' + 复.短句重.map(([s, c]) => s + '×' + c).join('  '))
  if (复.搭配重.length) console.log('  固定搭配：' + 复.搭配重.slice(0, 8).map(([s, c]) => s + '×' + c).join('  '))
  const 位 = 查位置(正文)
  if (位.length) console.log('  位置复用：' + 位.map(([k, c]) => k + '×' + c).join('  '))
} catch {}

// 写后核查：初稿里出现了什么，就查什么。没搜过 = 不算完成。
let 没搜过 = []
try {
  const 核 = 核查清单(正文)
  console.log('=== 写后核查 ===')
  核.指令.forEach(x => console.log('  ' + x))
  没搜过 = 核.待查
} catch {}

console.log('=== 结论 ===')
const 通过 = m && 偏.length === 0 && 语.错误.length === 0 && 没搜过.length === 0 && !手法偏 && 查重过
if (手法偏) console.log('  ✗ 手法偏了')
if (!查重过) console.log('  ✗ 查重有重复')
if (没搜过.length) console.log(`  ✗ 这些还没搜过：${没搜过.join(' ')}`)
console.log(通过 ? '  ✓ 全过，可以交' : '  ✗ 还有问题，改完再跑')
