// 12/25：決算と同じ日の増配で、発表が場中（15:30より前）で当日もう大きく上がった株を、翌日に買ってよいか（KDAY=divup で使う）
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
const { stocks, events } = loadAll({ withSwing: false, withSmall: true, evMinTurn: 5e7, withOrders: false }), R = []
if (process.argv[2]) console.log(Object.keys(events.find(e => e.kday) || {}), events.find(e => e.kday))
for (const e of events) { if (!e.kday || e.kind !== 'divup') continue; const B = stocks[e.code].bars, p = B[e.i - 1], a = B[e.i], b = B[e.i + 1]; if (!p || !b || b.h === b.l || a.c < 80) continue
  R.push({ d0: (a.c / p.c - 1) * 100, gap: (b.o / a.c - 1) * 100, oc: (b.c / b.o - 1) * 100, cc: (b.c / a.c - 1) * 100, p: e.date < SPLIT_DATE ? 0 : e.date < '2025-11-14' ? 1 : 2 }) }
const line = (n, r, k) => { if (r.length < 5) return console.log(n, r.length); const v = r.map(x => x[k]), m = mean(v), sd = Math.sqrt(mean(v.map(x => (x - m) ** 2))), t = [...v].sort((x, y) => x - y); console.log(n, r.length, fmt(m), 't', (m / sd * Math.sqrt(v.length)).toFixed(1), '真ん中', fmt(t[t.length >> 1]), '勝ち', Math.round(v.filter(x => x > 0).length / v.length * 100) + '%', [0, 1, 2].map(p => { const q = r.filter(x => x.p === p).map(x => x[k]); return q.length ? fmt(mean(q)) + '(' + q.length + ')' : '—' }).join('／')) }
for (const [n, f] of [['当日 <+3%', x => x.d0 < 3], ['+3〜8%', x => x.d0 >= 3 && x.d0 < 8], ['+8%以上', x => x.d0 >= 8], ['+8〜18%', x => x.d0 >= 8 && x.d0 < 18]]) { const r = R.filter(f); line(n + ' 寄り(≤+10%)→引け', r.filter(x => x.gap <= 10), 'oc'); line(n + ' 終値→翌日引け', r, 'cc'); line(n + ' 終値→翌日寄り', r, 'gap') }
