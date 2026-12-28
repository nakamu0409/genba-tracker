// 企業の行動（材料）が出た翌日に「下がった／ほとんど上がらなかった」株の、その次の日（2日目）はどうなるか（12/11 本人の問い）
// 使い方: KDAY=divup SPDIV=1 node --max-old-space-size=7000 kabu-lens/research/swing/study_event_day2.mjs
// 1日目＝発表の翌営業日。1日目の動き＝発表の日の終値→1日目の引け。2日目は 1日目の引け→2日目の寄り・寄り→引け・1日目の引け→5日目の引け。TOPIX との差 − 0.2%（買って売る1回分の手数）
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'

const BB = '2025-11-14'
const D = loadAll({ withSwing: false, withOrders: true })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const ex = (B, a, b, fa = 'c', fb = 'c') => { const ka = bi.get(B[a].date), kb = bi.get(B[b].date); if (ka === undefined || kb === undefined) return null; return (B[b][fb] / B[a][fa] - 1) * 100 - (bench[kb][fb] / bench[ka][fa] - 1) * 100 }
const rows = []
for (const e of D.events) {
  const B = stocks[e.code].bars
  const d1 = e.i + 1, d2 = e.i + 2, d5 = e.i + 5
  if (d5 >= B.length || B[d1].h === B[d1].l) continue
  const day1 = (B[d1].c / B[e.i].c - 1) * 100
  const gap1 = (B[d1].o / B[e.i].c - 1) * 100
  const grp = e.kday ? '決算と同じ日の増配' : e.kind === 'buyback' ? '自社株買い' : { divup: '増配', split: '株式分割', order: '受注' }[e.kind]
  const g2 = ex(B, d1, d2, 'c', 'o'), oc2 = ex(B, d2, d2, 'o', 'c'), c5 = ex(B, d1, d5)
  if (g2 == null || oc2 == null || c5 == null) continue
  rows.push({ grp, date: e.date, day1, gap1, g2, oc2: oc2 - 0.2, c5: c5 - 0.2, cc2: g2 + oc2 - 0.2 })
}
const per = r => (r.date < SPLIT_DATE ? 0 : r.date < BB ? 1 : 2)
const cell = (z, k) => [0, 1, 2].map(p => { const q = z.filter(r => per(r) === p).map(r => r[k]); return `${fmt(mean(q))}(${q.length})`.padEnd(13) }).join('')
const bk = [['1日目 −3%以下', -1e9, -3], ['1日目 −3〜−1%', -3, -1], ['1日目 −1〜+1%（上がらず）', -1, 1], ['1日目 +1〜+3%', 1, 3], ['1日目 +3%以上', 3, 1e9]]
for (const g of [...new Set(rows.map(r => r.grp)), '全部']) {
  console.log(`■ ${g}`)
  console.log(`  ${''.padEnd(22)} 2日目 寄りで買い→引け（前半／後半／直近）          1日目の引けで買い→2日目の引け                  1日目の引けで買い→5日目の引け`)
  for (const [n, a, b] of bk) {
    const z = rows.filter(r => (g === '全部' || r.grp === g) && r.day1 >= a && r.day1 < b)
    console.log(`  ${n.padEnd(22)} ${cell(z, 'oc2')}  ${cell(z, 'cc2')}  ${cell(z, 'c5')}`)
  }
}
// 窓は上で始まったのに1日目の引けが終値以下（寄り天）
console.log('\n■ 寄り天（1日目に終値より上で寄ったのに、引けは終値以下）')
for (const g of [...new Set(rows.map(r => r.grp)), '全部']) {
  const z = rows.filter(r => (g === '全部' || r.grp === g) && r.gap1 > 1 && r.day1 <= 0)
  console.log(`  ${g.padEnd(12)} 2日目 寄り→引け ${cell(z, 'oc2')}  1日目引け→5日目 ${cell(z, 'c5')}`)
}
