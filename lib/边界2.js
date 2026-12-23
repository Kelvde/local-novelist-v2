// 从素材自动推信息边界：谁说过话、谁必须沉默、事实按什么顺序暴露
// 原则：素材没写“某人说了某事”的，一律沉默

const 说话动词 = /(说|问|答|道|喊|叫|嚷|吼|插话|开口|嘟囔|低语|回|应|补充|解释|承认)/
const 人名候选 = /([\u4e00-\u9fa5]{2,3})(?=[说问答道喊叫嚷吼]|：|:“|：“)/g

export function 推边界(素材) {
  const 事实 = []
  // 一、数字与关键信息（会自动暴露的东西）
  for (const m of 素材.matchAll(/([0-9]+|[一二三四五六七八九十百千万亿]{2,})/g)) {
    事实.push({ 值: m[1], 位置: m.index })
  }
  // 二、谁说过话（“没说 / 不吭声 / 沉默”不算说话）
  const 否定 = /(没|不|未|别)(有)?(说|问|答|吭声|开口|出声|回|应)/
  const 说过 = new Set()
  for (const m of 素材.matchAll(/([\u4e00-\u9fa5]{2,3})(?=[说问答道喊叫嚷吼])/g)) {
    const 前 = 素材.slice(Math.max(0, m.index - 2), m.index + m[0].length + 2)
    if (!否定.test(前)) 说过.add(m[1])
  }
  // 明确“不说话”的人
  const 明确沉默 = new Set()
  for (const m of 素材.matchAll(/([\u4e00-\u9fa5]{1,2})(?:[，,]?\s*)?(没说话|没吭声|不吭声|沉默|一言不发)/g)) {
    明确沉默.add(m[1])
  }
  // 三、出场人物（出现两次以上的 2-3 字词，且不是常见词）
  const 计数 = new Map()
  for (const m of 素材.matchAll(/[\u4e00-\u9fa5]{2,3}/g)) {
    计数.set(m[0], (计数.get(m[0]) || 0) + 1)
  }
  const 名单 = [...说过]
  // 四、沉默者 = 出场但没说过话的
  const 沉默 = []
  for (const [w, n] of 计数) {
    if (n >= 2 && !说过.has(w) && !名单.includes(w) && w.length >= 2 && !/^[的了是在和就都也还只]/.test(w)) 沉默.push(w)
  }
  沉默.forEach(w => 说过.delete(w))
  return {
    说过话: [...说过],
    明确沉默: [...明确沉默],
    候选沉默: 沉默.filter(w => !明确沉默.has(w)).slice(0, 8),
    事实: 事实.map(f => f.值),
    原则: '素材没写“某人说了某事”，那人就沉默',
  }
}

// 生成文本是否违反边界
export function 违界(生成, 边界) {
  const 出 = []
  const 引语 = 生成.match(/[“"“][^”"”]{2,}[”"”]/g) || []
  // 找每个引语的归属（引语前后的名字）
  for (const q of 引语) {
    const i = 生成.indexOf(q)
    const 前后 = 生成.slice(Math.max(0, i - 12), i) + 生成.slice(i + q.length, i + q.length + 8)
    const 全部沉默 = [...(边界.明确沉默 || []), ...(边界.候选沉默 || [])]
    const 谁 = 全部沉默.find(w => 前后.includes(w))
    if (谁) 出.push({ 类: '沉默者说话', 谁, 句: q.slice(0, 24) })
  }
  return 出
}
