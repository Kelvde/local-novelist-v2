// 123 维特征 + 数据学出的权重，直接给文本打分
import { readFileSync } from 'node:fs'

const M = JSON.parse(readFileSync(new URL('./lr.json', import.meta.url), 'utf8'))

const SENT_END = '。！？!?…'
const AI_CONNECT = ['然而','因此','所以','但是','而且','不仅','总之','总而言之','首先','其次','最后','与此同时','值得一提的是','毫无疑问','事实上','换言之','换句话说','由此可见','综上所述','此外','不仅仅','更重要的是','值得注意的是','综合来看','不难看出']
const AI_MOOD = ['仿佛','宛如','犹如','似乎','不禁','缓缓','淡淡','微微','轻轻','一丝','一抹','一股','一阵','一种','某种','深深地','静静地','嘴角','眸光','目光','眼神','气息','气场','心中','心头','内心','涌起','泛起','震颤','轰鸣','璀璨','深邃','唯美','岁月','时光','命运','灵魂','宿命','永恒']
const CONCRETE = ['门','窗','桌','椅','碗','筷','灯','烟','酒','茶','雨','雪','风','光','影','手','脚','眼','嘴','脸','头发','衣裳','鞋','路','街','墙','床','被','锅','刀','钱','信','纸','笔','车','船','马','狗','猫']
const SENSORY = ['疼','痛','冷','热','烫','凉','硬','软','粗','糙','腥','臭','香','甜','苦','涩','麻','痒','沉','重','轻','湿','干']
const SAY = ['说道','说','道','问','答','回答','嚷','喊','叫','嘟囔','嘀咕','笑道','冷笑','喝道','叹道','骂道']
const PSYCH = ['想','觉得','知道','明白','心里','心想','寻思','琢磨','猜','以为','记得','忘了']
const TIME_W = ['后来','第二天','那年','这时','当时','刚才','一会儿','过了','从前','小时候','没多久','转眼']
const SPACE_W = ['里','外','上','下','前','后','旁边','对面','门口','屋里','街上','院子']
const EMO_NAMED = ['悲伤','愤怒','高兴','痛苦','绝望','兴奋','害怕','恐惧','委屈','欣慰','难过','开心']
const VERB_START = '推拉走站坐看抬低拿放转开关摇点踩踢抱抓扔捡爬躺蹲望盯听喊叫笑哭骂问说答'
const PRON = new Set([...'他她它我你您他们她们咱们大家'])

const cnt = (t, w) => t.split(w).length - 1
const cntAll = (t, a) => a.reduce((n, w) => n + cnt(t, w), 0)
const re = (t, r) => (t.match(r) || []).length

function sents(t) {
  const out = []; let buf = ''
  for (const ch of t) {
    buf += ch
    if (SENT_END.includes(ch)) { if (buf.trim()) out.push(buf.trim()); buf = '' }
  }
  if (buf.trim()) out.push(buf.trim())
  return out
}

function entropy(counts) {
  const tot = counts.reduce((a, b) => a + b, 0) || 1
  let h = 0
  for (const c of counts) { if (c > 0) { const p = c / tot; h -= p * Math.log2(p) } }
  return h
}
const mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1)
const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))) }
function pct(a, p) { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))] }

