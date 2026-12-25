// 12/25 本人「どんだけ上に伸びても5〜10%で利確するルールどう？」：寄りで買い、+X% の指値で利確／なければ大引け（日足。KDAY=divup）
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
const { stocks, events } = loadAll({ withSwing: false, withSmall: true, evMinTurn: 5e7, withOrders: true })
const pr = d => d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2
const mk = (b, p) => ({ p, h: (b.h / b.o - 1) * 100, c: (b.c / b.o - 1) * 100 })
const ev = [], ho = []
for (const e of events) { const B = stocks[e.code].bars, a = B[e.i], b = B[e.i + 1]; if (!b || b.h === b.l || a.c < 80 || e.kind === 'split') continue
  if (e.kind === 'buyback' && (e.score < 2 || e.kday)) continue
  const m = e.kday ? 1.10 : e.kind === 'buyback' ? 1.04 : 1.02; if (b.o > a.c * m) continue
  ev.push({ ...mk(b, pr(e.date)), k: e.kday ? 'kday' : e.kind }) }
for (const s of Object.values(stocks)) for (let i = 1; i < s.bars.length - 1; i++) { const p = s.bars[i - 1], a = s.bars[i], b = s.bars[i + 1]; if (a.c < 80 || a.c > 1500 || a.c / p.c < 1.08 || b.h === b.l) continue; ho.push(mk(b, pr(String(a.d ?? a.date)))) }
const T = { '大引けまで': x => x.c, '+3%': x => x.h > 3 ? 3 : x.c, '+5%': x => x.h > 5 ? 5 : x.c, '+7%': x => x.h > 7 ? 7 : x.c, '+10%': x => x.h > 10 ? 10 : x.c, '半分+5%・残り引け': x => x.h > 5 ? (5 + x.c) / 2 : x.c, '半分+10%・残り引け': x => x.h > 10 ? (10 + x.c) / 2 : x.c }
const show = (n, r) => { console.log('\n' + n, r.length + '回', '| +5%に届いた', (r.filter(x => x.h > 5).length / r.length * 100).toFixed(1) + '%', '+10%', (r.filter(x => x.h > 10).length / r.length * 100).toFixed(1) + '%'); for (const [k, f] of Object.entries(T)) { const v = r.map(f), d = r.map(x => f(x) - x.c), sd = Math.sqrt(mean(d.map(y => y * y)) - mean(d) ** 2); console.log('  ', k, fmt(mean(v)), '勝ち', Math.round(v.filter(y => y > 0).length / v.length * 100) + '%', [0, 1, 2].map(p => fmt(mean(r.filter(x => x.p === p).map(f)))).join('／'), '差', fmt(mean(d)), 't', sd ? (mean(d) / sd * Math.sqrt(r.length)).toFixed(1) : '-') }
  for (const X of [5, 10]) { const q = r.filter(x => x.h > X); if (q.length) console.log('   +' + X + '%に届いた日の大引け 平均', fmt(mean(q.map(x => x.c))), '利確より下で終わった', Math.round(q.filter(x => x.c < X).length / q.length * 100) + '%') } }
show('決まりの銘柄 全部', ev); show('自社株買い(2つ以上)', ev.filter(x => x.k === 'buyback')); show('★決算増配', ev.filter(x => x.k === 'kday')); show('値動きの激しい株（前の日+8%以上・80〜1,500円）', ho)
