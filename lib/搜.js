// 搜：每次动笔前要搜什么
// 不是搜题材概括，是搜这篇小说里出现的具体东西
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const 目录 = join(dirname(fileURLToPath(import.meta.url)), '数据')
const 读 = n => JSON.parse(readFileSync(join(目录, n), 'utf8'))
const 读库 = n => JSON.parse(readFileSync(join(目录, '..', n), 'utf8'))

let P = null
function 词性() {
  if (!P) {
    const p = 读库('pos.json')
    const 序 = new Map()
    读('词表.json').forEach((w, i) => 序.set(w, i))
    P = { 名: p.posNames, 词: p.words, 序 }
  }
  return P
}
// 只留词表前 5 万的词（常见词），挡掉「根红」这种切错的碎片
const 常见上限 = 80000

// 从素材里抽具体名词（要搜的东西）
const 泛词 = new Set(['时候','现在','什么','自己','东西','事情','地方','问题','办法','样子','感觉',
  '眼睛','脸上','心里','身上','手里','声音','意思','关系','状态','情况','时间','世界','大家','他们',
  '我们','你们','一个','这个','那个','没有','可以','就是','还是','已经','因为','所以','但是',
  '商量','有点','出口','口子','道口','意思','办法','主意','想法','心思','消息','道理','规矩','毛病','脾气','本事','样子','情况','关系','问题','地方','时候','机会','感觉','精神','力气','工夫','事儿','一下子','一会儿','一点','一下',
  '见面','低头','抬头','点头','摇头','转身','回头','伸手','开口','沉默','肩膀','脖子','眼睛','眼神','目光','视线','脸色','表情','呼吸','心跳','脚步','声音','气息','影子','头发','耳朵','鼻子','牙齿','手指','胳膊','膝盖','胸口','手','脚','脸','头','背','腰','腿','嘴','眼',
  '店里','屋里','家里','心里','会儿','外面','里面','上面','下面','中间','旁边','对面','后面','前面','时候','地方','到处','处处','那里','这里','哪儿'])

export function 搜词(文本) { return 搜什么(文本).map(x => x.词) }
export function 搜什么(文本) {
  const { 名, 词, 序 } = 词性()
  const 见 = new Set(), 出 = []
  let i = 0
  while (i < 文本.length) {
    let hit = false
    for (let L = Math.min(4, 文本.length - i); L >= 1; L--) {
      const w = 文本.slice(i, i + L)
      const t = 词[w]
      const 排 = 序.get(w)
      // 单字词（鞋/门/碗/伞）不在词性表里，用实物单字白名单
      const 实物单字 = new Set('鞋门碗伞桌椅床窗墙刀枪车船包箱盒杯瓶纸笔书灯镜钟表桶盆勺筷锅壶线针布衣帽袜绳钉锤剪板砖棍棒管袋柜架梯锁镐铲锯凿刷帚'.split(''))
      const 实物词 = new Set(['钥匙','手机','照片','信件','信封','口袋','抽屉','扳手','钳子','螺丝','鞋钉','鞋掌','锥子','胶布','围巾','手套'])
      const 是实词 = w.length === 1 ? 实物单字.has(w) : (实物词.has(w) || (词[w] != null && /^(n|nr|ns|nt|nz|vn)$/.test(名[词[w]]) && !泛词.has(w)))
      const 过 = 是实词 && 序.get(w) != null && 序.get(w) < 常见上限
      if (过 && !泛词.has(w) && !见.has(w)) {
        见.add(w); 出.push(w); i += L; hit = true; break
      }
    }
    if (!hit) i++
  }
  // 每样东西配一个能搜出东西的问法
  const 配问 = w => {
    if (/鞋|衣|帽|袜|包|箱|盒|杯|瓶|锅|壶|碗|盆|勺|筷|刀|枪|锤|剪|钳|扳手|螺丝|绳|钉|布|线|针|纸|笔/.test(w))
      return `搜「${w} 怎么用 什么材料」`
    if (/街|巷|铺|店|屋|房|院|楼|城|村|镇|厂|校|医/.test(w))
      return `搜「${w} 是什么样 里面有什么」`
    if (/空气|味道|声音|气味/.test(w))
      return `搜「${w} 怎么描写 有哪些词」`
    return `搜「${w} 是什么 怎么用」`
  }
  // 单字补成词再搜（桌 → 桌子），否则搜不出东西
  const 补 = { 桌:'桌子', 椅:'椅子', 床:'床', 窗:'窗户', 墙:'墙', 门:'门', 碗:'碗', 鞋:'鞋',
               绳:'绳子', 灯:'灯', 镜:'镜子', 钟:'钟', 表:'表', 桶:'桶', 盆:'盆',
               勺:'勺子', 筷:'筷子', 锅:'锅', 壶:'壶', 线:'线', 针:'针', 布:'布',
               钉:'钉子', 锤:'锤子', 剪:'剪子', 板:'板子', 砖:'砖', 袋:'袋子',
               柜:'柜子', 架:'架子', 梯:'梯子', 锁:'锁', 包:'包', 箱:'箱子', 盒:'盒子' }
  // 去掉称谓/虚指（「儿子」不是要搜的东西）
  const 非物 = new Set(['儿子','女儿','孩子','老头','老太太','女人','男人','父亲','母亲',
    '爹','妈','爸','哥','姐','弟','妹','孙子','老板','客人','人家','他们','我们','自己'])
  const 去称 = 全们0 => 全们0
  // 去重 + 去掉被更长词包含的碎片（「瓜娃子」在就别留「娃子」）
  const 全们 = [...new Set(出.map(w => 补[w] || w))]
    .filter(w => !['儿子','女儿','孩子','老头','老太太','女人','男人','父亲','母亲','爹','妈','爸','哥','姐','弟','妹','孙子','老板','客人','人家','他们','我们','自己'].includes(w))
  const 净 = 全们.filter(a => !全们.some(b => b !== a && b.includes(a)))
  return 净.slice(0, 8).map(w => ({ 词: w, 问: 配问(w) }))
}

