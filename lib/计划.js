// 写作处方：把框架的 10 个节点压成 5 条可执行指令
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const 目录 = join(dirname(fileURLToPath(import.meta.url)), '数据')
const 读JSON = n => JSON.parse(readFileSync(join(目录, n), 'utf8'))
import { 骨架 } from './骨架.js'
import { 推演, 定位, 段向量 } from './推演.js'
import { 判雾窗口 } from './雾判.js'
import { 判场景类型, 取节奏 } from './场景类型.js'
import { 建事实, 算强度, 推事实 } from './信息层.js'
import { 教学块 } from './教.js'
import { 搜指令去重 } from './搜.js'
import { 规则人数, 占位在场 } from './人数.js'
import { 题材资料 } from './题材.js'
import { 建人设, 表达力 } from './人物.js'
import { 关系, 关系文档 } from './关系.js'
import { 语域, 方言密度 } from './方言.js'
import { 意图 } from './接入.js'
import { 推边界 } from './边界2.js'
import { 判句, 上下文约束 } from './句法.js'

let C = null
let 节奏表 = {}
try { 节奏表 = JSON.parse(readFileSync(join(目录, '语境语文.json'), 'utf8')) } catch {}
function 载() {
  if (C) return C
  C = {
    甲: 读JSON('甲_权重表.json'),
    乙: 读JSON('乙_用法库.json'),
    做法: 读JSON('做法.json'),
    情境: 读JSON('情境.json'),
    语境: 读JSON('语境.json'),
  }
  return C
}

const 语境名 = ['独处', '亲密', '利益', '权力', '日常', '危机']

