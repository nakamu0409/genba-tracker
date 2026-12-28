// 企業の行動：①金曜（休みをはさむ）の発表は弱いか ②翌朝の窓ごとの成績（12/11 本人と出した案の③④）
// 使い方: KDAY=divup SPDIV=1 node --max-old-space-size=7000 kabu-lens/research/swing/study_weekday_gap.mjs
// 寄り→引け（分割は5日目の引け）。TOPIX との差 − 0.2%。前半／後半／直近。窓は終値→翌朝の寄り
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'

const BB = '2025-11-14'
const D = loadAll({ withSwing: false, withOrders: true })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const rows = []
for (const e of D.events) {
  const B = stocks[e.code].bars
  const k = e.i + 1
  const hold = e.kind === 'split' ? 5 : 1
  if (k + hold >= B.length || B[k].h === B[k].l) continue
  const x = k + hold - 1
  const k0 = bi.get(B[k].date), k1 = bi.get(B[x].date)
  if (k0 === undefined || k1 === undefined) continue
  const grp = e.kday ? '決算と同じ日の増配' : e.kind === 'buyback' ? (e.score >= 1 ? '自社株買い（良い条件1つ以上）' : '自社株買い（なし）') : { divup: '増配', split: '株式分割', order: '受注' }[e.kind]
  const gapDays = (new Date(B[k].date) - new Date(B[e.i].date)) / 864e5
  const dow = new Date(e.date + 'T00:00:00Z').getUTCDay()
  rows.push({ grp, date: e.date, dow, gapDays, gap: (B[k].o / B[e.i].c - 1) * 100, r: (B[x].c / B[k].o - 1) * 100 - (bench[k1].c / bench[k0].o - 1) * 100 - 0.2 })
}
const per = r => (r.date < SPLIT_DATE ? 0 : r.date < BB ? 1 : 2)
const line = (n, z) => `  ${n.padEnd(16)} ${[0, 1, 2].map(p => { const q = z.filter(r => per(r) === p).map(r => r.r); return `${fmt(mean(q))}(${q.length})`.padEnd(14) }).join('')}`
const groups = [...new Set(rows.map(r => r.grp))]
console.log('■ ③ 曜日（発表の日）・休みをはさむか。窓 +4% 以内（今の寄指の中）だけ')
for (const g of groups) {
  console.log(`${g}`)
  const z0 = rows.filter(r => r.grp === g && r.gap <= 4)
  console.log(line('月〜木', z0.filter(r => r.dow !== 5)))
  console.log(line('金', z0.filter(r => r.dow === 5)))
  console.log(line('休みをはさむ', z0.filter(r => r.gapDays > 1)))
}
const all = rows.filter(r => r.gap <= 4)
console.log('全部')
console.log(line('月〜木', all.filter(r => r.dow !== 5)))
console.log(line('金', all.filter(r => r.dow === 5)))
console.log('\n■ ④ 翌朝の窓ごと')
const bk = [['窓 0%未満', -1e9, 0], ['0〜+2%', 0, 2.0001], ['+2〜+4%', 2.0001, 4.0001], ['+4〜+6%', 4.0001, 6], ['+6〜+10%', 6, 10], ['+10%以上', 10, 1e9]]
for (const g of [...groups, '全部']) {
  console.log(g)
  for (const [n, a, b] of bk) console.log(line(n, rows.filter(r => (g === '全部' || r.grp === g) && r.gap >= a && r.gap < b)))
}
