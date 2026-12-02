// 前の夜に SOX（米国の半導体）が大きく上げた朝は、企業の行動の株を早めに売るほうが得か（12/2 本人の問い：朝は高く、昼から日経が下げた日を前もって察知できないか）
// 60分足（../day/hour.json・約2年）。対象は study_events_intraday.mjs と同じ。前の夜の SOX（../world/SOX.json）の騰落で分け、売る時間（10:00・前場の引け・13:00・大引け）を比べる。手数料0.2%を引く
// 結果（12/2。401回）：全部 10時 +0.21／前場の引け +0.28／13時 +0.35／大引け +0.32%。SOX +3%以上の朝（28回）は 10時 +0.85／前場の引け +0.71／大引け +1.12% で大引けが一番良い。
//  SOX +2〜3%（48回）は10時 +0.54・大引け +0.31%、SOX −2%以下の朝（79回）は大引け −0.34%で一番悪い。→ 「SOX が大きく上げた朝は早く売る」は成り立たない（逆）。回数も少ない
import { readFileSync } from 'node:fs'
import { loadAll, mean } from './lib_signals.mjs'
const hour = JSON.parse(readFileSync(new URL('../day/hour.json', import.meta.url), 'utf-8'))
const r = JSON.parse(readFileSync(new URL('../world/SOX.json', import.meta.url), 'utf-8')).chart.result[0]
const cl = r.indicators.quote[0].close, SOX = []
r.timestamp.forEach((ts, i) => { if (cl[i] != null && i > 0 && cl[i - 1] != null) SOX.push({ d: new Date((ts - 4 * 3600) * 1000).toISOString().slice(0, 10), r: (cl[i] / cl[i - 1] - 1) * 100 }) })
const soxBefore = D0 => { let a = null; for (const x of SOX) if (x.d < D0) a = x; return a }
const at = (H, m) => { let last = null; for (const b of H) if (b[0] <= m) last = b; return last ? last[4] : null }
const D = loadAll({ withSwing: false })
const { stocks } = D
const R = []
for (const e of D.events) {
  if (e.kind === 'split' || (e.kind === 'buyback' && !(e.score >= 1))) continue
  const B = stocks[e.code].bars, k = e.i + 1; if (k >= B.length) continue
  const day = B[k].date, H = hour[e.code]?.[day]; if (!H || H.length < 5) continue
  const o = H[0][1]; if (!(o > 0) || o > e.limit || B[k].h === B[k].l) continue
  const s = soxBefore(day); if (!s) continue
  const ret = x => (x / o - 1) * 100 - 0.2
  R.push({ sox: s.r, t10: ret(at(H, 540)), am: ret(at(H, 660)), t13: ret(at(H, 750)), cl: ret(H[H.length - 1][4]) })
}
const ln = (n, a) => console.log(`  ${n.padEnd(20)} ${String(a.length).padStart(3)}回  10時 ${mean(a.map(x => x.t10)).toFixed(2)}%  前場の引け ${mean(a.map(x => x.am)).toFixed(2)}%  13時 ${mean(a.map(x => x.t13)).toFixed(2)}%  大引け ${mean(a.map(x => x.cl)).toFixed(2)}%`)
console.log('前の夜の SOX ごとの、寄りで買った株を売る時間の成績（手数料を引く）')
ln('全部', R)
ln('SOX +3%以上の朝', R.filter(x => x.sox >= 3))
ln('SOX +2〜3%', R.filter(x => x.sox >= 2 && x.sox < 3))
ln('SOX −2〜+2%', R.filter(x => x.sox > -2 && x.sox < 2))
ln('SOX −2%以下の朝', R.filter(x => x.sox <= -2))