export function 计划(选项 = {}) {
  const c = 载()
  const 素材 = 选项.素材 || ''
  const 人物 = 选项.人物 || []
  const 字 = 选项.字 || 400

  // 1 情境 → 目标情感
  let 目标 = [], 调色 = [], 置信 = null, 说明 = null, 意图缓存 = null
  if (素材) {
    const r = 意图(素材)
    意图缓存 = r
    目标 = (r.目标 || []).slice(0, 3).map(x => x.名)
    调色 = 目标.length ? (r.调色板[目标[0]] || []).slice(0, 6) : []
    置信 = r.置信; 说明 = r.说明
  }

  // 2 边界
  let 边 = null
  if (素材) 边 = 推边界(素材)

  // 3 人物性格 + 做法
  const 人 = []
  for (const 名 of 人物) {
    const 性 = c.甲.性格 ? Object.entries(c.甲.性格)
      .filter(([k]) => k.includes(名) || 名.includes(k)).slice(0, 2) : []
    for (const [性名, v] of 性) {
      人.push({
        人物: 名, 性格: 性名, 强度: v.强度,
        做法: (c.做法[性名] || []).slice(0, 8),
        手法: c.甲['性格→手法']?.[性名] || null,
      })
    }
  }

  // 4 场景 → 手法倾向
  const 场景 = {}
  if (素材) {
    const r = 意图(素材)
    const 情 = r.情境?.[0]
    const 富 = c.乙['手法用法']?.富集 || c.乙['手法语境占比']
    if (情) 场景.情境 = 情
  }

  // 5 节奏：按素材所属语境采
  let 位 = null
  if (素材) { try { 位 = 定位(素材) } catch (e) {} }
  // 人物：没给名字但有他/她，就造占位人物（甲乙丙），关系照样能建
  if ((!人物 || !人物.length) && 素材) {
    const 数 = 规则人数(素材).人数
    if (数 >= 2) {
      const 占 = ['甲', '乙', '丙', '丁', '戊'].slice(0, Math.min(数, 5))
      人物.push(...占)
    }
  }
  // 在场者：优先用真实人物名，没有才用占位名
  if (!选项.在场 || !选项.在场.length) {
    try {
      if (人物 && 人物.length) {
        // 有真名就用真名，事实才匹配得上
        选项 = { ...选项, 在场: [...人物], 人数依据: '来自人物列表' }
      } else {
        const 测 = 规则人数(选项.素材 || '')
        选项 = { ...选项, 在场: 占位在场(测.人数), 人数依据: 测.依据 }
      }
    } catch {}
  }
  // 事实：没给就从素材自动推（不准让人手填）
  if ((!选项.事实 || !选项.事实.length) && 素材 && 选项.在场 && 选项.在场.length) {
    try {
      const 推 = 推事实(素材, 选项.在场)
      if (推.length) 选项 = { ...选项, 事实: 推, 事实来源: '素材自动推' }
    } catch {}
  }
  // 场景类型：由信息结构定（在场者 × 谁知道什么）
  // 判场景类型需要两个前提，缺一个就不判（不猜）
  //   在场 ≥2 人：沉默的人也要算进去，只抽“说过话的”会漏
  //   事实 ≥1 条：没有信息差就判不出对峙/机锋/权力/推进
  let 场型 = null, 节奏 = null, 场型缺 = []
  // 独处只需要 1 人；没有事实也能判独处/日常，判不出对峙/机锋/权力/推进
  if (!选项.在场 || !选项.在场.length) 场型缺.push('在场者（含不说话的）')
  if (!场型缺.length) {
    try {
      const 事实们 = (选项.事实 || []).map(([名, 持, 逆]) => 建事实(名, 持, 逆))
      场型 = 判场景类型(事实们, 选项.在场, 选项.情感 || {})
      节奏 = 取节奏(场型.型)
    } catch (e) { 场型缺.push('判定出错：' + e.message) }
  }
  // 题材：先判，再取签名
  let 题材 = null
  if (素材) { try { 题材 = 题材资料(素材) } catch (e) {} }

  // 强度：从信息层推（信息差 × 不可逆 × 在乎 × 人数），不设外部条件
  let 强度 = null
  if (选项.在场 && 选项.在场.length) {
    try {
      const 事实们 = (选项.事实 || []).map(x => 建事实(x[0], x[1], x[2]))
      强度 = 算强度(事实们, 选项.在场, { 在乎: 选项.在乎 })
    } catch (e) {}
  }
  // 场景通过雾判断：入点云取邻居的真实长度
  let 雾 = null
  if (素材) { try { const v = 段向量(素材); if (v) 雾 = 判雾窗口(素材) } catch (e) {} }
  // 用雾给的倍数校正骨架
  // 有场景类型就只用它；没有才用雾的倍数（避免双重缩放）
  // 强度 > 场景类型 > 雾倍数
  const 骨 = 强度
    ? 骨架({ 字, 强度: 强度.强度 })
    : 场型 && 节奏
    ? 骨架({ 字, 语境: 节奏.语境 })
    : 骨架({ 字, 语境: 选项.语境, 句比: 雾?.句比, 段比: 雾?.段比 })

  // 推演链：从最低维一路推到手法的过程
  let 推 = ''
  if (素材) { try { 推 = 推演(素材) } catch (e) {} }

  // 人物详情：从性格→手法推表达力通道
  const 已用 = new Set()
  const 人物详情 = (人物 || []).filter(名 => {
    if (已用.has(名)) return false
    已用.add(名); return true
  }).map(名 => {
    const 性 = Object.entries(c.甲.性格 || {})
      .filter(([k]) => k === 名 || k.includes(名) || 名.includes(k))
      .slice(0, 1)
    const 手法们 = 性.map(([k]) => Object.keys(c.甲['性格→手法']?.[k] || {})).flat()
    // 优先用维度本身算表达力（隐忍是维度，它的通道天然窄）
    let 表 = null, 动作 = []
    try {
      const 维们 = (c.甲.维度 || {})
      const 命中 = Object.keys(维们).filter(k => k.includes(名) || 名.includes(k))
      if (命中.length) {
        const w = {}; 命中.slice(0, 3).forEach(k => w[k] = 1)
        const r = 建人设(w)
        if (r) { 表 = 表达力(r.语义); 动作 = r.动作 || [] }
      }
    } catch {}
    if (!表) {
      const 宽 = ['反讽','排比','夸张','双关','设问','反问']
      const 窄 = ['白描','克制','留白','顶真']
      const 宽数 = 手法们.filter(x => 宽.includes(x)).length
      const 窄数 = 手法们.filter(x => 窄.includes(x)).length
      const 档 = 宽数 >= 2 ? '强' : 窄数 >= 1 ? '弱' : '中'
      表 = { 比: 档 === '强' ? 0.6 : 档 === '弱' ? 0.37 : 0.46, 档 }
    }
    // 表达弱的人用不了夸张/反讽，强制收到窄通道
    const 可用 = 表.档 === '弱' ? ['白描', '克制', '留白', '神态']
      : 表.档 === '中' ? ['平铺', '设问', '悬念', '对比']
      : 手法们.length ? 手法们 : ['反讽', '设问', '双关']
    return { 名, 性格: 性.map(([k]) => k), 手法: 可用, 表达力: 表, 动作 }
  })

  // 句法约束：每句话有自己的语法，手法管；什么人干什么事、什么场景写什么景，连上下文
  let 句法 = null
  if (素材) {
    try {
      const 句们 = 素材.split(/[。！？\n]+/).filter(x => x.trim()).map(x => 判句(x))
      句法 = 上下文约束(场型?.型 || '日常', 句们, 选项.在场 || [])
      句法.手法处境 = 意图缓存?.手法处境 || []
    } catch {}
  }
  // 关系表：≥2 人才生成（单人不做，省上下文）
  let 关系们 = [], 关系表 = ''
  if (人物.length >= 2) {
    try {
      const 卡 = 选项.人物卡 || []
      const 找卡 = (名) => 卡.find(x => x.名 === 名) || { 名 }
      for (let i = 0; i < 人物.length; i++) {
        for (let j = 0; j < 人物.length; j++) {
          if (i === j) continue
          const a = 找卡(人物[i]), b = 找卡(人物[j])
          const 类型 = 选项.关系类型?.[`${人物[i]}-${人物[j]}`] || 选项.关系类型?.默认 || '朋友'
          // 方向：长辈关系里，年长的那个是长辈
          const 长辈型 = ['父子', '母子', '父女', '母女', '师生', '主仆'].includes(类型)
          const 我是长辈 = 长辈型 && (a.年龄 || 0) > (b.年龄 || 0)
          关系们.push(关系(a, b, 类型, { 我是长辈 }))
        }
      }
      关系表 = 关系文档(人物.map(x => 找卡(x)), 关系们)
    } catch (e) {}
  }

  // 方言浓度：有籍贯才算
  const 方言们 = []
  if (人物.length >= 1 && 选项.人物卡) {
    const 找卡 = (名) => 选项.人物卡.find(x => x.名 === 名) || { 名 }
    for (const 名 of 人物) {
      const a = 找卡(名)
      if (!a.籍贯) continue
      for (const 另 of 人物) {
        if (另 === 名) continue
        const b = 找卡(另)
        const r = 语域(a, { 籍贯: b.籍贯, 关系: 选项.关系类型?.[`${名}-${另}`] || '朋友' }, 选项.场合 || '日常')
        if (r.浓度 > 0) 方言们.push({ 从: 名, 到: 另, 档: r.档, 密度: 方言密度(r.浓度), 因为: r.因为 })
      }
    }
  }

  return { 素材, 目标, 调色, 置信, 说明, 边, 人, 场景, 推演: 推, 人物详情, 定位: 位, 雾, 场型, 场型缺, 强度, 题材, 关系们, 关系表, 句法, 事实: 选项.事实 || [], 事实来源: 选项.事实来源 || null, 方言们, 骨架: { 语境: 骨.语境, 段中位: 骨.段中位,
    P10: 骨.P10, P50: 骨.P50, P90: 骨.P90, 变异: 骨.变异, 段数: 骨.段数, 句数: 骨.句数,
  }, 段: 骨.段 }
}

