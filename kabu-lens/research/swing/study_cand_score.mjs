// 夜の候補に点数を付けるための下調べ（12/9 本人の希望：候補に点数をつけたい）。何が「寄り→引け」の成績と大負けを分けるかを、先に決めた分け方で出す
// 対象：今の本番に近い買い方で寄りで買えた日（自社株買い 良い条件1つ以上・寄指×1.04／増配 寄指×1.02）。日足10年。TOPIX との差 − 0.2%
// 分け方：種類、取得の割合、20日平均の売買代金、前の日の終値の25日線からの離れ、寄りの窓、株価の帯
// 結果（12/9。1,413回）：3つの期間そろって良いのは 自社株買いの取得の割合2〜5%（+0.14／+0.72／+0.91・勝ち59%・−4%以下2.8%）、良い条件2つ（+0.31／+0.35／+0.96）、前の日に25日線より下（−5%未満 +0.38／+0.64／+0.14、−5〜0% +0.20／+0.32／+0.34）、株価3,000円以上（+0.38／+0.54／+0.82・−4%以下4.3%）。取得の割合10%以上は20回だけで −4%以下が15%。売買代金はばらばら。
// 足し算の点数を前半で作って確かめると、後半は点の低い順に +0.09／+0.30／+0.38 と効くが、直近は +0.41／+0.75／−0.05 と逆 → 細かい点数は当てにならない。点数の代わりに、確かな印（3つそろう分け方）と心配の数で A／B／C の段階に分ける案を本人に出す
import { readFileSync } from 'node:fs'
import { loadAll, mean } from './lib_signals.mjs'
const det = JSON.parse(readFileSync(new URL('../bb_detail.json', import.meta.url), 'utf-8'))
const D = loadAll({ withSwing: false, withSmall: true })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const per = d => d < '2021-11-18' ? 0 : d < '2025-11-14' ? 1 : 2
const rows = []
for (const e of D.events) {
  if (!((e.kind === 'buyback' && e.score >= 1) || e.kind === 'divup')) continue
  const st = stocks[e.code]; if (!st) continue
  const B = st.bars, k = e.i + 1; if (k >= B.length || e.i < 25) continue
  const c0 = B[e.i].c, o = B[k].o
  if (!(o > 0) || o > c0 * (e.kind === 'buyback' ? 1.04 : 1.02) || B[k].h === B[k].l) continue
  const j = bi.get(B[k].date); if (j === undefined) continue
  const bm = (bench[j].c / bench[j].o - 1) * 100
  let t20 = 0; for (let x = e.i - 19; x <= e.i; x++) t20 += st.turn[x] || 0; t20 /= 20
  let s25 = 0; for (let x = e.i - 24; x <= e.i; x++) s25 += B[x].c; s25 /= 25
  rows.push({ d: B[k].date, kind: e.kind, score: e.score, size: det[`${e.code}|${e.date}|${e.time}`]?.pct ?? null, t20, dev: (c0 / s25 - 1) * 100, gap: (o / c0 - 1) * 100, px: o, oc: (B[k].c / o - 1) * 100 - bm - 0.2 })
}
const show = (lab, A) => {
  if (A.length < 15) { console.log(`  ${lab.padEnd(22)} ${A.length}件（少ない）`); return }
  const m = [0, 1, 2].map(p => { const x = A.filter(r => per(r.d) === p).map(r => r.oc); return x.length ? `${mean(x) >= 0 ? '+' : ''}${mean(x).toFixed(2)}(${x.length})` : '—' }).join('／')
  console.log(`  ${lab.padEnd(22)} ${m}  勝ち${(A.filter(r => r.oc > 0).length / A.length * 100).toFixed(0)}%  −4%以下${(A.filter(r => r.oc <= -4).length / A.length * 100).toFixed(1)}%`)
}
const grp = (title, fns) => { console.log('■ ' + title); for (const [l, f] of fns) show(l, rows.filter(f)) }
show('全部', rows)
grp('種類', [['自社株買い', r => r.kind === 'buyback'], ['増配', r => r.kind === 'divup']])
const bb = r => r.kind === 'buyback'
grp('自社株買い：良い条件', [['1つ', r => bb(r) && r.score === 1], ['2つ', r => bb(r) && r.score === 2], ['3つ以上', r => bb(r) && r.score >= 3]])
grp('自社株買い：取得の割合', [['2%未満', r => bb(r) && r.size !== null && r.size < 2], ['2〜5%', r => bb(r) && r.size >= 2 && r.size < 5], ['5〜10%', r => bb(r) && r.size >= 5 && r.size < 10], ['10%以上', r => bb(r) && r.size >= 10]])
grp('20日平均の売買代金', [['1億円未満', r => r.t20 < 1e8], ['1〜3億', r => r.t20 >= 1e8 && r.t20 < 3e8], ['3〜10億', r => r.t20 >= 3e8 && r.t20 < 1e9], ['10億以上', r => r.t20 >= 1e9]])
grp('25日線からの離れ（前の日）', [['−5%未満', r => r.dev < -5], ['−5〜0%', r => r.dev >= -5 && r.dev < 0], ['0〜5%', r => r.dev >= 0 && r.dev < 5], ['5%以上', r => r.dev >= 5]])
grp('寄りの窓', [['0%未満', r => r.gap < 0], ['0〜1%', r => r.gap >= 0 && r.gap < 1], ['1〜2%', r => r.gap >= 1 && r.gap < 2], ['2%以上', r => r.gap >= 2]])
grp('株価', [['500円未満', r => r.px < 500], ['500〜1500', r => r.px >= 500 && r.px < 1500], ['1500〜3000', r => r.px >= 1500 && r.px < 3000], ['3000以上', r => r.px >= 3000]])

