// 12/25 本人「寄指でなく、ただの指値で入れたら買えてしまった」：寄りが上限より上 → 日中に上限まで下げて買えた回の、上限の値段→大引け（1日目）
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
const { stocks, events } = loadAll({ withSwing: false, withSmall: true, evMinTurn: 5e7, withOrders: true }), R = []
for (const e of events) { const B = stocks[e.code].bars, a = B[e.i], b = B[e.i + 1]; if (!b || b.h === b.l || a.c < 80 || e.kday || (e.kind === 'buyback' && e.score < 2)) continue
  const L = Math.floor(a.c * (e.kind === 'buyback' ? 1.04 : 1.02)); if (!(b.o > L)) continue
  R.push({ k: e.kind, hit: b.l < L, oc: (b.c / L - 1) * 100, p: e.date < SPLIT_DATE ? 0 : e.date < '2025-11-14' ? 1 : 2 }) }
const line = (n, r) => { if (!r.length) return; const m = mean(r.map(x => x.oc)), sd = Math.sqrt(mean(r.map(x => (x.oc - m) ** 2))); console.log(n, r.length, fmt(m), 't', (m / sd * Math.sqrt(r.length)).toFixed(1), '勝ち', Math.round(r.filter(x => x.oc > 0).length / r.length * 100) + '%', [0, 1, 2].map(p => { const q = r.filter(x => x.p === p); return q.length ? fmt(mean(q.map(x => x.oc))) + '(' + q.length + ')' : '—' }).join('／')) }
const H = R.filter(r => r.hit); line('全部', H); for (const k of ['order', 'divup', 'buyback', 'split']) line(k, H.filter(r => r.k === k))
