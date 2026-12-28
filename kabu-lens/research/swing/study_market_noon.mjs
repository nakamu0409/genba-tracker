// お昼に相場全体が朝の高値から下げた日（12/2 本人の問い：日経が昼にかけて下げた日も、引けで売る・持ち越さないで同じか）
// 相場全体＝60分足（../day/hour.json）の約1,150銘柄の平均。前場の高値から前場の引けまでの下げ・10時→前場の引けの動きで分ける。
// 対象：自社株買い（良い条件1つ以上）・増配を寄指で買えた日（study_events_intraday.mjs と同じ）。後場（前場の引け→大引け）と、翌日まで持った場合（大引け→翌日の寄り・翌日の引け。日足）
// 結果（12/2。397回）：相場全体が前場の高値から大きく下げた日（下位3割）は、後場 +0.27%（前半 +0.18／後半 +0.34・上がった57%）＝昼に相場がやられた日ほど後場は少し戻る。
//  その日に持ち越すと 翌日の引けまで −0.17%（−0.56／+0.13）でそろわない。10時→前場の引けで分けても同じ（大きく下げた日の後場 +0.24%・60%）。
//  → 昼に相場全体が下げた日も「お昼に売らず、大引けで売る・持ち越さない」のままでよい
import { readFileSync } from 'node:fs'
import { loadAll, mean } from './lib_signals.mjs'
const hour = JSON.parse(readFileSync(new URL('../day/hour.json', import.meta.url), 'utf-8'))
const at = (H, m) => { let last = null; for (const b of H) if (b[0] <= m) last = b; return last ? last[4] : null }
const MK = {}
for (const days of Object.values(hour)) { if (!days) continue; for (const [d, H] of Object.entries(days)) {
  if (!H || H.length < 5 || !(H[0][1] > 0)) continue
  const c10 = at(H, 600), am = at(H, 660); if (!c10 || !am) continue
  const hiAM = Math.max(...H.filter(b => b[0] <= 660).map(b => b[2]))
  const x = (MK[d] ||= { n: 0, late: 0, dd: 0 }); x.n++; x.late += am / c10 - 1; x.dd += am / hiAM - 1
} }
const D = loadAll({ withSwing: false })
const { stocks } = D
const R = []
for (const e of D.events) {
  if (e.kind === 'split' || (e.kind === 'buyback' && !(e.score >= 1))) continue
  const B = stocks[e.code].bars, k = e.i + 1; if (k + 1 >= B.length) continue
  const day = B[k].date, H = hour[e.code]?.[day]; if (!H || H.length < 5) continue
  const o = H[0][1]; if (!(o > 0) || o > e.limit || B[k].h === B[k].l) continue
  const am = at(H, 660), cl = H[H.length - 1][4]; if (!am) continue
  const x = MK[day]; if (!x || x.n < 300) continue
  R.push({ p: day < '2025-06-01' ? 0 : 1, pm: (cl / am - 1) * 100, n1o: (B[k + 1].o / B[k].c - 1) * 100, n1c: (B[k + 1].c / B[k].c - 1) * 100, mLate: x.late / x.n * 100, mDD: x.dd / x.n * 100 })
}
const ln = (n, a) => console.log(`  ${n.padEnd(28)} ${String(a.length).padStart(4)}回 後場 ${mean(a.map(r => r.pm)).toFixed(2)}%（${mean(a.filter(r => r.p === 0).map(r => r.pm)).toFixed(2)}／${mean(a.filter(r => r.p === 1).map(r => r.pm)).toFixed(2)}）上がった ${(a.filter(r => r.pm > 0).length / a.length * 100).toFixed(0)}% ｜持ち越すと 翌日の寄りまで ${mean(a.map(r => r.n1o)).toFixed(2)}%・翌日の引けまで ${mean(a.map(r => r.n1c)).toFixed(2)}%（${mean(a.filter(r => r.p === 0).map(r => r.n1c)).toFixed(2)}／${mean(a.filter(r => r.p === 1).map(r => r.n1c)).toFixed(2)}）`)
console.log(`対象 ${R.length}回（前半／後半）`)
ln('全部', R)
for (const [k, name] of [['mDD', '相場全体の 前場の高値からの下げ'], ['mLate', '相場全体の 10時→前場の引け']]) {
  const v = R.map(r => r[k]).sort((a, b) => a - b), lo = v[Math.floor(v.length * 0.3)], hi = v[Math.floor(v.length * 0.7)]
  console.log(`■ ${name}`)
  ln('大きく下げた（下位3割）', R.filter(r => r[k] <= lo)); ln('真ん中', R.filter(r => r[k] > lo && r[k] < hi)); ln('下げが小さい（上位3割）', R.filter(r => r[k] >= hi))
}
