// 12/24：決算の日が「決算と別の日」に混ざっていた穴で、企業の行動の数字がどれだけ違っていたか。OLDKD=1 で前の数字。SMALL=1 で小さい会社も
import { readFileSync } from 'node:fs'
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
const { stocks, bench, events } = loadAll({ withSwing: false, withSmall: !!process.env.SMALL, evMinTurn: 5e7, withOrders: true })
const D = JSON.parse(readFileSync(new URL('../bb_detail.json', import.meta.url), 'utf-8'))
const bi = new Map(bench.map((b, i) => [b.date, i])), per = d => (d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2)
const DV = new Set(events.filter(e => e.kind === 'divup').map(e => e.code + e.date))
const R = []; let n = {}
for (const e of events) {
  const B = stocks[e.code].bars, a = B[e.i], b = B[e.i + 1]; if (!b || b.h === b.l) continue
  let g = e.kind
  if (e.kind === 'buyback') { const d = D[`${e.code}|${e.date}|${e.time}`]; g = e.score + ((d?.pct ?? 0) >= 2 ? 1 : 0) >= 2 ? 'bb2' : e.score >= 1 ? 'bb1' : 'bb0' }
  if (e.kday) g = 'k_' + g
  n[g] = (n[g] || 0) + 1
  if (b.o > a.c * (e.kind === 'buyback' ? 1.04 : e.kday ? 1.10 : 1.02)) continue
  const j = bi.get(b.date); if (!j) continue
  const oc = (b.c / b.o - 1) * 100
  R.push({ d: b.date, gap: (b.o / a.c - 1) * 100, turn: a.c * a.v, small: !!e.small, dv: DV.has(e.code + e.date), g, p: per(e.date), oc, ex: oc - (bench[j].c / bench[j].o - 1) * 100 })
}
for (const g of Object.keys(n).sort()) { const a = R.filter(r => r.g === g), sd = Math.sqrt(mean(a.map(r => (r.oc - mean(a.map(x => x.oc))) ** 2))); console.log(g.padEnd(10), '全部', n[g], '買えた', a.length, '平均', fmt(mean(a.map(r => r.oc))), 't', (mean(a.map(r => r.oc)) / sd * Math.sqrt(a.length)).toFixed(1), '勝ち', (a.filter(r => r.oc > 0).length / a.length * 100).toFixed(0) + '%', '期間', [0, 1, 2].map(p => { const b = a.filter(r => r.p === p); return fmt(mean(b.map(r => r.oc))) + '(' + b.length + ')' }).join('／'), '全体比', fmt(mean(a.map(r => r.ex)))) }
// 決算と同じ日の自社株買い（良い条件2つ以上）を、寄りの窓・増配が一緒か・会社の大きさで分ける。日ごとの平均でも t を出す（同じ日に重なるため）
const show = (n, f) => { const a = R.filter(r => r.g === 'k_bb2' && f(r)); if (a.length < 20) return
  const D = new Map(); for (const r of a) D.set(r.d, [...(D.get(r.d) || []), r.ex]); const v = [...D.values()].map(mean), m = mean(v), sd = Math.sqrt(mean(v.map(x => (x - m) ** 2)))
  console.log(n.padEnd(18), a.length, '平均', fmt(mean(a.map(r => r.oc))), '全体比', fmt(mean(a.map(r => r.ex))), '日ごと', fmt(m), 't', (m / sd * Math.sqrt(v.length)).toFixed(1), [0, 1, 2].map(p => { const b = a.filter(r => r.p === p); return fmt(mean(b.map(r => r.oc))) + '(' + b.length + ')' }).join('／')) }
show('全部', () => true); show('窓 マイナス', r => r.gap < 0); show('窓 0〜4%', r => r.gap >= 0 && r.gap <= 4); show('窓 4〜10%', r => r.gap > 4); show('窓 4%まで', r => r.gap <= 4)
show('増配も一緒', r => r.dv); show('増配なし', r => !r.dv); show('増配なし・窓4%まで', r => !r.dv && r.gap <= 4); show('増配なし・窓0〜4%', r => !r.dv && r.gap >= 0 && r.gap <= 4)
