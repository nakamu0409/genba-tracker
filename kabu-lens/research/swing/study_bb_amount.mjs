// 自社株買いの総額が「20日平均の売買代金の何日分か」で、翌日の成績が変わるか（12/9 本人の希望：C の心配「総額が1日の売買代金より小さい」を検証だけ）
// 対象：自社株買い 良い条件1つ以上・決算と別の日・PDF で総額が読めたもの。TOPIX との差 − 0.2%。期間：前半／後半／直近
// 結果（12/9）：
//   1日分未満：寄指×1.04 で買えた日の寄り→引け −0.18(54)／+0.37(52)／−1.26(14)、勝ち45%・−4%以下7.5%。終値で買い→翌日の引け（PTS の形）+1.12／+3.95／+1.74
//   1〜2日分 ：−0.02(55)／+0.08(37)／+1.39(20)、勝ち52%・−4%以下3.6%。PTS の形 +0.64／+2.36／+2.16
//   2日分以上：+0.02(224)／+0.38(317)／+0.90(76)、勝ち55%・−4%以下4.4%。PTS の形 +3.27／+2.71／+3.22
// → 1日分未満は3つのうち2つ（前半・直近）で悪く、大負けも多いが、後半は同じか良い。直近は14回だけ。「弱い心配」としては残るが、確かめられたとは言えない。
//   PTS の形では 1〜2日分も弱く、分かれ目は「2日分」のほうが近い。決まりは変えない（本人の判断待ち）
import { readFileSync } from 'node:fs'
const base = new URL(".", import.meta.url).pathname
const { loadAll, mean, SPLIT_DATE } = await import(base + 'lib_signals.mjs')
const { parseBuybackPdf } = await import(new URL('../../../.claude/scripts/kabu-lens.mjs', import.meta.url).href)
const P = JSON.parse(readFileSync(base + '../buyback_pdfs.json', 'utf-8'))
const per = d => (d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2)
const { stocks, bench, events } = loadAll({ withSwing: false, withSmall: true })
const bi = new Map(bench.map((b, i) => [b.date, i]))
const G = {}
for (const e of events.filter(e => e.kind === 'buyback' && (e.score ?? 0) >= 1)) {
  const v = P[`${e.code}|${e.date}`]; if (!v?.text) continue
  const B = stocks[e.code].bars, c = B[e.i], x = B[e.i + 1]; if (!x || x.h === x.l) continue
  const k = bi.get(x.date), k0 = bi.get(c.date); if (k === undefined || k0 === undefined) continue
  const pb = parseBuybackPdf(v.text); const turn = stocks[e.code].turn[e.i]
  if (!pb.amount_oku || !turn) continue
  const days = pb.amount_oku * 1e8 / turn
  const g = days < 1 ? 'A_1日分未満' : days < 2 ? 'B_1〜2日分' : 'C_2日分以上'
  const p = per(x.date)
  const bmOC = (bench[k].c / bench[k].o - 1) * 100, bmCC = (bench[k].c / bench[k0].c - 1) * 100
  const bought = x.o <= c.c * 1.04
  const oc = bought ? (x.c / x.o - 1) * 100 - bmOC - 0.2 : null
  const cc = (x.c / c.c - 1) * 100 - bmCC - 0.2
  const r = ((G[g] ||= [[], [], []])[p]).push({ oc, cc })
}
const f = a => a.length ? (mean(a) >= 0 ? '+' : '') + mean(a).toFixed(2) : '—'
for (const g of Object.keys(G).sort()) {
  const L = G[g]
  console.log(g)
  console.log('  寄指×1.04 買えた日の寄り→引け', L.map(a => { const o = a.filter(r => r.oc != null).map(r => r.oc); return `${f(o)}(${o.length})` }).join(' ／ '))
  console.log('  寄指×1.04 1回あたり（買えない日0）', L.map(a => f(a.map(r => r.oc ?? 0))).join(' ／ '))
  console.log('  終値で買い→翌日の引け（PTSの形）', L.map(a => `${f(a.map(r => r.cc))}(${a.length})`).join(' ／ '))
  const all = L.flat(), o = all.filter(r => r.oc != null)
  console.log(`  寄り→引け 勝ち${(o.filter(r => r.oc > 0).length / o.length * 100).toFixed(0)}% −4%以下${(o.filter(r => r.oc <= -4).length / o.length * 100).toFixed(1)}%  終値→翌引け −4%以下${(all.filter(r => r.cc <= -4).length / all.length * 100).toFixed(1)}%`)
}
