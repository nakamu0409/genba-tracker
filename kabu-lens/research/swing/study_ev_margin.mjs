// 12/18 本人の問い（ノリタケ：信用倍率 48倍で、自社株買いの翌日に伸びなかった。信用倍率は効く？）：
// 自社株買い・増配を寄指（自社株買い×1.04・増配×1.02）で買えた回の 寄り→引け（1306比%）を、発表の日に分かっている信用残で分ける
// 信用残は ../supply_margin.json（2021-03〜、週ごと。金曜の値を3営業日あとから使う）。倍率＝買い残÷売り残、日数＝買い残÷20日平均の出来高
// 使い方: node --max-old-space-size=7000 kabu-lens/research/swing/study_ev_margin.mjs
import { readFileSync } from 'node:fs'
import { loadAll, SPLIT_DATE } from './lib_signals.mjs'
const BBs = '2025-11-14', per = d => (d < SPLIT_DATE ? 0 : d < BBs ? 1 : 2)
const D = loadAll({ withSwing: false })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const bd = bench.map(b => b.date)
const shift = (dt, n) => { const k = bd.findIndex(x => x >= dt); return k < 0 || k + n >= bd.length ? '9999' : bd[k + n] }
const raw = JSON.parse(readFileSync(new URL('../supply_margin.json', import.meta.url), 'utf-8'))
const M = {}
for (const [c, rows] of Object.entries(raw)) M[c] = rows.map(([dt, , sell, buy]) => ({ k: shift(dt, 3), sell, buy })).sort((a, b) => (a.k < b.k ? -1 : 1))
const mAt = (code, date, back = 0) => { const a = M[code]; if (!a) return null; let j = -1; for (let q = 0; q < a.length; q++) { if (a[q].k <= date) j = q; else break } return j - back >= 0 ? a[j - back] : null }
const rows = []
for (const e of D.events) {
  if (e.kind !== 'buyback' && e.kind !== 'divup') continue
  const st = stocks[e.code], x = st.bars[e.i + 1]; if (!x) continue
  const lim = e.close * (e.kind === 'buyback' ? 1.04 : 1.02)
  if (x.o > lim || x.h === x.l) continue
  const m = mAt(e.code, e.date); if (!m) continue
  const k = bi.get(x.date); if (k === undefined) continue
  let v = 0; for (let j = e.i - 19; j <= e.i; j++) v += st.bars[j].v
  const m4 = mAt(e.code, e.date, 4)
  const chg = m4 && m4.buy > 0 ? (m.buy / m4.buy - 1) * 100 : null
  const ratio = m.sell > 0 ? m.buy / m.sell : Infinity, days = m.buy / (v / 20)
  rows.push({ kind: e.kind, good: e.kind === 'buyback' ? (e.score ?? 0) >= 1 : true, date: x.date, ratio, days, chg, gap: (x.o / e.close - 1) * 100, r: (x.c / x.o - 1) * 100 - (bench[k].c / bench[k].o - 1) * 100 })
}
const av = a => a.length ? (a.reduce((s, v) => s + v, 0) / a.length).toFixed(2) : '—'
const show = (name, a) => { const g = [0, 1, 2].map(p => a.filter(r => per(r.date) === p).map(r => r.r)); console.log(`  ${name}: ${g.map(x => `${av(x)}（${x.length}）`).join('／')}・勝ち ${Math.round(a.filter(r => r.r > 0).length / (a.length || 1) * 100)}%`) }
console.log(`${rows.length}件（${rows.map(r => r.date).sort()[0]}〜）。寄り→引け 1306比% 前半／後半／直近（件数）`)
for (const kind of ['buyback', 'divup']) {
  const A = rows.filter(r => r.kind === kind)
  console.log(`\n■ ${kind}：信用倍率`)
  show('全部', A)
  for (const [n, lo, hi] of [['2倍未満', 0, 2], ['2〜5倍', 2, 5], ['5〜15倍', 5, 15], ['15〜40倍', 15, 40], ['40倍以上（売り残0を除く）', 40, 1e9], ['売り残0', Infinity, Infinity]]) show(n, A.filter(r => lo === Infinity ? r.ratio === Infinity : r.ratio >= lo && r.ratio < hi))
  console.log(`■ ${kind}：買い残が20日平均の出来高の何日分か`)
  for (const [n, lo, hi] of [['1日分未満', 0, 1], ['1〜3日分', 1, 3], ['3〜10日分', 3, 10], ['10日分以上', 10, 1e9]]) show(n, A.filter(r => r.days >= lo && r.days < hi))
}
// 12/18 本人の問い2：買い残が出来高の何日分か を細かく、と 4週前からの買い残の増減、寄りの高さとの組み合わせ（自社株買い）
{
  const A = rows.filter(r => r.kind === 'buyback')
  console.log('\n■■ 自社株買い：買い残÷20日平均の出来高（細かく）')
  for (const [n, lo, hi] of [['0.25日分未満', 0, 0.25], ['0.25〜0.5日分', 0.25, 0.5], ['0.5〜1日分', 0.5, 1], ['1〜2日分', 1, 2], ['2日分以上', 2, 1e9]]) show(n, A.filter(r => r.days >= lo && r.days < hi))
  console.log('■■ 自社株買い：買い残の4週前からの増減')
  for (const [n, f] of [['−10%以下（減っている）', r => r.chg !== null && r.chg <= -10], ['−10〜+10%', r => r.chg !== null && r.chg > -10 && r.chg < 10], ['+10%以上（増えている）', r => r.chg !== null && r.chg >= 10]]) show(n, A.filter(f))
  console.log('■■ 自社株買い：寄りが前日比+3%以上の回')
  const G = A.filter(r => r.gap >= 3)
  show('全部', G)
  for (const [n, lo, hi] of [['0.5日分未満', 0, 0.5], ['0.5〜1日分', 0.5, 1], ['1日分以上', 1, 1e9]]) show(n, G.filter(r => r.days >= lo && r.days < hi))
  show('買い残が減っている（−10%以下）', G.filter(r => r.chg !== null && r.chg <= -10))
}
