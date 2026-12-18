// 12/18 本人の問い（ノリタケが伸びなかった理由）：自社株買い（良い条件2つ以上・割合込み）の寄り→引け（1306比%）を、ノリタケの特徴ごとに分ける
// ノリタケ：寄り +4.1%（寄指 ×1.04 のすぐ上）・売買代金 約6.3億円・発表までの5日 +1%・25日線から+3%・割合4%・日経平均が大きく上げた日
// 使い方: node --max-old-space-size=7000 kabu-lens/research/swing/study_bb_noritake.mjs
import { readFileSync } from 'node:fs'
import { loadAll, SPLIT_DATE } from './lib_signals.mjs'
const BBs = '2025-11-14', per = d => (d < SPLIT_DATE ? 0 : d < BBs ? 1 : 2)
const D = loadAll({ withSwing: false })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
let BBD = {}; try { BBD = JSON.parse(readFileSync(new URL('../bb_detail.json', import.meta.url), 'utf-8')) } catch {}
const rows = []
for (const e of D.events) {
  if (e.kind !== 'buyback') continue
  const pct = BBD[`${e.code}|${e.date}|${e.time}`]?.pct ?? 0
  if ((e.score ?? 0) + (pct >= 2 ? 1 : 0) < 2) continue
  const st = stocks[e.code], B = st.bars, x = B[e.i + 1]; if (!x || x.h === x.l || e.i < 25) continue
  const k = bi.get(x.date); if (k === undefined || k < 1) continue
  const gap = (x.o / e.close - 1) * 100
  const m = (bench[k].c / bench[k].o - 1) * 100, mg = (bench[k].o / bench[k - 1].c - 1) * 100
  let s25 = 0; for (let j = e.i - 24; j <= e.i; j++) s25 += B[j].c
  rows.push({ date: x.date, gap, turn: st.turn[e.i], pct, r5: (B[e.i].c / B[e.i - 5].c - 1) * 100, dev25: (B[e.i].c / (s25 / 25) - 1) * 100, mkt: m, mgap: mg, r: (x.c / x.o - 1) * 100 - m, abs: (x.c / x.o - 1) * 100 })
}
const av = a => a.length ? (a.reduce((s, v) => s + v, 0) / a.length).toFixed(2) : '—'
const show = (n, a) => { const g = [0, 1, 2].map(p => a.filter(r => per(r.date) === p).map(r => r.r)); console.log(`  ${n}: ${g.map(x => `${av(x)}（${x.length}）`).join('／')}・勝ち ${Math.round(a.filter(r => r.r > 0).length / (a.length || 1) * 100)}%`) }
console.log('自社株買い（良い条件2つ以上）・寄り→引け 1306比% 前半／後半／直近（件数）。寄りが終値×1.04 以下（今の寄指で買える）')
const A = rows.filter(r => r.gap <= 4)
show('全部', A)
console.log('■ 寄りの高さ'); for (const [n, lo, hi] of [['0%以下', -99, 0], ['0〜2%', 0, 2], ['2〜3%', 2, 3], ['3〜4%（ノリタケは4.1%）', 3, 4.01]]) show(n, A.filter(r => r.gap > lo && r.gap <= hi))
console.log('■ 売買代金'); for (const [n, lo, hi] of [['1億未満', 0, 1e8], ['1〜3億', 1e8, 3e8], ['3〜10億（ノリタケ）', 3e8, 1e9], ['10億以上', 1e9, 1e99]]) show(n, A.filter(r => r.turn >= lo && r.turn < hi))
console.log('■ 相場の寄り（1306 の前日終値→寄り）'); for (const [n, lo, hi] of [['−1%以下', -99, -1], ['−1〜+1%', -1, 1], ['+1%以上（12/18 は大きく窓を開けた日）', 1, 99]]) show(n, A.filter(r => r.mgap > lo && r.mgap <= hi))
console.log('■ 組み合わせ：寄り +3%以上 かつ 売買代金3億以上'); show('当てはまる', A.filter(r => r.gap > 3 && r.turn >= 3e8)); show('寄り+3%以上で3億未満', A.filter(r => r.gap > 3 && r.turn < 3e8))
// 12/18 本人の問い2（PTS で買えた日は、寄りで売ったほうがよい日もある？）：寄指の上限に関係なく、寄りの高さごとの 寄り→引け（そのままの% と 1306比%）。
// PTS で先に買っていれば、寄りで売る＝寄りの値段で決まる／引けで売る＝寄り→引けの分が足される。寄り→引けがマイナスの組は寄りで売るほうが良い
{
  const R = rows
  console.log('\n■■ 良い条件2つ以上の自社株買い：寄りの高さごとの 寄り→引け（そのまま% 前半／後半／直近（件数）・1306比 全期間・下がった割合）')
  for (const [n, lo, hi] of [['0〜2%', 0, 2], ['2〜4%', 2, 4], ['4〜6%', 4, 6], ['6〜10%', 6, 10], ['10%以上', 10, 999]]) {
    const a = R.filter(r => r.gap > lo && r.gap <= hi)
    const g = [0, 1, 2].map(p => a.filter(r => per(r.date) === p).map(r => r.abs))
    console.log(`  寄り ${n}: ${g.map(x => `${av(x)}（${x.length}）`).join('／')}・1306比 ${av(a.map(r => r.r))}・下がった ${Math.round(a.filter(r => r.abs < 0).length / (a.length || 1) * 100)}%`)
  }
}
