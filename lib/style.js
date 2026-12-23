// 中文写作指标：与训练端 fast_stat.py 同口径（按 。！？… 切句，按换行分段）
// 只用一次遍历 + 正则，输入 ≤ 20 万字也不会卡。

const SENT_END = /[。！？!?…]+/g
const DLG = /[“"“『]([^”"”』\n]{1,800})[”"”』]/g
const HZ = /[\u4e00-\u9fa5]/g

const AI_CONNECT = ['然而', '因此', '所以', '但是', '而且', '不仅', '总之', '总而言之',
  '首先', '其次', '最后', '与此同时', '值得一提的是', '毫无疑问', '事实上', '换言之',
  '换句话说', '由此可见', '综上所述', '此外', '不仅仅', '更重要的是', '值得注意的是',
  '综合来看', '不难看出']
const AI_MOOD = ['仿佛', '宛如', '犹如', '似乎', '不禁', '缓缓', '淡淡', '微微', '轻轻',
  '一丝', '一抹', '一股', '一阵', '一种', '某种', '深深地', '静静地', '嘴角', '眸光',
  '目光', '眼神', '气息', '气场', '心中', '心头', '内心', '涌起', '泛起', '震颤',
  '轰鸣', '璀璨', '深邃', '唯美', '岁月', '时光', '命运', '灵魂', '宿命', '永恒']
const CONCRETE = ['门', '窗', '桌', '椅', '碗', '筷', '灯', '烟', '酒', '茶', '雨', '雪',
  '风', '光', '影', '手', '脚', '眼', '嘴', '脸', '头发', '衣裳', '鞋', '路', '街',
  '墙', '床', '被', '锅', '刀', '钱', '信', '纸', '笔', '车', '船', '马', '狗', '猫']
const SENSORY = ['疼', '痛', '冷', '热', '烫', '凉', '硬', '软', '粗', '糙', '腥', '臭',
  '香', '甜', '苦', '涩', '麻', '痒', '沉', '重', '轻', '湿', '干']
const FILLER = ['其实', '反正', '就是', '然后', '你看', '得了', '可不是', '哪有', '说真的',
  '不知怎的', '管他', '算了', '要不', '得亏', '稀里糊涂', '谁知道', '也真是']
const SAY = ['说道', '说', '道', '问', '答', '回答', '嚷', '喊', '叫', '嘟囔', '嘀咕',
  '笑道', '冷笑', '喝道', '叹道', '骂道']

const countAll = (s, list) => list.reduce((n, w) => n + (s.split(w).length - 1), 0)

function pctOf(arr, p) {
  if (!arr.length) return 0
  const a = [...arr].sort((x, y) => x - y)
  const k = (a.length - 1) * p / 100
  const f = Math.floor(k), c = Math.ceil(k)
  return f === c ? a[f] : a[f] * (c - k) + a[c] * (k - f)
}

export function metrics(text) {
  const t = String(text || '').replace(/\r/g, '').replace(/\u3000/g, ' ')
  const chars = t.length
  if (chars < 40) return null

  const lens = []
  let last = 0
  SENT_END.lastIndex = 0
  let m
  while ((m = SENT_END.exec(t))) {
    const L = m.index + m[0].length - last
    if (L > 0) lens.push(L)
    last = m.index + m[0].length
  }
  if (last < chars) lens.push(chars - last)

  const paras = t.split('\n').map(s => s.trim()).filter(Boolean)
  const plens = paras.map(p => p.length)
  const dlgLens = []
  DLG.lastIndex = 0
  while ((m = DLG.exec(t))) dlgLens.push(m[1].length)
  const dlgChars = dlgLens.reduce((a, b) => a + b, 0)

  const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1)
  const sd = a => {
    const mu = mean(a)
    return Math.sqrt(mean(a.map(x => (x - mu) ** 2)))
  }
  const k = 1000 / chars

  const de = (t.split('的').length - 1) * k
  const le = (t.split('了').length - 1) * k
  const zhe = (t.split('着').length - 1) * k
  const particle = countAll(t, ['呢', '吧', '啊', '嘛', '呀', '哦']) * k
  const aa = (t.match(/([\u4e00-\u9fa5])\1/g) || []).length * k
  const comma = (t.split('，').length - 1) * k
  const stop = (t.split('。').length - 1) * k

  // 近距重复：同一个 2-gram 在 60 字内再次出现（真人会反复用同一个词）
  const seen = new Map()
  let rep = 0
  for (let i = 0; i < t.length - 1; i++) {
    const c = t[i]
    if (c < '\u4e00' || c > '\u9fa5') continue
    const g = c + t[i + 1]
    const last = seen.get(g)
    if (last !== undefined && i - last <= 60) rep++
    seen.set(g, i)
  }
  const filler = countAll(t, FILLER) * k
  let nosub = 0
  for (const m of t.matchAll(/[^。！？!?…\n]{1,10}[。！？!?…]/g)) {
    if (!/^(他|她|我|你|它|老|小|那|这)/.test(m[0])) nosub++
  }

  return {
    chars, sentN: lens.length, paraN: plens.length,
    nearRep: rep * k, fillerK: filler, nosubK: nosub * k,
    sentMean: mean(lens), sentSd: sd(lens),
    sentP10: pctOf(lens, 10), sentP50: pctOf(lens, 50), sentP90: pctOf(lens, 90),
    hesK: (countAll(t, ['好像','大概','似乎','可能','或许','说不定']) * k),
    revK: (() => {
      const ss = t.split(/[。！？…]/).map(x => x.trim()).filter(x => x.length > 4)
      if (ss.length < 5) return 0
      let r = 0
      for (let i = 1; i < ss.length; i++) {
        if (['但','可','却','倒','反而','其实','不过','然而','偏偏','哪里'].some(w => ss[i].startsWith(w))) r++
      }
      return r / t.length * 1000
    })(),
    restateK: (() => {
      const ss = t.split(/[。！？…]/).map(x => x.trim()).filter(x => x.length > 4)
      if (ss.length < 2) return 0
      let r = 0
      for (let i = 0; i < ss.length - 1; i++) {
        const a = ss[i], b = ss[i+1]
        if (b.length < a.length) {
          for (let j = 0; j + 4 <= a.length; j++) {
            if (b.includes(a.slice(j, j+4))) { r++; break }
          }
        }
      }
      return r / (ss.length - 1) * 100
    })(),
    fixK: (countAll(t, ['不是','我是说','或者说','不对','准确地说']) * k),
    repK: (() => {
      const ss = t.split(/[。！？…]/).map(x => x.trim()).filter(x => x.length > 6)
      let r = 0
      for (let i = 0; i < ss.length - 1; i++) {
        const a = ss[i], b = ss[i+1]
        for (let j = 0; j + 4 <= a.length; j++) {
          if (b.includes(a.slice(j, j+4))) { r++; break }
        }
      }
      return ss.length > 1 ? r / (ss.length - 1) * 100 : 0
    })(),
    burst: (sd(lens) - mean(lens)) / (sd(lens) + mean(lens) + 1e-9),
    shortRatio: lens.filter(x => x <= 8).length / (lens.length || 1),
    longRatio: lens.filter(x => x >= 40).length / (lens.length || 1),
    paraMean: mean(plens), paraSd: sd(plens),
    paraSingle: plens.filter(x => x < 40).length / (plens.length || 1),
    dlgRatio: dlgChars / chars,
    dlgLen: mean(dlgLens),
    aiK: countAll(t, AI_CONNECT) * k,
    moodK: countAll(t, AI_MOOD) * k,
    concreteK: countAll(t, CONCRETE) * k,
    sensoryK: countAll(t, SENSORY) * k,
    sayK: countAll(t, SAY) * k,
    deK: de, leK: le, zheK: zhe, particleK: particle,
    aaK: aa, commaK: comma, stopK: stop,
    dashK: (t.split('——').length - 1 + t.split('—').length - 1) * k,
    ellipK: (t.split('…').length - 1) * k,
    // 段落整齐度：太低=每段一样长（机器特征）
    paraEven: plens.length > 2 ? sd(plens) / (mean(plens) + 1e-9) : 0,
    hz: (t.match(HZ) || []).length,
  }
}

