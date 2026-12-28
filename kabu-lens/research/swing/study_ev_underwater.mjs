// 12/28（X の「個別銘柄の需給分析」）：信用で買った人が含み損の株は、上が重いか（やれやれ売り）。平均の買値は本物が取れないので見積もり：
//   週ごとに買い残の CH 割が入れ替わるとみて、増えた分＋入れ替わった分をその週の平均の値段で買ったことにする（CH＝0.2。0 と 0.4 でも見る）
// (1) 自社株買い・増配の翌朝の寄指→その日の引け（1306比） (2) ふつうの日：全銘柄の週ごと、5日・20日先（その週の全銘柄の平均との差）
// 使い方: node --max-old-space-size=7000 study_ev_underwater.mjs
import { readFileSync } from 'node:fs'
import { loadAll, SPLIT_DATE } from './lib_signals.mjs'
const { stocks, bench, events } = loadAll({ withSwing: false }), bi = new Map(bench.map((b, i) => [b.date, i])), bd = bench.map(b => b.date), per = d => (d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2)
const shift = (dt, n) => { const k = bd.findIndex(x => x >= dt); return k < 0 || k + n >= bd.length ? '9999' : bd[k + n] }, sh = new Map()
const raw = JSON.parse(readFileSync(new URL('../supply_margin.json', import.meta.url), 'utf-8')), CH = [0.2, 0, 0.4], M = {}
for (const [c, R] of Object.entries(raw)) {
  const st = stocks[c]; if (!st) continue
  const a = [...R].sort((x, y) => (x[0] < y[0] ? -1 : 1)); let i = 0, pb = null; const cost = CH.map(() => null); M[c] = []
  for (const [dt, , , buy] of a) {
    let v = 0, w = 0; while (i < st.bars.length && st.bars[i].date <= dt) { const b = st.bars[i++]; if (b.date > shift7(dt)) { v += b.v; w += b.v * (b.h + b.l + b.c) / 3 } }
    if (!(v > 0) || !(buy > 0)) continue
    const p = w / v; CH.forEach((ch, q) => { if (cost[q] === null) cost[q] = p; else { const keep = Math.min(buy, pb * (1 - ch)); cost[q] = (keep * cost[q] + (buy - keep) * p) / buy } })
    pb = buy; if (!sh.has(dt)) sh.set(dt, shift(dt, 3)); M[c].push({ k: sh.get(dt), buy, cost: [...cost], n: M[c].length })
  }
}
function shift7(d) { return new Date(new Date(d + 'T00:00:00Z') - 7 * 864e5).toISOString().slice(0, 10) }
const mAt = (c, d) => { const a = M[c]; if (!a) return null; let r = null; for (const x of a) { if (x.k <= d) r = x; else break } return r && r.n >= 12 ? r : null }
const stat = a => { if (a.length < 5) return `—（${a.length}）`; const m = a.reduce((s, x) => s + x, 0) / a.length, sd = Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); return `${m >= 0 ? '+' : ''}${m.toFixed(2)}（${a.length}・t${(m / sd * Math.sqrt(a.length)).toFixed(1)}）` }
const B = [['含み損 −10%より深い', -1e9, -10], ['含み損 −10〜−3%', -10, -3], ['ほぼ買値 −3〜+3%', -3, 3], ['含み益 +3〜+10%', 3, 10], ['含み益 +10%以上', 10, 1e9]], rows = []
for (const e of events) {
  if (e.kind !== 'buyback' && e.kind !== 'divup') continue
  const st = stocks[e.code], x = st.bars[e.i + 1], k = x && bi.get(x.date); if (k === undefined || x.o > e.close * (e.kind === 'buyback' ? 1.04 : 1.02) || x.h === x.l || (e.kind === 'buyback' && !((e.score ?? 0) >= 1))) continue
  const m = mAt(e.code, e.date); if (!m) continue
  let v = 0; for (let j = e.i - 19; j <= e.i; j++) v += st.bars[j].v
  rows.push({ kind: e.kind, d: x.date, u: m.cost.map(c => (e.close / c - 1) * 100), days: m.buy / (v / 20), r: (x.c / x.o - 1) * 100 - (bench[k].c / bench[k].o - 1) * 100 })
}
for (const kind of ['buyback', 'divup']) for (const q of [0, 1, 2]) {
  const A = rows.filter(r => r.kind === kind); console.log(`\n■ ${kind === 'buyback' ? '自社株買い' : '増配'}（入れ替わり ${CH[q] * 100}%/週）全部 ${stat(A.map(r => r.r))}`)
  for (const [n, a, z] of B) { const g = A.filter(r => r.u[q] >= a && r.u[q] < z); console.log(`  ${n}: ${stat(g.map(r => r.r))} 勝ち${Math.round(g.filter(r => r.r > 0).length / (g.length || 1) * 100)}% | 前半／後半／直近 ${[0, 1, 2].map(p => stat(g.filter(r => per(r.d) === p).map(r => r.r))).join('／')}`) }
  if (!q) { const g = A.filter(r => r.u[0] < -3 && r.days >= 1); console.log(`  含み損 −3%より下 かつ 買い残1日分以上: ${stat(g.map(r => r.r))} | ${[0, 1, 2].map(p => stat(g.filter(r => per(r.d) === p).map(r => r.r))).join('／')}`) }
}
// (2) 4週おき（重なりを減らす）
const W = [...new Set(Object.values(M).flatMap(a => a.map(x => x.k)))].filter(k => k !== '9999').sort().filter((_, i) => i % 4 === 0), res = {}
for (const k of W) {
  const L = []
  for (const c of Object.keys(M)) { const m = mAt(c, k); if (!m) continue; const b = stocks[c].bars; let i = -1, lo = 0, hi = b.length - 1; while (lo <= hi) { const q = (lo + hi) >> 1; if (b[q].date <= k) { i = q; lo = q + 1 } else hi = q - 1 } if (i < 20 || i + 21 >= b.length || b[i].date !== k || b[i].c < 80) continue
    let v = 0; for (let j = i - 19; j <= i; j++) v += b[j].v; if (v / 20 * b[i].c < 1e8) continue
    L.push({ u: (b[i].c / m.cost[0] - 1) * 100, days: m.buy / (v / 20), f5: (b[i + 6].c / b[i + 1].o - 1) * 100, f20: (b[i + 21].c / b[i + 1].o - 1) * 100 }) }
  if (L.length < 200) continue
  for (const f of ['f5', 'f20']) { const m = L.reduce((s, x) => s + x[f], 0) / L.length
    for (const [n, a, z] of B) for (const [dn, dl] of [['', 0], ['・買い残3日分以上', 3]]) { const g = L.filter(x => x.u >= a && x.u < z && x.days >= dl); if (g.length >= 5) ((res[n + dn] ||= {})[f] ||= []).push([k, g.reduce((s, x) => s + x[f], 0) / g.length - m]) } }
}
console.log(`\n■ ふつうの日（全銘柄・4週おき ${W.length}回。その週の平均との差。t は回ごと）`)
for (const [n, r] of Object.entries(res)) console.log(`  ${n}: 5日 ${stat((r.f5 || []).map(x => x[1]))}｜20日 ${stat((r.f20 || []).map(x => x[1]))}｜20日の前半／後半／直近 ${[0, 1, 2].map(p => stat((r.f20 || []).filter(x => per(x[0]) === p).map(x => x[1]))).join('／')}`)
