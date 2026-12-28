// お昼の時点で「同じ業種が弱くなってきた」ら前場の引けで売るほうが得か（12/2 本人の問い：銀行株がそろって昼に下げた日。お昼前に察知できないか）
// 60分足（../day/hour.json・約2年・約1,150銘柄。9:00・10:00・11:00・12:30・13:00・14:00・15:00 の足）。業種は jq_master の17業種。
// 業種の動き＝同じ業種のほかの銘柄の平均（その日の寄り→前場の引け、10時の足の終わり→前場の引け、前場の高値から前場の引けまでの下げ）。
// 対象：自社株買い（良い条件1つ以上）・増配を寄指で買えた日（study_events_intraday.mjs と同じ）。比べるのは、その株の「前場の引け→大引け」（後場の動き）
// 結果（12/2。401回、後場の平均 +0.03%・上がった52%）：業種が10時から前場の引けまで弱かった日は、後場 +0.09%（前半 +0.12／後半 +0.05・上がった57%）、強かった日は −0.12%（−0.14／−0.10・43%）
//  ＝弱くなった業種の株は後場に少し戻り、強かった業種の株は少し下げる（逆の向き）。差は ±0.1% と小さい。今日の形（株は前場+2%以上・業種は10時から弱い）28回 −0.24%（−0.71／+0.11）で向きがそろわない
//  → お昼に「業種が弱くなってきたから売る」合図は作れない。後場はほぼ運
import { readFileSync } from 'node:fs'
import { loadAll, mean } from './lib_signals.mjs'
const hour = JSON.parse(readFileSync(new URL('../day/hour.json', import.meta.url), 'utf-8'))
const M = JSON.parse(readFileSync(new URL('../jq_master.json', import.meta.url), 'utf-8'))
const s17 = {}
for (const l of Object.values(M)) for (const r of l) if (r.S17Nm && r.S17Nm !== 'その他') s17[r.Code.slice(0, 4)] = r.S17Nm
const at = (H, m) => { let last = null; for (const b of H) if (b[0] <= m) last = b; return last ? last[4] : null }
// 日ごと・業種ごとの前場の動き
const SEC = {}
for (const [code, days] of Object.entries(hour)) { const sn = s17[code]; if (!sn || !days) continue; for (const [d, H] of Object.entries(days)) {
  if (!H || H.length < 5 || !(H[0][1] > 0)) continue
  const o = H[0][1], c10 = at(H, 600), am = at(H, 660); if (!c10 || !am) continue
  const hiAM = Math.max(...H.filter(b => b[0] <= 660).map(b => b[2]))
  const x = ((SEC[d] ||= {})[sn] ||= { n: 0, am: 0, late: 0, dd: 0, codes: [] })
  x.n++; x.am += am / o - 1; x.late += am / c10 - 1; x.dd += am / hiAM - 1
} }
const D = loadAll({ withSwing: false })
const { stocks } = D
const R = []
for (const e of D.events) {
  if (e.kind === 'split' || (e.kind === 'buyback' && !(e.score >= 1))) continue
  const B = stocks[e.code].bars, k = e.i + 1; if (k >= B.length) continue
  const day = B[k].date, H = hour[e.code]?.[day]; if (!H || H.length < 5) continue
  const o = H[0][1]; if (!(o > 0) || o > e.limit || B[k].h === B[k].l) continue
  const am = at(H, 660), cl = H[H.length - 1][4]; if (!am) continue
  const sn = s17[e.code], x = SEC[day]?.[sn]; if (!x || x.n < 6) continue
  const own = { am: am / o - 1 }
  R.push({ p: day < '2025-06-01' ? 0 : 1, pm: (cl / am - 1) * 100, own: own.am * 100, secAM: x.am / x.n * 100, secLate: x.late / x.n * 100, secDD: x.dd / x.n * 100 })
}
const ln = (n, a) => console.log(`  ${n.padEnd(34)} ${String(a.length).padStart(4)}回 後場（前場の引け→大引け）平均 ${mean(a.map(r => r.pm)).toFixed(2)}%（前半 ${mean(a.filter(r => r.p === 0).map(r => r.pm)).toFixed(2)}／後半 ${mean(a.filter(r => r.p === 1).map(r => r.pm)).toFixed(2)}）上がった ${(a.filter(r => r.pm > 0).length / a.length * 100).toFixed(0)}%`)
console.log(`対象 ${R.length}回`)
ln('全部', R)
const q = (k, a, b) => { const v = R.map(r => r[k]).sort((x, y) => x - y); return [v[Math.floor(v.length * a)], v[Math.floor(v.length * b)]] }
for (const [k, name] of [['secLate', '業種の 10時→前場の引け'], ['secDD', '業種の 前場の高値からの下げ'], ['secAM', '業種の 寄り→前場の引け']]) {
  const [lo, hi] = q(k, 0.3, 0.7)
  console.log(`■ ${name}`)
  ln('弱い（下位3割）', R.filter(r => r[k] <= lo)); ln('真ん中', R.filter(r => r[k] > lo && r[k] < hi)); ln('強い（上位3割）', R.filter(r => r[k] >= hi))
}
console.log('■ その株が前場で+2%以上強く、業種が10時から弱くなっていた（今日の形）')
const [lo] = q('secLate', 0.3, 0.7)
ln('あてはまる', R.filter(r => r.own >= 2 && r.secLate <= lo))
ln('その株は強いが、業種は弱くない', R.filter(r => r.own >= 2 && r.secLate > lo))
