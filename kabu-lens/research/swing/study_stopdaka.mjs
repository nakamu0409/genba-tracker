// ストップ高で引けた株を、翌日まで持つと得か（11/30 本人の問い：企業の行動で買った株がストップ高になったら、引けで売ってしまっているか）
// 結果（11/30）：企業の行動で寄指で買えた日にストップ高で引けたのは10年で2回だけ（寄り+4%以内で買う形では、まず届かない）。
//  参考：全銘柄（売買代金3,000万円以上の日）でストップ高で引けた9,370回の翌日：寄りで売ると引けの値段から +4.89／+4.87／+5.77%（前半／後半／直近）、寄りで上がった68%。翌日の引けまで持つと全体との差 +2.88／+2.39／+3.42%
//  → ストップ高で張り付いたまま引けそうなら、引成を取り消して翌朝の寄りで売る、という例外の案（回数はごく少ない）。決めるのは本人
import { loadAll, mean, SPLIT_DATE } from './lib_signals.mjs'
// 東証の値幅制限（前の日の終値 → 制限値幅）
const W = [[100, 30], [200, 50], [500, 80], [700, 100], [1000, 150], [1500, 300], [2000, 400], [3000, 500], [5000, 700], [7000, 1000], [10000, 1500], [15000, 3000], [20000, 4000], [30000, 5000], [50000, 7000], [70000, 10000], [100000, 15000], [Infinity, 30000]]
const width = p => W.find(([u]) => p < u)[1]
const D = loadAll({ withSwing: false, withSmall: true, evMinTurn: 3e7 })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const per = d => (d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2)
const R = []
for (const e of D.events) {
  if (!['buyback', 'divup', 'order'].includes(e.kind)) continue
  const B = stocks[e.code].bars, k = e.i + 1, c0 = B[e.i].c
  if (!B[k + 1] || B[k].h === B[k].l) continue
  if (B[k].o > e.limit * (e.kind === 'buyback' ? 1.04 / 1.02 : 1)) continue // 買えた日だけ（だいたい）
  const up = c0 + width(c0)
  if (B[k].c < up - 1e-6) continue // 買った日にストップ高で引けた
  const k1 = bi.get(B[k].date), k2 = bi.get(B[k + 1].date); if (k1 === undefined || k2 === undefined) continue
  R.push({ p: per(e.date), o2: (B[k + 1].o / B[k].c - 1) * 100, c2: (B[k + 1].c / B[k].c - 1) * 100 - (bench[k2].c / bench[k1].c - 1) * 100, hit2: B[k + 1].c >= B[k].c + width(B[k].c) - 1e-6 })
}
console.log('企業の行動で買った日にストップ高で引けた', R.length, '回')
console.log('翌日の寄りで売る（引けで売った値段から）', [0, 1, 2].map(p => { const a = R.filter(r => r.p === p); return mean(a.map(r => r.o2)).toFixed(2) + '(' + a.length + ')' }).join('／'), '上がった', (R.filter(r => r.o2 > 0).length / R.length * 100).toFixed(0) + '%')
console.log('翌日の引けで売る（全体との差）', [0, 1, 2].map(p => { const a = R.filter(r => r.p === p); return mean(a.map(r => r.c2)).toFixed(2) }).join('／'), '翌日もストップ高', R.filter(r => r.hit2).length)
// 参考：全銘柄で、ストップ高で引けた日の翌日
const A = []
for (const st of Object.values(stocks)) { const B = st.bars; for (let i = 1; i < B.length - 1; i++) { const up = B[i - 1].c + width(B[i - 1].c); if (B[i].c < up - 1e-6 || st.turn[i] < 3e7) continue; const k1 = bi.get(B[i].date), k2 = bi.get(B[i + 1].date); if (k1 === undefined || k2 === undefined) continue; A.push({ p: per(B[i].date), o2: (B[i + 1].o / B[i].c - 1) * 100, c2: (B[i + 1].c / B[i].c - 1) * 100 - (bench[k2].c / bench[k1].c - 1) * 100 }) } }
console.log('全銘柄でストップ高で引けた日', A.length, '回')
console.log('翌日の寄りで売る', [0, 1, 2].map(p => { const a = A.filter(r => r.p === p); return mean(a.map(r => r.o2)).toFixed(2) + '(' + a.length + ')' }).join('／'), '寄りで上がった', (A.filter(r => r.o2 > 0).length / A.length * 100).toFixed(0) + '%')
console.log('翌日の引けで売る（全体との差）', [0, 1, 2].map(p => { const a = A.filter(r => r.p === p); return mean(a.map(r => r.c2)).toFixed(2) }).join('／'), '引けで上がった', (A.filter(r => r.c2 > 0).length / A.length * 100).toFixed(0) + '%')