// 生成搜索指令
export function 搜指令(文本, 题材名, 是续写 = false) {
  const 词们 = 搜什么(文本)
  const L = ['【第一步：联网搜资料 —— 不搜不许写】']
  if (是续写) {
    L.push('  这是续写，先搜已有内容里出现的具体东西，保证前后一致：')
    const 名们 = 词们.map(x => typeof x === 'string' ? x : x.词)
    if (名们.length) L.push(`  这篇里出现的具体名词：${名们.join(' ')}`)
    L.push(`  搜“${名们.slice(0, 3).join('、') || 题材名}”的细节：样子、怎么用、什么声音、什么味道`)
    L.push('  搜完对照已有正文，写的东西不能和前面矛盾。')
  } else {
    if (题材名) L.push(`  搜“${题材名}”的具体名词、道具、场景、人物关系`)
    if (词们.length) {
      const 要搜的 = 词们.filter(x => 要搜(typeof x === 'string' ? x : x.词).搜)
      const 不搜的 = 词们.filter(x => !要搜(typeof x === 'string' ? x : x.词).搜)
      if (要搜的.length) {
        L.push('  这篇要出现的具体东西，逐条搜：')
        for (const x of 要搜的) L.push(`    ${typeof x === 'string' ? '搜「' + x + '」' : x.问}`)
      }
      if (不搜的.length) L.push(`  不用搜（语料已覆盖）：${不搜的.map(x => typeof x === 'string' ? x : x.词).join(' ')}`)
    }
    L.push('  搜 3–5 条。语料只给“这类小说常用什么词”，给不了“这个东西怎么用”。')
  }
  const 需记 = 没搜.filter(x => 要搜(typeof x === 'string' ? x : x.词).搜)
  if (需记.length) {
    L.push('')
    L.push(`  搜完执行：node 搜.js 记 ${需记.map(x => typeof x === 'string' ? x : x.词).join(' ')}`)
  }
  return L
}

// ── 搜索台账：搜过的不再搜 ──
import { writeFileSync } from 'node:fs'
const 台账路径 = join(目录, '搜索台账.json')

function 读台账() {
  try { return JSON.parse(readFileSync(台账路径, 'utf8')) } catch { return { 条: [] } }
}
function 写台账(t) {
  try { writeFileSync(台账路径, JSON.stringify(t, null, 1)) } catch {}
}

// 记一次搜索（AI 搜完之后调）
export function 记搜过(词们, 会话 = '') {
  const t = 读台账()
  const 时 = Date.now()
  for (const w of 词们) t.条.push({ 词: w, 时, 会话 })
  // 只留最近 500 条
  t.条 = t.条.slice(-500)
  写台账(t)
  return { 记了: 词们.length, 台账总数: t.条.length }
}

// 查哪些已经搜过
export function 搜过(词们) {
  const t = 读台账()
  const 已 = new Set(t.条.map(x => x.词))
  return { 已搜: 词们.filter(w => 已.has(w)), 没搜: 词们.filter(w => !已.has(w)) }
}

