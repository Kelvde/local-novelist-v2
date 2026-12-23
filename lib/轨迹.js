// 轨迹层：小说是一条引力线，人物是线上的偏移，撞上就是同场
// 线从语料抽（每段只走 0.0095），扰动是线速度的 34 倍
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const 目录 = join(dirname(fileURLToPath(import.meta.url)), '数据')
const 读 = n => JSON.parse(readFileSync(join(目录, n), 'utf8'))

// 人物：一个偏移向量（他在雾里的位置）+ 一个吸附力（多快被线拉回）
export function 建人物(名, 偏移, 吸附 = 0.05) {
  return { 名, 偏移: Array.from(偏移), 吸附 }
}

// 线的运动：从语料抽的真实速度
export function 取线() {
  const d = 读('轨迹.json')
  return d
}

// 走一步：线前进，人物被线拉、被扰动推
// 返回每一步每个人的绝对位置
export function 跑(人物们, 步数 = 200, 选项 = {}) {
  const d = 取线()
  const 维 = 人物们[0].偏移.length
  const 扰动 = 选项.扰动 ?? d.扰动均值
  const 线速 = 选项.线速 ?? d.线速均值
  const 位置 = 人物们.map(p => Array.from(p.偏移))
  const 轨迹 = []
  const 线 = new Array(维).fill(0)
  for (let t = 0; t < 步数; t++) {
    // 线自己走（随机方向，长度=线速）
    for (let j = 0; j < 维; j++) 线[j] += (Math.random() - 0.5) * 线速 * 2
    // 每个人：被线拉 + 自己的扰动
    for (let i = 0; i < 人物们.length; i++) {
      const p = 人物们[i]
      for (let j = 0; j < 维; j++) {
        const 拉 = (线[j] + p.偏移[j] - 位置[i][j]) * p.吸附
        const 扰 = (Math.random() - 0.5) * 扰动 * 0.3
        位置[i][j] += 拉 + 扰
      }
    }
    轨迹.push(位置.map(x => x.slice()))
  }
  return 轨迹
}

// 同场判定：两个人距离小于阈值就是撞上了
export function 同场(轨迹, 阈) {
  return 轨迹.map(帧 => {
    const 在场 = []
    for (let i = 0; i < 帧.length; i++) {
      for (let j = i + 1; j < 帧.length; j++) {
        let s = 0
        for (let k = 0; k < 帧[i].length; k++) { const t = 帧[i][k] - 帧[j][k]; s += t * t }
        if (Math.sqrt(s) < 阈) 在场.push([i, j])
      }
    }
    // 并成连通组
    const 组 = []
    const 已 = new Set()
    for (const [a, b] of 在场) {
      if (已.has(a) && 已.has(b)) continue
      const 并 = [a, b]
      已.add(a); 已.add(b)
      let 变 = true
      while (变) {
        变 = false
        for (const [x, y] of 在场) {
          if (并.includes(x) && !并.includes(y)) { 并.push(y); 已.add(y); 变 = true }
          if (并.includes(y) && !并.includes(x)) { 并.push(x); 已.add(x); 变 = true }
        }
      }
      组.push(并)
    }
    return 组
  })
}
