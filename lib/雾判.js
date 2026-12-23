// 场景通过雾判断：把文本放进点云，取最近 K 个真实段落的实际长度
import { readFileSync } from 'node:fs'
import { 段向量 } from './推演.js'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const 目录 = join(dirname(fileURLToPath(import.meta.url)), '数据')
const 读 = n => JSON.parse(readFileSync(join(目录, n), 'utf8'))

let D = null
function 载() {
  if (D) return D
  const 雾 = 读('雾.json')
  const N = 雾.点数, m = 雾.维
  const 均 = 雾.均值 || null, 标 = 雾.标准差 || null
  const 点b = readFileSync(join(目录, '雾点.bin'))
  const 长b = readFileSync(join(目录, '雾长.bin'))
  const 点 = new Float32Array(N * m)
  const f16 = h => {
    const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff
    if (e === 0) return s * f * 2 ** -24
    if (e === 31) return s * (f ? NaN : Infinity)
    return s * (1 + f / 1024) * 2 ** (e - 15)
  }
  for (let i = 0; i < N * m; i++) 点[i] = f16(点b.readUInt16LE(i * 2))
  // 每点 5 个 uint16：段长 / 句中位 / 句P90 / 变异×100 / 句数
  const 长 = new Uint16Array(N * 5)
  for (let i = 0; i < N * 5; i++) 长[i] = 长b.readUInt16LE(i * 2)
  D = { N, m, 点, 长, 主: 雾.主方向, 全局: 雾.全局, 均值: 均, 标准差: 标 }
  return D
}

export function 判雾(v125, K = 30) {
  if (!v125 || !v125.length) return null   // 文本里没有词表内的词，判不了
  const d = 载()
  const q = new Float32Array(d.m)
  for (let i = 0; i < d.m; i++) {
    const a = d.主[i]; let s = 0
    for (let j = 0; j < v125.length; j++) s += a[j] * v125[j]
    // 与雾点同样的标准化
    q[i] = d.均值 ? (s - d.均值[i]) / (d.标准差[i] || 1) : s
  }
  const N = d.N, m = d.m
  // 保留最近的 K 个（最大堆的简化：先全算，再取前 K）
  const 距 = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    let s = 0
    for (let j = 0; j < m; j++) { const t = d.点[i * m + j] - q[j]; s += t * t }
    距[i] = s
  }
  const 序 = Array.from({ length: N }, (_, i) => i).sort((a, b) => 距[a] - 距[b]).slice(0, K)
  let 段长 = 0, 句均 = 0, 句P90 = 0, 变异 = 0, 句数 = 0
  for (const i of 序) {
    段长 += d.长[i * 5]; 句均 += d.长[i * 5 + 1]
    句P90 += d.长[i * 5 + 2]; 变异 += d.长[i * 5 + 3] / 100; 句数 += d.长[i * 5 + 4]
  }
  const 近 = 序.slice(0, 20).map(i => d.长[i * 5])   // 最近 20 段的段长样本
  return {
    段中位: Math.round(段长 / K),
    句均: Math.round(句均 / K),
    句P90: Math.round(句P90 / K),
    变异: +(变异 / K).toFixed(3),
    句数: Math.round(句数 / K),
    近20段长: 近,
    最近距: +Math.sqrt(距[序[0]]).toFixed(3),
  }
}


// 按窗口逐段判断再取中位：文本切成 ~50 字的窗口（在句末切），每个窗口单独入雾
export function 判雾窗口(文本, 选项 = {}) {
  const 窗 = 选项.窗 || 50
  const 句们 = 文本.split(/(?<=[。！？…])/).map(x => x.trim()).filter(Boolean)
  const 批 = []
  let 当前 = ''
  for (const q of 句们) {
    if ((当前 + q).length > 窗 && 当前) { 批.push(当前); 当前 = q }
    else 当前 += q
  }
  if (当前) 批.push(当前)
  if (!批.length) return null
  const 结果 = []
  for (const b of 批) {
    const v = 段向量(b)
    if (!v) continue
    结果.push(判雾(v, 200))
  }
  if (!结果.length) return null
  const 中 = k => {
    const a = 结果.map(x => x[k]).sort((x, y) => x - y)
    return a[Math.floor(a.length / 2)]
  }
  const 基 = 载().全局
  const 比 = (x, b) => +(x / b).toFixed(2)
  const 句均 = 中('句均'), 段长 = 中('段中位'), P90 = 中('句P90')
  return {
    窗口数: 结果.length,
    句均, 句P90: P90, 段中位: 段长,
    最近距: +中('最近距').toFixed(3),
    // 相对全局雾的倍数：>1 比平均长，<1 比平均短
    句比: 比(句均, 基.句均), 段比: 比(段长, 基.段长),
  }
}
