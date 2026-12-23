// 方言：人物的语言特征，不是规范问题
// 设定四川人，他说四川话；叙述不用方言
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const 目录 = join(dirname(fileURLToPath(import.meta.url)), '数据')
const 表 = JSON.parse(readFileSync(join(目录, '方言.json'), 'utf8'))

// 普通话里也常用的单字——不能当方言证据（「中」「不」「木」「别」曾把旧章误判成河南话 7 处）
const 通用单字 = new Set('不没别中木我你他她这那就都也还只了的在是和与有个里上下大小多少好来去说看想要会能以过着得地么吗呢吧啊呀啦呗喽哎嘿瞧您介弄耍瓜苕遭贼系伐呃')

// 判定一段话是哪种方言
export function 判方言(文本) {
  const 分 = {}
  for (const [名, v] of Object.entries(表)) {
    let n = 0
    for (const w of v.常用) {
      if (w.length === 1 && 通用单字.has(w)) continue
      const 次 = 文本.split(w).length - 1; if (次) n += 次 * Math.min(3, w.length)   // 长词更可信
    }
    if (n) 分[名] = n
  }
  const 排 = Object.entries(分).sort((a, b) => b[1] - a[1])
  if (!排.length) return { 方言: null, 分: {} }
  const [名, 数] = 排[0]
  const 总 = 排.reduce((s, [, n]) => s + n, 0)
  return { 方言: 名, 分, 纯度: +(数 / 总).toFixed(2) }
}

// 检查：设定方言 vs 实际用词是否一致
export function 查方言(文本, 设定) {
  const 出 = []
  if (!设定) {
    const r = 判方言(文本)
    if (r.方言) 出.push(`疑似${r.方言}方言 ${r.分[r.方言]} 处——如果人物是${r.方言}人，保持；不是就改成普通话`)
    return 出
  }
  const r = 判方言(文本)
  if (!r.方言) {
    出.push(`设定是${设定}人，但对话里没有${设定}话的特征词——要么加，要么改设定`)
    return 出
  }
  if (r.方言 !== 设定) 出.push(`设定${设定}人，实际像${r.方言}（${r.分[r.方言]} 处）——方言要一致`)
  if (r.纯度 < 0.7) 出.push(`方言混杂（${JSON.stringify(r.分)}）——一个人不会同时说两种方言`)
  return 出
}

// 给写作用的提示：这个方言怎么开口
export function 方言提示(名) {
  const v = 表[名]
  if (!v) return null
  return {
    方言: 名,
    语气词: v.语气.slice(0, 6),
    常用词: v.常用.slice(0, 10),
    否定: v.否定,
    说明: `${名}人说话：${v.语气.slice(0,4).join(' / ')} 结尾，常用 ${v.常用.slice(0,6).join('、')}；否定用 ${v.否定[0]}`,
  }
}

// 语域：该不该说方言，说多浓
// 方言不是人物属性，是「这个人 × 这个听话人 × 这个场合」
export function 语域(说者, 听者, 场合 = '日常') {
  const 出 = { 浓度: 0, 档: '普通话', 因为: [] }
  const 同乡 = 说者.籍贯 && 听者.籍贯 && 说者.籍贯 === 听者.籍贯
  const 亲类 = ['家人', '亲人', '老友', '同乡', '夫妻', '恋人',
                '父子', '母子', '父女', '母女', '兄弟', '姐妹', '夫妻']
  const 亲近 = 听者.关系 && 亲类.includes(听者.关系)
  const 陌生 = !听者.关系 || 听者.关系 === '陌生人'
  const 正式 = 场合 === '正式' || 场合 === '官方' || 场合 === '工作'

  // 一、地方不对，不说
  if (!说者.籍贯) { 出.因为.push('没设籍贯'); return 出 }
  if (说者.现居 && 说者.现在所在地 && 说者.现居 !== 说者.现在所在地
      && !同乡) { 出.因为.push('人在外地，对面不是同乡'); return 出 }

  // 二、场合不对，不说
  if (正式) { 出.因为.push('正式场合'); return 出 }

  // 三、对象不对，不说
  if (陌生 && !同乡) { 出.因为.push('对陌生人'); return 出 }

  // 四、年龄与教育
  const 老 = (说者.年龄 || 40) >= 55
  const 少 = (说者.年龄 || 40) <= 25
  const 读书 = 说者.教育 && ['大学', '研究生', '留学'].includes(说者.教育)

  let 浓 = 1
  if (老) 浓 += 1
  if (少) 浓 -= 1
  if (读书) 浓 -= 1
  if (亲近) 浓 += 1
  if (陌生 && 同乡) 浓 -= 1
  // 家人不说普通话，最淡也留语气词
  if (说者.关系 === '家人' || 听者.关系 === '家人') 浓 = Math.max(1, 浓)
  浓 = Math.max(0, Math.min(3, 浓))

  出.浓度 = 浓
  出.档 = ['普通话', '极淡（只留语气词）', '中等（夹方言词）', '浓（方言为主）'][浓]
  出.因为.push(老 ? '年长' : 少 ? '年轻' : '中年', 亲近 ? '亲近' : 陌生 ? '陌生' : '一般',
              读书 ? '有学历' : '没学历')
  return 出
}

// 每百字该出现几个方言特征词
export function 方言密度(浓度) {
  return [0, 1, 3, 5][Math.max(0, Math.min(3, 浓度))]
}
