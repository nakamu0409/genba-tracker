// 場中にストップ高に届いたら、その場で売るか（11/30 本人の案。study_stopdaka.mjs の続き）
// 結果（11/30。全銘柄・売買代金3,000万円以上の日・寄りからではなく場中に届いた 11,687回。ストップ高の値段で売ったときを0とする。前半／後半／直近）：
//  そのまま張り付いて引けたのは59%。引けまで持つ −2.59／−2.89／−2.93%（崩れた41%は引けで −6.75／−7.86／−8.49%）。
//  張り付いて引けたら翌朝の寄り・崩れたら引け −0.23／−0.35／+0.20%。→ 届いたらその場で売る（指値をストップ高の値段に置いておく）が、引けまで持つより3つの期間とも +2.6〜2.9% 良く、翌朝まで待つのとほぼ同じで簡単
import { loadAll, mean, SPLIT_DATE } from './lib_signals.mjs'
const W = [[100, 30], [200, 50], [500, 80], [700, 100], [1000, 150], [1500, 300], [2000, 400], [3000, 500], [5000, 700], [7000, 1000], [10000, 1500], [15000, 3000], [20000, 4000], [30000, 5000], [50000, 7000], [70000, 10000], [100000, 15000], [Infinity, 30000]]
const width = p => W.find(([u]) => p < u)[1]
const { stocks } = loadAll({ withSwing: false, withSmall: true })
const per = d => (d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2)
const R = []
for (const st of Object.values(stocks)) { const B = st.bars; for (let i = 1; i < B.length - 1; i++) {
  const up = B[i - 1].c + width(B[i - 1].c)
  if (B[i].h < up - 1e-6 || B[i].o >= up - 1e-6 || st.turn[i] < 3e7) continue // 場中にストップ高に届いた（寄りからではない）
  const stuck = B[i].c >= up - 1e-6
  R.push({ p: per(B[i].date), stuck, close: (B[i].c / up - 1) * 100, next: stuck ? (B[i + 1].o / up - 1) * 100 : (B[i].c / up - 1) * 100 })
} }
const f = (a, k) => [0, 1, 2].map(p => { const b = a.filter(r => r.p === p); return mean(b.map(r => r[k])).toFixed(2) + '(' + b.length + ')' }).join('／')
console.log('場中にストップ高に届いた', R.length, '回。そのまま張り付いて引けた', (R.filter(r => r.stuck).length / R.length * 100).toFixed(0) + '%')
console.log('A 届いた瞬間にストップ高の値段で売る：0%（基準）')
console.log('B 引けまで持つ（ストップ高の値段から）', f(R, 'close'))
console.log('C 張り付いて引けたら翌朝の寄り、崩れたら引け', f(R, 'next'))
console.log('  崩れた日だけ：引けはストップ高から', f(R.filter(r => !r.stuck), 'close'))