export function featurize(t0) {
  const t = String(t0 || '').replace(/\r/g, '')
  const n = t.length
  if (n < 150) return null
  const k = 1000 / n
  const ss = sents(t)
  if (ss.length < 8) return null
  const lens = ss.map(s => s.length)
  const paras = t.split('\n').map(s => s.trim()).filter(Boolean)
  const plens = paras.map(p => p.length)
  const psent = paras.map(p => sents(p).length)
  const dl = t.match(/[“"]([^”"]{1,800})[”"]/g) || []
  const dlgText = dl.map(x => x.slice(1, -1))
  const dlgChars = dlgText.reduce((a, b) => a + b.length, 0)
  const dlgLens = dlgText.map(x => x.length)
  const tagged = re(t, /[”"][^，。！？\n]{0,4}(说|道|问|答)/g)
  const firsts = ss.map(s => s[0] || '')
  const nPron = ss.filter(s => PRON.has(s[0])).length
  const nName = ss.filter(s => /^[\u4e00-\u9fa5]{2,3}/.test(s) && PRON.has(s[0]) === false && '的了是在有和与他'.includes(s[0]) === false).length
  const nTime = ss.filter(s => TIME_W.some(w => s.startsWith(w))).length
  const nSpace = ss.filter(s => SPACE_W.some(w => s.startsWith(w))).length
  const nNoSub = ss.filter(s => s && VERB_START.includes(s[0])).length
  const f = {}
  f.sent_mean = mean(lens); f.sent_sd = sd(lens)
  f.sent_p10 = pct(lens, .1); f.sent_p50 = pct(lens, .5)
  f.sent_p90 = pct(lens, .9); f.sent_max = Math.max(...lens)
  f.short_ratio = lens.filter(x => x <= 8).length / lens.length
  f.mid_ratio = lens.filter(x => x > 8 && x < 40).length / lens.length
  f.long_ratio = lens.filter(x => x >= 40).length / lens.length
  const hb = new Array(121).fill(0); for (const L of lens) hb[Math.min(120, L)]++
  f.sent_entropy = entropy(hb)
  f.burst = (sd(lens) - mean(lens)) / (sd(lens) + mean(lens) + 1e-9)
  f.nosub_ratio = nNoSub / ss.length
  f.pron_start_ratio = nPron / ss.length
  f.name_start_ratio = nName / ss.length
  f.time_start_ratio = nTime / ss.length
  f.space_start_ratio = nSpace / ss.length
  f.frag_ratio = lens.filter(x => x <= 6).length / lens.length
  f.quest_ratio = cnt(t, '？') * k
  f.excl_ratio = cnt(t, '！') * k
  f.para_mean = mean(plens); f.para_sd = sd(plens)
  f.para_single = plens.filter(x => x < 40).length / plens.length
  const pb = new Array(101).fill(0); for (const L of plens) pb[Math.min(100, Math.floor(L / 20))]++
  f.para_entropy = entropy(pb)
  f.psent_mean = mean(psent)
  f.dial_para_ratio = paras.filter(p => p.includes('“') || p.includes('"')).length / paras.length
  f.short_para_ratio = psent.filter(x => x <= 1).length / psent.length
  f.long_para_ratio = psent.filter(x => x >= 8).length / psent.length
  f.dlg_ratio = dlgChars / n
  f.dlg_len_mean = mean(dlgLens); f.dlg_len_sd = sd(dlgLens)
  f.dlg_tag_ratio = tagged / Math.max(1, dl.length)
  f.dlg_untagged = Math.max(0, dl.length - tagged) / Math.max(1, dl.length)
  f.dlg_particle = dlgText.join('').split('').filter(c => '呢吧啊嘛呀'.includes(c)).length * k
  f.dlg_quest = dlgText.join('').split('').filter(c => c === '？').length * k
  f.dlg_interrupt = dlgText.join('').split('').filter(c => c === '—' || c === '…').length * k
  const cc = new Map(); for (const c of t) cc.set(c, (cc.get(c) || 0) + 1)
  f.char_entropy = entropy([...cc.values()])
  f.aa_k = re(t, /([\u4e00-\u9fa5])\1/g) * k
  f.abb_k = re(t, /[\u4e00-\u9fa5][\u4e00-\u9fa5]([\u4e00-\u9fa5])\1/g) * k
  f.four_k = re(t, /[\u4e00-\u9fa5]{4}/g) * k
  f.ai_conn_k = cntAll(t, AI_CONNECT) * k
  f.ai_mood_k = cntAll(t, AI_MOOD) * k
  f.concrete_k = cntAll(t, CONCRETE) * k
  f.sensory_k = cntAll(t, SENSORY) * k
  f.say_k = cntAll(t, SAY) * k
  f.de_k = cnt(t, '的') * k; f.le_k = cnt(t, '了') * k; f.zhe_k = cnt(t, '着') * k
  f.particle_k = '呢吧啊嘛呀哦'.split('').reduce((a, c) => a + cnt(t, c), 0) * k
  f.psych_k = cntAll(t, PSYCH) * k
  f.time_k = cntAll(t, TIME_W) * k
  f.space_k = cntAll(t, SPACE_W) * k
  f.metaphor_k = (cnt(t, '像') + cnt(t, '如同') + cnt(t, '似的') + cnt(t, '好像')) * k
  f.emo_named_k = cntAll(t, EMO_NAMED) * k
  f.neg_k = (cnt(t, '不') + cnt(t, '没') + cnt(t, '别')) * k
  f.pron_k = [...PRON].reduce((a, c) => a + cnt(t, c), 0) * k
  f.name_var = new Set(t.match(/([\u4e00-\u9fa5]{2,3})(?:说|道|问|答)/g) || []).size * k
  f.comma_k = cnt(t, '，') * k; f.stop_k = cnt(t, '。') * k
  f.dash_k = (cnt(t, '——') + cnt(t, '—')) * k
  f.ellip_k = cnt(t, '…') * k; f.colon_k = cnt(t, '：') * k; f.semi_k = cnt(t, '；') * k
  f.dun_k = cnt(t, '、') * k
  f.quote_curly = (cnt(t, '“') + cnt(t, '”')) * k
  f.paren_k = (cnt(t, '（') + cnt(t, '(')) * k
  f.punct_total = '，。！？；：、…—（）'.split('').reduce((a, c) => a + cnt(t, c), 0) * k
  // 扩展层
  for (const p of '，。！？；：、…—（）《》“”‘’·') f['p_' + p.charCodeAt(0)] = cnt(t, p) * k
  f.pp_dash_ellip = re(t, /—{2,}|…{2,}/g) * k
  f.pp_double = re(t, /[！？]{2,}/g) * k
  f.pp_mix = re(t, /[！？…—]{2,}/g) * k
  f.pp_comma_stop = re(t, /，。/g) * k
  const sb = new Array(12).fill(0); for (const L of lens) sb[Math.min(11, Math.floor(L / 10))]++
  sb.forEach((v, i) => { f['hist_sent_' + i] = v / lens.length })
  const pbh = new Array(10).fill(0); for (const p of plens) pbh[Math.min(9, Math.floor(p / 50))]++
  pbh.forEach((v, i) => { f['hist_para_' + i] = v / Math.max(1, plens.length) })
  for (const ng of [2, 3, 4]) {
    const grams = []
    for (let i = 0; i + ng <= n; i += 3) grams.push(t.slice(i, i + ng))
    f['rep_' + ng] = grams.length ? 1 - new Set(grams).size / grams.length : 0
  }
  const ends = ss.map(s => s[s.length - 1])
  for (const ch of '。！？…') f['end_' + ch] = ends.filter(x => x === ch).length / Math.max(1, ends.length)
  const uniq = new Set(t)
  f.char_uniq_ratio = uniq.size / n
  const top10 = [...cc.values()].sort((a, b) => b - a).slice(0, 10).reduce((a, b) => a + b, 0)
  f.char_top10_share = top10 / n
  f.sent_lt4 = lens.filter(x => x <= 4).length / lens.length
  f.sent_gt60 = lens.filter(x => x > 60).length / lens.length
  f.para_gt300 = plens.filter(x => x > 300).length / Math.max(1, plens.length)
  f.line_break_k = cnt(t, '\n') * k
  return f
}

export function humanScore(text) {
  const f = featurize(text)
  if (!f) return null
  let z = M.b
  for (let i = 0; i < M.features.length; i++) {
    const key = M.features[i]
    const v = f[key] === undefined ? 0 : f[key]
    z += ((v - M.mean[i]) / M.std[i]) * M.w[i]
  }
  const p = 1 / (1 + Math.exp(-z))
  return Math.round(p * 1000) / 10
}