export function 处方文本(计划结果) {
  const p = 计划结果
  const L = []
  // 第一条：先搜。搜过的不再搜。
  try {
    L.push(...搜指令去重(p.素材 || '', p.题材?.主, !!p.是续写))
  } catch {
    L.push('【第一步：联网搜资料 —— 不搜不许写】')
    L.push('  搜这篇小说的具体名词、道具、场景、人物关系')
  }
  L.push('')
  if (p.推演) { L.push('【推演】'); L.push(p.推演); L.push('') }
  if (p.场景?.情境) L.push(`情境：${p.场景.情境}`)
  if (p.目标.length) L.push(`目标情感：${p.目标.join(' / ')}${p.置信 === 'low' ? '（低置信）' : ''}`)
  if (p.说明) L.push(`  ⚠ ${p.说明}`)
  if (p.调色.length) L.push(`调色板：${p.调色.join(' ')}`)
  if (p.边) {
    L.push(`说话：${p.边.说过话.join('、') || '无'}`)
    if (p.边.明确沉默.length) L.push(`沉默：${p.边.明确沉默.join('、')}（不许开口）`)
  }
  for (const 个 of p.人) {
    const 法 = 个.手法 ? Object.entries(个.手法).filter(([,v]) => v > 0).map(([k]) => k).join('+') : '平铺'
    L.push(`人物 ${个.人物}：性格 ${个.性格}（强度 ${个.强度}）`)
    L.push(`  做法：${个.做法.join(' ')}`)
    L.push(`  手法：${法}`)
  }
  if (p.强度) {
    L.push(`强度 ${p.强度.强度}（${p.强度.分解 ? '信息差 '+p.强度.分解.信息差+'，不可逆 '+p.强度.分解.不可逆+'，在乎 '+p.强度.分解.在乎+'，在场 '+p.强度.分解.在场 : ''}）`)
    if (p.事实 && p.事实.length) {
      L.push(`事实（${p.事实来源 || '给定'}）：` + p.事实.map(x => `${x[0]}——${(x[1] || []).join('/')}知道${x[2] ? '（不可逆）' : ''}`).join('；'))
    }
  }
  if (p.场型) {
    L.push(`场景类型：${p.场型.型}`)
    L.push(`  依据：${p.场型.依据}`)
  } else if (p.场型缺 && p.场型缺.length) {
    L.push(`场景类型：未判（缺 ${p.场型缺.join('、')}）`)
  }
  if (p.雾) {
    L.push(`雾判：这段落在点云里，最近 200 段的真实节奏`)
    L.push(`  句均 ${p.雾.句均}（${p.雾.句比}x 全局）  段中位 ${p.雾.段中位}（${p.雾.段比}x）  距 ${p.雾.最近距}`)
    L.push(`  窗口 ${p.雾.窗口数} 个，取中位`)
  }
  if (p.人物详情?.length) {
    L.push('')
    L.push('【怎么教这一场】')
    L.push(教学块(p))
  }
  L.push('')
  // 已经有强度或场景类型时，节奏表是冗余的（教学块已经给了具体数值）
  if (!p.强度 && !p.场型) {
    L.push(`节奏（按场景选，六种不同）`)
    for (const [名, v] of Object.entries(节奏表)) {
      L.push(`  ${名}  句P50 ${String(v.句长.P50).padStart(2)} P90 ${String(v.句长.P90).padStart(2)} 变异 ${v.句长.变异.toFixed(2)}  段中位 ${String(v.段长.P50).padStart(2)}`)
    }
  }
  L.push(`本次骨架（语境 ${p.骨架.语境}）：句 P50 ${p.骨架.P50} / P90 ${p.骨架.P90} / 变异 ${p.骨架.变异}，段中位 ${p.骨架.段中位}`)
  L.push(`长度：${p.骨架.段数} 段 / ${p.骨架.句数} 句`)
  // 方言：谁对谁说多浓
  if (p.方言们 && p.方言们.length) {
    L.push('')
    L.push('【方言 —— 只用在对话，叙述永远普通话】')
    for (const d of p.方言们) L.push(`  ${d.从}→${d.到}  ${d.档}  每百字 ${d.密度} 个特征词`)
  }
  // 多人物场景：把关系表放进处方，写完按它检查称谓
  if (p.句法) {
    L.push(`句法：${p.句法.说明}`)
    L.push(`  句型分布：${Object.entries(p.句法.句型分布).map(([k,v])=>k+'×'+v).join(' ')}`)
    if (p.句法.手法处境?.length) L.push(`  句子处境（归手法）：${p.句法.手法处境.join(' / ')}`)
  }
  if (p.关系表 && p.关系们 && p.关系们.length) {
    L.push('')
    L.push('【人物关系 —— 对话称谓照这个，别一律「你」】')
    for (const r of p.关系们) {
      const 权 = r.权力差 > 0 ? '他压我' : r.权力差 < 0 ? '我压他' : '平'
      L.push(`  ${r.从}→${r.到}（${r.类型}）叫「${r.我叫他}」 ${权} ${r.亲疏 >= 1 ? '亲' : r.亲疏 < 0.3 ? '远' : '一般'}`)
    }
  }
  L.push('')
  L.push('【写完必跑 —— 不跑不算交】')
  L.push(`  node 检.js "<正文>" --素材 "<原文>" --强度 ${p.强度 ? p.强度.强度 : '按上面'}`)
  L.push('  四项全过才算写完：指标偏离 0 / 语文错误 0 / 手法对齐 / 查重无重复')
  L.push('  最后一段「写后核查」会列出初稿里的具体东西，逐个搜，搜完 node 搜.js 记 <词>')
  return L.join('\n')
}
