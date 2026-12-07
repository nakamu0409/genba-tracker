// ToSTNeT-3 での自社株買いの発表（12/7 本人の問い：片倉 3001）。翌朝の窓・寄り→引け（全体との差）・寄指×1.02 の1回あたり。前半／後半／直近
// 結果（12/7、2,966回）：窓 +1.17／+1.06／+0.99%（真ん中 +0.63%、+2%超は25%）、寄り→引け −0.26／−0.31／−0.24%、寄指×1.02 1回あたり −0.05／−0.08／−0.15%。窓4%超は寄り→引け −1.45／−1.23／−0.23%。→ 翌朝の寄りで買っても取れない（対象外のままで正しい）。持っていたら翌朝の寄りで売る方が得
import { readFileSync } from 'node:fs'
import { loadAll, mean, SPLIT_DATE } from './lib_signals.mjs'
const per = d => (d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2)
const T = []
for (const f of ['irevents.json', 'irevents2.json', 'irevents_more.json']) { try { for (const [c, l] of Object.entries(JSON.parse(readFileSync('../' + f, 'utf-8')))) for (const r of l || []) T.push({ code: c, ...r }) } catch (e) { console.error(f, e.message) } }
console.log('titles', T.length, JSON.stringify(T[0]))
const { stocks, bench } = loadAll({ withSwing: false, withSmall: true })
const bi = new Map(bench.map((b, i) => [b.date, i]))
const R = [], seen = new Set()
for (const r of T) {
  const t = r.title || ''
  if (!/ToSTNeT/.test(t) || !/自己株式/.test(t) || !/(買付け|取得)/.test(t) || /(結果|終了|完了|訂正|経過|取得状況)/.test(t)) continue
  const st = stocks[r.code]; if (!st) continue
  const B = st.bars
  const late = !r.time || r.time >= '15:00'
  let i = B.findIndex(b => b.date >= r.date); if (i < 0) continue
  if (B[i].date !== r.date) i -= 1; if (i < 0) continue
  if (!late) i -= 1
  const k = i + 1; if (!B[k] || i < 0) continue
  const key = r.code + B[k].date; if (seen.has(key)) continue; seen.add(key)
  const c0 = B[i].c, o = B[k].o, c = B[k].c
  const k0 = bi.get(B[i].date), k1 = bi.get(B[k].date); if (k0 === undefined || k1 === undefined) continue
  const bOC = (bench[k1].c / bench[k1].o - 1) * 100
  const filled = o <= c0 * 1.02
  R.push({ p: per(B[k].date), gap: (o / c0 - 1) * 100, oc: (c / o - 1) * 100 - bOC, filled, per1: filled ? (c / o - 1) * 100 - bOC : 0, rev: /修正|業績/.test(t), t, code: r.code, d: B[k].date })
}
const f = (a, k) => [0, 1, 2].map(p => { const b = a.filter(r => r.p === p); return b.length ? mean(b.map(r => r[k])).toFixed(2) + '(' + b.length + ')' : '-' }).join('／')
console.log('ToSTNeT-3 の自社株買い（発表）', R.length)
console.log(' 窓', f(R, 'gap'))
console.log(' 寄り→引け（全体差）', f(R, 'oc'))
console.log(' 寄指×1.02 1回あたり', f(R, 'per1'), '買えた', (R.filter(r => r.filled).length / R.length * 100).toFixed(0) + '%')
const F = R.filter(r => r.filled); console.log(' 買えた日の寄り→引け', f(F, 'oc'))
R.slice(-8).forEach(r => console.log('  ', r.d, r.code, r.gap.toFixed(1), r.oc.toFixed(1), r.t.slice(0, 50)))
const late = R.filter(r => true)
const c2 = (a, k) => [0, 1, 2].map(p => { const b = a.filter(r => r.p === p); return b.length ? mean(b.map(r => r[k])).toFixed(2) : '-' }).join('／')
const sg = R.map(r => r.gap).sort((a, b) => a - b)
console.log(' 窓の真ん中', sg[Math.floor(sg.length / 2)].toFixed(2), '窓+2%超', (R.filter(r => r.gap > 2).length / R.length * 100).toFixed(0) + '%', '窓マイナス', (R.filter(r => r.gap < 0).length / R.length * 100).toFixed(0) + '%')
for (const [lab, f] of [['窓〜0%', r => r.gap <= 0], ['窓0〜1%', r => r.gap > 0 && r.gap <= 1], ['窓1〜2%', r => r.gap > 1 && r.gap <= 2], ['窓2〜4%', r => r.gap > 2 && r.gap <= 4], ['窓4%超', r => r.gap > 4]]) { const a = R.filter(f); console.log(' ', lab, a.length, '寄り→引け', c2(a, 'oc')) }
