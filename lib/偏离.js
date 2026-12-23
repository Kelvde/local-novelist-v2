// 第五维偏离：从数据里取某个场景的偏离模式
// （原来放在 第五维.js，后来那个文件名被作者约束层占了，这里恢复）
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const 目录 = join(dirname(fileURLToPath(import.meta.url)), '数据')
let D = null
function 载() {
  if (!D) D = JSON.parse(readFileSync(join(目录, '第五维.json'), 'utf8'))
  return D
}

// 取某个场景的第 n 个偏离模式
export function 取偏离(语境, 题材, n = 0) {
  const d = 载()
  const k = `${语境}_${题材}`
  const v = d.场景?.[k]
  if (!v) return null
  const m = v.模式?.[n]
  if (!m) return null
  const 偏 = (m.方向 || []).filter(x => x.偏 > 0).map(x => x.维)
  const 收 = (m.方向 || []).filter(x => x.偏 < 0).map(x => x.维)
  return {
    场景: k, 段数: v.段数, 强度: m.强度,
    正向: 偏.slice(0, 4), 负向: 收.slice(0, 4),
    偏离: (m.方向 || []).slice(0, 8).map(x => x.维),
  }
}

// 全部场景，按段数排
export function 全场景() {
  const d = 载()
  return Object.entries(d.场景 || {}).map(([k, v]) => ({
    场景: k, 段数: v.段数,
    最强: (v.模式?.[0]?.方向 || [])[0]?.维 || '—',
  })).sort((a, b) => b.段数 - a.段数)
}