// 变量定义：kind = band 区间型 / cap 上限型 / floor 下限型
export const VARS = [
  { key: 'sentP10', label: '短句P10', kind: 'band', unit: '字' },
  { key: 'sentP50', label: '句子中位长', kind: 'band', unit: '字' },
  { key: 'hesK', label: '犹豫词', kind: 'band', unit: '/千字' },
  { key: 'fixK', label: '改口词', kind: 'band', unit: '/千字' },
  { key: 'revK', label: '句首转折', kind: 'band', unit: '/千字' },
  { key: 'restateK', label: '相邻句重述', kind: 'band', unit: '%' },
  { key: 'repK', label: '相邻句重复', kind: 'band', unit: '%' },
  { key: 'sentP90', label: '长句 P90', kind: 'band', unit: '字' },
  { key: 'shortRatio', label: '8字内短句', kind: 'band', unit: '成', scale: 100 },
  { key: 'longRatio', label: '40字以上长句', kind: 'band', unit: '成', scale: 100 },
  { key: 'paraSingle', label: '单句成段', kind: 'band', unit: '成', scale: 100 },
  { key: 'dlgRatio', label: '对话占比', kind: 'band', unit: '成', scale: 100 },
  { key: 'aiK', label: '说明性连接词', kind: 'cap', unit: '/千字' },
  { key: 'moodK', label: '文青套话', kind: 'cap', unit: '/千字' },
  { key: 'concreteK', label: '实物词', kind: 'floor', unit: '/千字' },
  { key: 'sensoryK', label: '身体感觉', kind: 'floor', unit: '/千字' },
  { key: 'particleK', label: '语气词', kind: 'floor', unit: '/千字' },
  { key: 'aaK', label: '叠词', kind: 'floor', unit: '/千字' },
  { key: 'leK', label: '“了”', kind: 'band', unit: '/千字' },
  { key: 'commaK', label: '逗号', kind: 'band', unit: '/千字' },
  { key: 'nearRep', label: '词重复', kind: 'floor', unit: '/千字' },
  { key: 'fillerK', label: '口语虚词', kind: 'floor', unit: '/千字' },
  { key: 'nosubK', label: '无主语句', kind: 'band', unit: '/千字' },
]

