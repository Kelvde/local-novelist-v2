// 逻辑缺口：结局依赖的物件，前面有没有交代来源
const 具体词 = /^[一-龥]{1,3}$/
const 来源词 = ['从','给','拿','买','捡','收','递','留','借','送','包','装','托','还','换','带','带回来','捡的','给的','买的','留下的','寄']

import { 搜词 } from './搜.js'
// 抽具体名词：直接用 搜.js 的词性抽取（最长匹配，不会把「鞋」切碎）
function 物件们(文本) {
  const 计 = new Map()
  for (const w of 搜词(文本)) 计.set(w, (文本.split(w).length - 1))
  return [...计.entries()].filter(([, c]) => c >= 3).sort((a, b) => b[1] - a[1]).map(([w]) => w)
}

// 检查：这个物件第一次出现时，附近有没有"来源"
export function 查逻辑(文本) {
  const 出 = []
  const 段们 = 文本.split('\n').filter(s => s.trim())
  const 全文 = 段们.join('\n')
  const 物 = 物件们(全文).slice(0, 8)
  for (const w of 物) {
    const 首次 = 全文.indexOf(w)
    const 附近 = 全文.slice(Math.max(0, 首次 - 60), Math.min(全文.length, 首次 + 80))
    const 有源 = 来源词.some(k => 附近.includes(k))
    // 结尾是否还依赖它
    const 尾 = 全文.slice(-200)
    const 结尾依赖 = 尾.includes(w)
    if (结尾依赖) 出.push(`「${w}」撑着结尾——自查：它怎么到这个人物手里的，写了吗`)
  }
  // 排比：必须相邻、提挈语相同、结构相似
  // 之前的版本只数「开头两个字相同」→ 把「她把…」三句当成排比，7 章真实文本误报几十条
  const 排比 = (() => {
    const 出2 = []
    const 公共前缀 = (a, b, c) => {
      let n = 0
      while (n < a.length && n < b.length && n < c.length && a[n] === b[n] && a[n] === c[n]) n++
      return a.slice(0, n)
    }
    const 句们 = 全文.split(/[。！？\n]+/).map(s => s.trim()).filter(Boolean)
    for (const 句 of 句们) {
      const 段 = 句.split(/[，；]/).map(x => x.trim()).filter(x => x.length >= 2)
      if (段.length < 3) continue
      for (let i = 0; i + 2 < 段.length; i++) {
        const 提 = 公共前缀(段[i], 段[i + 1], 段[i + 2])
        if (提.length < 2) continue
        const 尾 = [段[i], 段[i + 1], 段[i + 2]].map(x => x.slice(提.length))
        const 重字 = [...new Set([...尾[0]].filter(c => 尾[1].includes(c) && 尾[2].includes(c) && !'的了是在和就都也还只那这个一不有'.includes(c)))].length
        if (重字 >= 2) 出2.push(`三连排比：「${提}」起头连三句，且三项在同一个意思上打转——删一项或改成两项`)
        else 出2.push(`三项排比：「${提}」起头正好三项（排比的定义下限），确认每项都在推进`)
        i += 2
      }
    }
    // 跨句：相邻三句同一提挈语（≥3 字，避免「她把」这种主语；2 字白名单放行）
    const 提挈语 = new Set(['还是', '又是', '不是', '就是', '只是', '就像', '仿佛', '好像',
      '难道', '莫非', '没有', '不曾', '不再', '仍然', '依然', '依旧', '永远', '从来', '一边', '一面'])
    for (let i = 0; i + 2 < 句们.length; i++) {
      const 提 = 公共前缀(句们[i], 句们[i + 1], 句们[i + 2])
      if (提.length >= 3 || 提挈语.has(提)) {
        const 尾 = [句们[i], 句们[i + 1], 句们[i + 2]].map(x => x.slice(提.length))
        const 重字 = [...new Set([...尾[0]].filter(c => 尾[1].includes(c) && 尾[2].includes(c) && !'的了是在和就都也还只那这个一不有'.includes(c)))].length
        if (重字 >= 2) 出2.push(`三连排比：「${提}」起头连三句，且三项在同一个意思上打转——删一项或改成两项`)
        else 出2.push(`三项排比：「${提}」起头正好三项（排比的定义下限），确认每项都在推进`)
        i += 2
      }
    }
    return 出2
  })()
  出.push(...排比)

  // 巧合密度：一个故事超过两处「恰好」就开始假
  const 巧 = (全文.match(/恰好|正好|碰巧|恰巧|刚好|不巧/g) || []).length
  const 千字 = 巧 / (全文.replace(/\s/g, '').length / 1000)
  if (巧 >= 3) 出.push(`巧合 ${巧} 处（每千字 ${千字.toFixed(1)}）——超过两处就开始假，考虑改成有人推动`)
  else if (千字 > 4) 出.push(`巧合密度 ${千字.toFixed(1)}/千字，偏高`)

  // 埋了没回收：出现 1–2 次的具体物件，全书没用第二次就消失
  for (const w of 物件们(全文).slice(0, 12)) {
    const 次 = 全文.split(w).length - 1
    const 首 = 全文.indexOf(w), 末 = 全文.lastIndexOf(w)
    if (次 <= 2 && 首 < 全文.length * 0.5 && 首 >= 0) {
      const 后段 = 全文.slice(首 + w.length)
      if (!后段.includes(w)) 出.push(`「${w}」提了就没下文——契诃夫之枪：挂了要发射，或者别挂`)
    }
  }

  // ── 三种「局部手法用成全篇习惯」的病 ──

  // 一、同一个收束动作反复用：「没有再问」「没接」「没说话」「就没问」
  // 第一次是手法，第三次就是作者的固定招式
  const 收束 = [
    ['没有再问', /没有?再问|没再问|就没问|没有问|没问出/],
    ['没接话',   /没接|没有接|没接话|没应|没有应|不接/],
    ['没说话',   /没说话|没有说话|沉默了一下|没吭声|不吭声/],
    ['看了一眼', /看了一眼|望了一眼|瞥了一眼|看了她一眼|看了他一眼/],
  ]
  for (const [名, re] of 收束) {
    // 逐行匹配：同一行出现两次只算一次
    const n = 全文.split(/\n/).filter(x => re.test(x)).length
    if (n >= 3) 出.push(`「${名}」用了 ${n} 次——第一次有效，第三次就是作者手法；至少留一次「问出口，答得不对」`)
  }
  // 综合：各种「不问/不接」加起来 ≥4 次，就算主角一直靠沉默压场
  // 「不问」类 2 次就报（用户原稿就是两处）；「没接/没说」类要 3 次——「老周没接这句」这种不是主角压场
  const 不问次 = (全文.match(/没(有)?(再)?问|不问|就没问/g) || []).length
  const 接说次 = (全文.match(/没(有)?(再)?(接|说|应|吭)|不(接|吭)|就没接/g) || []).length
  if (不问次 >= 2 || 不问次 + 接说次 >= 3) 出.push(`靠「主角不问/不接」压场 ${不问次 + 接说次} 次（其中不问 ${不问次} 次）——至少一次改成问出口，答非所问比不问更吓人`)

  // 二、时间/数字前后不一致：钟快了却说慢了，先卡在错字上
  const 时刻 = [...全文.matchAll(/([一二三四五六七八九十\d]{1,2})[:：]([一二三四五六七八九十\d]{1,2})/g)]
    .map(m => m[0]).filter((x, i, a) => a.indexOf(x) === i)
  if (时刻.length >= 2) {
    const 快慢 = /慢|快|早|迟|晚/.test(全文)
    if (快慢) 出.push(`文中出现 ${时刻.join(' / ')} 且提到快慢——算一遍账：哪个快、快多少，写清楚再让人物纠正`)
  }
  // 人物说「慢/快」但数字对不上
  if (/又慢了|慢了/.test(全文) && /(快|提前|早了)/.test(全文))
    出.push('先说「慢」后纠正「快」——读者会卡在慢/快上，漏掉真正不对的是那个时间')

  // 三、拖拉不均：同一件事用同一种句式重复三次以上，而别处很紧
  // 检查「还是X」「又是X」「又Y了一次」这类反复
  const 反复句 = (全文.match(/还是[一-龥]{1,8}[，。]/g) || []).length
     + (全文.match(/又是[一-龥]{1,8}[，。]/g) || []).length
  const 段长们 = 段们.map(x => x.length).filter(Boolean)
  if (反复句 >= 3 && 段长们.length >= 5) {
    const 均 = 段长们.reduce((a,b)=>a+b,0)/段长们.length
    const 方差 = 段长们.reduce((a,b)=>a+(b-均)**2,0)/段长们.length
    const 变异 = Math.sqrt(方差)/(均||1)
    if (变异 < 0.35) 出.push(`「还是/又是」起头 ${反复句} 次，且段长变异只有 ${变异.toFixed(2)}——拖拉要全篇一致，别只在这一处拖`)
  }

  return 出
}