// ── 点数の作り方を前半だけで決め、後半・直近で確かめる（足し算：その分け方の平均 − 全体の平均）
const F = {
  kind: r => r.kind,
  score: r => r.kind === 'buyback' ? (r.score >= 2 ? 's2' : 's1') : 'div',
  size: r => r.kind !== 'buyback' || r.size === null ? 'na' : r.size < 2 ? 'lt2' : r.size < 5 ? '2-5' : 'ge5',
  dev: r => r.dev < -5 ? 'lt-5' : r.dev < 0 ? '-5-0' : r.dev < 5 ? '0-5' : 'ge5',
  px: r => r.px < 500 ? 'lt500' : r.px < 1500 ? '500-1500' : r.px < 3000 ? '1500-3000' : 'ge3000'
}
const fitOn = A => { const all = mean(A.map(r => r.oc)); const W = {}; for (const [f, fn] of Object.entries(F)) { W[f] = {}; const g = {}; for (const r of A) (g[fn(r)] ||= []).push(r.oc); for (const [k, x] of Object.entries(g)) W[f][k] = x.length >= 20 ? (mean(x) - all) * Math.min(1, x.length / 60) : 0 }; return W }
const W = fitOn(rows.filter(r => per(r.d) === 0))
console.log('\n■ 前半だけで決めた足し引き（%）'); for (const [f, m] of Object.entries(W)) console.log(' ', f, Object.entries(m).map(([k, v]) => `${k} ${v >= 0 ? '+' : ''}${v.toFixed(2)}`).join('  '))
const sc = r => Object.entries(F).reduce((s, [f, fn]) => s + (W[f][fn(r)] || 0), 0)
for (const p of [1, 2]) {
  const A = rows.filter(r => per(r.d) === p).map(r => ({ ...r, s: sc(r) })).sort((a, b) => a.s - b.s)
  const n = A.length, t = [A.slice(0, n / 3 | 0), A.slice(n / 3 | 0, 2 * n / 3 | 0), A.slice(2 * n / 3 | 0)]
  console.log(`■ ${p === 1 ? '後半' : '直近'}で確かめる（点の低い3分の1／真ん中／高い3分の1）`, t.map(x => `${mean(x.map(r => r.oc)).toFixed(2)}(${x.length}・勝ち${(x.filter(r => r.oc > 0).length / x.length * 100).toFixed(0)}%・−4%以下${(x.filter(r => r.oc <= -4).length / x.length * 100).toFixed(0)}%)`).join('／'))
}
