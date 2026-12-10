// 増配を「同じ日の業績予想の修正」で分ける（12/10 本人の問い：セプテーニは売却益で最終だけ上方修正＋1円の増配。どれも検証しなくていい？）
// 10年：題名（irevents.json・irevents2.json）に「業績予想」があるか（修正つき／増配だけ）。2年（kessan.json＝株探の見出し）：最終だけの上方修正／経常・営業の上方修正／下方修正
// 翌朝の寄指（終値×1.02）で買えた日の寄り→引け（1306 との差%）と、1回あたり（買えない日は0）。期間：前半／後半／直近
// 結果（12/10・1回あたり、前半／後半／直近）：10年・修正つき −0.23／+0.40／+0.18%（61／150／85回）、増配だけ +0.41／+0.09／+0.01%。
// 2年：経常か営業の上方修正つき —／+0.58／+0.58%（41／68回）、最終だけの上方修正つき —／+2.20／+1.34%（6／5回・少ない）、見出しなし +0.14／+0.16%。
// → 最終だけ（売却益など）の上方修正つきの増配も悪くない。決まりは変えない（2年分・件数が少ない）
import { readFileSync } from 'node:fs'
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
const BB = '2025-11-14', per = d => (d < SPLIT_DATE ? 0 : d < BB ? 1 : 2)
const rd = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf-8'))
const T = {}
for (const f of ['../irevents.json', '../irevents2.json']) { try { for (const [c, l] of Object.entries(rd(f))) for (const r of l || []) (T[`${c}|${r.date}`] ||= []).push(r.title) } catch {} }
const K = {}
for (const [c, l] of Object.entries(rd('../kessan.json'))) for (const r of l || []) if (r.t?.slice(11) >= '15:00') (K[`${c}|${r.t.slice(0, 10)}`] ||= []).push(r.title)
const { stocks, bench, events } = loadAll({ withSwing: false, withSmall: true })
const bi = new Map(bench.map((b, i) => [b.date, i]))
const G = {}
const add = (g, p, k, v) => (((G[g] ||= {})[k] ||= [[], [], []])[p].push(v))
for (const e of events.filter(e => e.kind === 'divup')) {
  const ts = (T[`${e.code}|${e.date}`] || []).join(' ')
  const g1 = /業績予想|業績見通し/.test(ts) ? '10年・修正つき' : '10年・増配だけ'
  const ks = (K[`${e.code}|${e.date}`] || []).join(' ')
  let g2 = null
  if (e.date >= '2024-11-20') g2 = !ks ? '2年・見出しなし' : /下方/.test(ks) ? '2年・下方修正' : /上方/.test(ks) ? (/(経常|営業)/.test(ks) ? '2年・経常か営業の上方修正' : '2年・最終だけの上方修正') : '2年・ほかの見出し'
  const B = stocks[e.code].bars, c = B[e.i], x = B[e.i + 1]; if (!x || x.h === x.l) continue
  const k = bi.get(x.date); if (k === undefined) continue
  const p = per(e.date), oc = (x.c / x.o - 1) * 100 - (bench[k].c / bench[k].o - 1) * 100
  for (const g of ['全部', g1, g2].filter(Boolean)) {
    add(g, p, '窓', (x.o / c.c - 1) * 100)
    const f = x.o <= c.c * 1.02; add(g, p, '1回あたり', f ? oc : 0); if (f) { add(g, p, '買えた日', oc); add(g, p, '勝ち', oc > 0 ? 100 : 0) }
  }
}
for (const g of Object.keys(G).sort()) { console.log(`■ ${g}（${G[g]['窓'].map(a => a.length).join('／')}）`); for (const [k, a] of Object.entries(G[g])) console.log(`  ${k.padEnd(8)} ${a.map(x => x.length ? fmt(mean(x)) : '—').join(' ／ ')}`) }
