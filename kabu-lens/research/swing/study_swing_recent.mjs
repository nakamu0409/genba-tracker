// 最近（2026-09〜12/14）のスイングの合図は、種類ごとにどうだったか（12/14 本人の問い：スイングの選び方が悪いのでは／どういう株をスイングしていればよかったか）
// wide.json を 12/14 まで延ばして回す。買い方は今の決まり（翌日の寄り・終値+2%以内・損切り 2×ATR・目標 3R・40日）
// まだ終わっていないものは 12/14 の終値で評価（含み）。比べるために、同じ種類の10年全体（〜2026-08）も出す
// 結果（12/14）：10年（〜2026-08）は全部 +0.12R（目標21%・損切り62%）。2026-09〜は全部 −0.30R（5,202回・目標596・損切り3,533）。
//   種類別も全部マイナス：勢い −0.29R、押し目 −0.29R、窓あけ −0.28R、ブレイク −0.50R。点数で分けてもどれもマイナス。月別 9月 −0.36、10月 −0.28、11月 −0.29R。
//   決算が近い（2〜20日）組も 9〜10月の合図で −0.42R（10年は +0.31R）。→ 選び方のずれではなく、9月からスイングの合図すべてが効かない時期。
//   10年で3か月平均が −0.25R 以下の月は 30／119（2018・2019・2020初め・2021末〜22春・2024夏・2025春）。その次の3か月の平均は +0.02R（ばらばら）
import { loadAll, simulate, mean, fmt } from './lib_signals.mjs'
const D = loadAll(), { stocks } = D
const R = {}
const add = (g, p, r) => ((R[g] ||= [[], []])[p].push(r))
for (const s of D.swing) {
  const B = stocks[s.code].bars
  const p = s.date >= '2026-09-01' ? 1 : 0
  if (s.date < '2016-12-01') continue
  let t = simulate(B, s.i, s.stop, { rMult: 3, maxDays: 40, gapMax: 2 }), r, why
  if (t) { r = t.r; why = t.reason }
  else {
    const e = s.i + 1; if (!p || e >= B.length || B[e].o > B[s.i].c * 1.02 || !(B[e].o > s.stop)) continue
    r = (B.at(-1).c - B[e].o) / (B[e].o - s.stop); why = 'open'
  }
  const sc = s.score >= 80 ? '点80+' : s.score >= 70 ? '点70-79' : '点〜69'
  add('全部', p, [r, why]); add(s.kind, p, [r, why]); add(s.kind + '・' + sc, p, [r, why])
  if (p) { const m = s.date.slice(0, 7); add('月 ' + m, 1, [r, why]) }
}
const f = a => a.length ? `平均 ${fmt(mean(a.map(x => x[0])))}R 目標${a.filter(x => x[1] === 'target').length} 損切${a.filter(x => x[1] === 'stop').length} 途中${a.filter(x => x[1] === 'open').length} 時間${a.filter(x => x[1] === 'time').length} (${a.length})` : '-'
console.log('種類'.padEnd(26), '10年（〜2026-08）', ' ／ ', '最近（2026-09〜）')
for (const [g, x] of Object.entries(R).sort()) console.log(g.padEnd(26), f(x[0]), ' ／ ', f(x[1]))
