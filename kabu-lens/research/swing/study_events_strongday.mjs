// 相場全体が強い日（半導体・大型に資金が向く日）に、企業の行動の翌朝の買い（寄り→引け）が置いていかれるか（2026-12-17 本人の問い）
// 12/17：日経 +3.0%・アドテスト +8%・東エレク +6% の日に、オリバー（1.0%の自社株買い）は寄り→引け −0.65%（全体比 −1.6%）、アステリアは +1.49%（全体比 +0.5%）
// 使い方: node --max-old-space-size=7000 kabu-lens/research/swing/study_events_strongday.mjs
// 分け方は先に決めた（朝に分かるもの）：前の晩の SOX・NASDAQ の騰落（−2%以下／−2〜+2%／+2%以上）、1306 の寄りの窓（−1%以下／−1〜+1%／+1%以上。寄りの瞬間に分かる）
// 参考（朝には分からない）：その日の 1306 の寄り→引け（−1%以下／−1〜+1%／+1%以上）
// 売り買い：今の本番どおり、翌日の寄指（自社株買い×1.04・増配×1.02）で買えた日の寄り→引け。全体との差%（rel）と、そのままの%（abs）。期間：前半／後半／直近
import { readFileSync } from 'node:fs'
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
const BB = '2025-11-14', per = d => (d < SPLIT_DATE ? 0 : d < BB ? 1 : 2)
const world = n => { const g = JSON.parse(readFileSync(new URL(`../world/${n}.json`, import.meta.url), 'utf-8')).chart.result[0]; return g.timestamp.map((t, i) => ({ date: new Date((t - 5 * 3600) * 1000).toISOString().slice(0, 10), c: g.indicators.quote[0].close[i] })).filter(x => x.c != null) }
const prevNight = a => { const cache = new Map(); return d => { if (cache.has(d)) return cache.get(d); let j = -1; for (let x = 0; x < a.length; x++) { if (a[x].date < d) j = x; else break } const v = j > 0 ? (a[j].c / a[j - 1].c - 1) * 100 : null; cache.set(d, v); return v } }
const sox = prevNight(world('SOX')), ndq = prevNight(world('IXIC'))
const { stocks, bench, events } = loadAll({ withSwing: false })
const bi = new Map(bench.map((b, i) => [b.date, i]))
const R = []
for (const e of events) {
  if (e.kind !== 'buyback' && e.kind !== 'divup') continue
  const B = stocks[e.code]?.bars; if (!B) continue
  const k = e.i + 1
  if (!B[k] || B[k].h === B[k].l) continue
  if (B[k].o > B[e.i].c * (e.kind === 'buyback' ? 1.04 : 1.02)) continue
  const k1 = bi.get(B[k].date); if (k1 === undefined || k1 < 1) continue
  const bo2c = (bench[k1].c / bench[k1].o - 1) * 100
  const abs = (B[k].c / B[k].o - 1) * 100
  R.push({ kind: e.kind, s2: e.kind === 'buyback' && (e.score ?? 0) >= 2, p: per(B[e.i].date),
    sox: sox(B[k].date), ndq: ndq(B[k].date), bgap: (bench[k1].o / bench[k1 - 1].c - 1) * 100, bo2c, abs, rel: abs - bo2c })
}
const cell = (a, key) => { const v = a.map(r => r[key]); return `${fmt(mean(v))}` }
const row = (name, a) => console.log(`  ${name.padEnd(20)} 全体比 ${[0, 1, 2].map(p => { const b = a.filter(r => r.p === p); return `${cell(b, 'rel')}(${b.length})` }).join('／')}   そのまま ${[0, 1, 2].map(p => cell(a.filter(r => r.p === p), 'abs')).join('／')}`)
const cut = (a, key, lo, hi, lab) => { row(`${lab} ≦${lo}`, a.filter(r => r[key] != null && r[key] <= lo)); row(`${lab} 間`, a.filter(r => r[key] != null && r[key] > lo && r[key] < hi)); row(`${lab} ≧${hi}`, a.filter(r => r[key] != null && r[key] >= hi)) }
console.log(`買えた日 ${R.length}回。寄り→引け%（前半／後半／直近（回数））`)
for (const [kn, f] of [['自社株買い・良い条件2つ以上', r => r.s2], ['自社株買い・全部', r => r.kind === 'buyback'], ['増配', r => r.kind === 'divup']]) {
  const a = R.filter(f)
  console.log(`■ ${kn}`)
  row('全部', a)
  cut(a, 'sox', -2, 2, '前夜SOX')
  cut(a, 'ndq', -2, 2, '前夜NASDAQ')
  cut(a, 'bgap', -1, 1, '1306の寄りの窓')
  cut(a, 'bo2c', -1, 1, '（参考）1306寄→引')
}