// 评分：区间型按偏离衰减；上限型越少越好；下限型越多越好。
// 权重来自跨批摆动：越稳定的变量越代表“人类共性”，权重越高。
export function score(m, model) {
  const V = (model && model.vars) || {}
  const items = []
  for (const d of VARS) {
    const v = V[d.key]
    if (!v || m[d.key] === undefined) continue
    const lo = v.p10, hi = v.p90, med = v.p50, p75 = v.p75 ?? (med + hi) / 2
    const x = m[d.key]
    const swing = Math.max(0.05, v.swing ?? 1)
    // 越稳定的变量越代表人类共性；aiK/moodK 判别力最强，额外加权
    let w = 1 / (0.35 + swing)
    if (d.key === 'aiK' || d.key === 'moodK') w *= 2.4
    let s
    if (d.kind === 'band') {
      // 区间内满分；区间外按“偏离量 / 区间宽度”线性衰减，离得越远扣得越狠
      if (x >= lo && x <= hi) s = 1
      else {
        const dist = x < lo ? (lo - x) : (x - hi)
        s = Math.max(0, 1 - dist / Math.max(1e-6, hi - lo))
      }
    } else if (d.kind === 'cap') {
      // 上限型：过了 P90 不归零，而是渐近到 0（超得越多越差，但不会一票否决）
      if (x <= hi) s = 1
      else s = Math.max(0, 0.6 * hi / x)
    } else {
      // 下限型：够了满分；稍少不重罚；完全没有才低
      if (x >= lo) s = 1
      else s = Math.max(0, 0.35 + 0.65 * (x / Math.max(1e-6, lo)))
    }
    items.push({
      key: d.key, label: d.label, unit: d.unit, scale: d.scale || 1,
      x, lo, med, hi, w, s: Math.max(0, Math.min(1, s)),
      verdict: s >= 0.92 ? "ok" : s >= 0.55 ? "warn" : "bad",
    })
  }
  if (!items.length) return { total: 0, items: [] }
  const W = items.reduce((a, b) => a + b.w, 0) || 1
  const mean = items.reduce((a, b) => a + b.w * b.s, 0) / W
  // 短板：最差三项的加权平均，占 45%。机器味往往是少数指标塌方
  const worst = [...items].sort((a, b) => a.s - b.s).slice(0, 3)
  const ww = worst.reduce((a, b) => a + b.w, 0) || 1
  const low = worst.reduce((a, b) => a + b.w * b.s, 0) / ww
  const total = Math.round(100 * (0.55 * mean + 0.45 * low))
  items.sort((a, b) => a.s - b.s)
  return { total, items, mean, low }
}

// 最需要改的三处，转成一句人话
export function fixes(items, n = 3) {
  const out = []
  for (const it of items.filter(i => i.verdict !== 'ok').slice(0, n)) {
    const v = it.x.toFixed(1), lo = (it.lo * (it.scale || 1)).toFixed(1),
      hi = (it.hi * (it.scale || 1)).toFixed(1)
    const you = (it.x * (it.scale || 1)).toFixed(1)
    if (it.key === 'aiK' || it.key === 'moodK') out.push(`${it.label} ${you}，人类 ${lo}–${hi}`)
    else if (it.key === 'shortRatio' || it.key === 'longRatio') out.push(`${it.label} ${you}成，人类 ${lo}–${hi}成`)
    else out.push(`${it.label} ${v} → 人类 ${lo}–${hi}`)
  }
  return out
}
