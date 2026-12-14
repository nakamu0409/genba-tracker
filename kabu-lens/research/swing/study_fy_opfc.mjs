// 本決算で来期の営業益予想が大きく伸びる会社を、翌日の寄りで買うと稼げるか（12/14 本人の問い：グッドコムアセット 来期の営業益予想 +94%）
// jq_fins（約2年）の通期の決算（15時以降の発表）。来期の営業益予想 NxFOP と今期の実績 OP を比べる（今期が黒字のときだけ）
// 買い方：翌営業日の寄り（前の日の終値×1.10以下）で買い、その日の引け／5日後の引けで売る。全体（1306）との差%・手数料0.2%込み。20日平均の売買代金5,000万円以上
// 期間：前半（〜2025-08-31）／後半
// 結果（12/14。前半／後半）：来期の営業益予想+80%以上 当日 +0.74／−0.56%・5日 +0.05／−1.48%（72／59回）、+50〜80% −1.26／−1.98%。
//   +50%以上で翌朝の窓が0〜3%（PTSで少し上がっている形）：当日 −0.74／−1.37%・5日 −1.12／−2.18%（31／22回）。→ 大きな増益予想だけで翌朝買うのは負け。候補に足さない
import { readFileSync } from 'node:fs'
import { loadAll, mean, fmt } from './lib_signals.mjs'
const fins = JSON.parse(readFileSync(new URL('../jq_fins.json', import.meta.url), 'utf-8'))
const { stocks, bench } = loadAll({ withSwing: false, withSmall: true })
const bi = new Map(bench.map((b, i) => [b.date, i]))
const G = {}
const add = (g, p, v) => { const x = (G[g] ||= [[], []]); x[p].push(v) }
for (const day of Object.values(fins)) for (const r of day) {
  if (!r || !/^FYFinancialStatements/.test(r.DocType) || r.DiscTime < '15:00') continue
  const code = r.Code.slice(0, 4), st = stocks[code]; if (!st) continue
  const op = parseFloat(r.OP), fop = parseFloat(r.NxFOP); if (!(op > 0) || !Number.isFinite(fop) || r.NxFOP === '') continue
  const B = st.bars, i = B.findIndex(b => b.date >= r.DiscDate); if (i < 21 || B[i].date !== r.DiscDate || !B[i + 6]) continue
  let t = 0; for (let k = i - 19; k <= i; k++) t += B[k].c * B[k].v; if (t / 20 < 5e7) continue
  const n = B[i + 1], gap = (n.o / B[i].c - 1) * 100; if (gap > 10) continue
  const k0 = bi.get(n.date), k5 = bi.get(B[i + 5].date); if (k0 === undefined || k5 === undefined) continue
  const d1 = (n.c / n.o - 1) * 100 - (bench[k0].c / bench[k0].o - 1) * 100 - 0.2
  const d5 = (B[i + 5].c / n.o - 1) * 100 - (bench[k5].c / bench[k0].o - 1) * 100 - 0.2
  const p = r.DiscDate < '2025-09-01' ? 0 : 1, g = (fop / op - 1) * 100
  const grp = g >= 80 ? '①+80%以上' : g >= 50 ? '②+50〜80%' : g >= 20 ? '③+20〜50%' : g >= 0 ? '④0〜+20%' : '⑤減益予想'
  add(grp, p, [d1, d5, gap])
  if (g >= 50 && gap >= 0 && gap <= 3) add(grp.slice(0, 1) + '+50%以上・窓0〜3%', p, [d1, d5, gap])
}
const s = a => a.length ? `当日 ${fmt(mean(a.map(x => x[0])))}%・勝${Math.round(a.filter(x => x[0] > 0).length / a.length * 100)}% 5日 ${fmt(mean(a.map(x => x[1])))}% 窓 ${fmt(mean(a.map(x => x[2])))}%(${a.length})` : '-'
for (const [g, x] of Object.entries(G).sort()) console.log(g.padEnd(22), x.map(s).join(' ／ '))