// 带台账的搜索指令：只让搜没搜过的
export function 搜指令去重(文本, 题材名, 是续写 = false) {
  const 词们 = 搜什么(文本)
  const { 已搜, 没搜 } = 搜过(词们)
  const L = ['【第一步：联网搜资料 —— 不搜不许写】']
  L.push('  （写完检.js 会查台账。没记账 = 不算完成。）')

  if (!没搜.length && 词们.length) {
    L.push(`  这篇的具体名词都搜过了（${已搜.join(' ')}），不用重复搜。`)
    L.push('  直接用上次搜到的细节写。')
    return L
  }

  if (是续写) {
    L.push('  这是续写，先搜已有内容里还没搜过的具体东西：')
    if (没搜.length) L.push(`  要搜：${没搜.join(' ')}`)
    if (已搜.length) L.push(`  已经搜过、不要再搜：${已搜.join(' ')}`)
    L.push('  搜完对照已有正文，写的东西不能和前面矛盾。')
  } else {
    if (题材名) L.push(`  搜“${题材名}”的具体名词、道具、场景、人物关系`)
    if (没搜.length) {
      const 该搜 = 没搜.filter(x => 要搜(typeof x === 'string' ? x : x.词).搜)
      const 不搜 = 没搜.filter(x => !要搜(typeof x === 'string' ? x : x.词).搜)
      if (该搜.length) {
        L.push('  这篇要出现的具体东西，逐条搜：')
        for (const x of 该搜) L.push(`    ${typeof x === 'string' ? '搜「' + x + '」' : x.问}`)
      }
      if (不搜.length) L.push(`  不用搜（语料已覆盖）：${不搜.map(x => typeof x === 'string' ? x : x.词).join(' ')}`)
    }
    if (已搜.length) L.push(`  已经搜过、不要再搜：${已搜.join(' ')}`)
    L.push('  搜 3–5 条。语料只给“这类小说常用什么词”，给不了“这个东西怎么用”。')
  }
  const 需记 = 没搜.filter(x => 要搜(typeof x === 'string' ? x : x.词).搜)
  if (需记.length) {
    L.push('')
    L.push(`  搜完执行：node 搜.js 记 ${需记.map(x => typeof x === 'string' ? x : x.词).join(' ')}`)
  }
  return L
}

// ── 写后核查：初稿里出现了什么，就查什么 ──
// 数据库绝对支撑不了写小说。写完必须回头查初稿里的每个具体东西。
export function 核查清单(初稿) {
  // 和写前指令同一口径：日常器物（语料覆盖）不用搜，只查需要搜的
  const 词们 = 搜词(初稿).filter(w => 要搜(w).搜)
  const { 已搜, 没搜 } = 搜过(词们)
  return {
    全部: 词们,
    已查: 已搜,
    待查: 没搜,
    指令: 没搜.length
      ? [
          '【写完了，回头查初稿】',
          `  初稿里出现了这些具体东西：${没搜.join(' ')}`,
          '  一个一个查：长什么样、怎么用、什么声音、什么味道、在哪儿',
          '  查完对一遍：写错了就改，写对了才留着',
          '  （数据库只给词，给不了细节。这些必须搜。）',
        ]
      : [
          '【写完了，回头查初稿】',
          `  初稿里的具体东西都查过了（${已搜.join(' ')}），对一遍用法就行。`,
        ],
  }
}

// ── 命令行：让 AI 能记、能查 ──
if (process.argv[1] && process.argv[1].endsWith('搜.js')) {
  const [动作, ...参数] = process.argv.slice(2)
  if (动作 === '记') {
    console.log(JSON.stringify(记搜过(参数), null, 1))
  } else if (动作 === '查') {
    const 文 = 参数.join(' ')
    const r = 核查清单(文)
    console.log(JSON.stringify({ 全部: r.全部, 已查: r.已查, 待查: r.待查 }, null, 1))
  } else {
    console.log('用法:')
    console.log('  node 搜.js 查 "<正文>"        看还有哪些没搜')
    console.log('  node 搜.js 记 词1 词2 词3      记下搜过的')
  }
}

// 数据覆盖判断：我们的语料覆盖了什么，就不搜
// 覆盖的：情感、节奏、手法、方言、称谓、日常器物、通用感官
// 没覆盖的：专业操作、行业术语、地区风貌、具体器物构造
const 日常 = new Set(['桌','桌子','椅','椅子','门','窗','床','碗','筷','杯','水杯','钥匙','包','箱子','盒','袋','纸','衣','衣服','鞋','帽','书','笔','灯','车','路','街','门','墙','地','土','树','花','草','天空','太阳','月亮','风','雨','雪','空气','味道','声音','光','影子','手','脸','眼','嘴','头发','肩膀','背','腿','脚','卷帘','卷帘门','门缝'])

// 需要外部知识的：专业器物、工具、行当
const 专业 = ['锥','锥子','冲子','鞋钉','锤','扳手','钳','焊','锯','刨','凿','针','线','胶','漆','尺','称','秤','刀','枪','药','针管','纱布','酒','烟']

export function 要搜(w) {
  if (日常.has(w)) return { 搜: false, 因为: '日常器物，语料覆盖' }
  if (专业.some(k => w.includes(k))) return { 搜: true, 因为: '专业器物/操作，语料没有' }
  // 其余按长度：两字以上的具体名词才值得搜
  if (w.length >= 2) return { 搜: true, 因为: '具体名词，查它是什么样' }
  return { 搜: false, 因为: '单字泛词，搜了没用' }
}
