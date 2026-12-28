// 決算短信の中だけの増配（別の「増配」の開示が無く、来期の配当予想が今期の実績より多い）を、決算と同じ日の増配（kday_divup）と同じ買い方で買うと稼げるか
// （12/14 本人の問い：グッドコムアセット・のむら産業が候補に出なかったのはなぜか → 表題に「増配」が無く、決算短信の中だけの増配だったため）
// jq_fins（2024-08〜2026-08 の約2年）の通期の決算（15時以降の発表）。来期の年間配当予想 NxFDivAnn と今期の実績 DivAnn を比べる
// 買い方：翌営業日の寄りが前の日の終値×1.10以下なら寄りで買い、引けで売る（★決算増配と同じ）。全体（1306）との差%・手数料0.2%込み。20日平均の売買代金5,000万円以上
// 分け方：来期の配当予想が増える／同じ／減る。増える組は、来期の営業益予想が増える（増収増益の見通し）かでも分ける。期間：前半（〜2025-08-31）／後半
// 結果（12/14。寄り→引けの全体との差、前半／後半）：来期の配当予想が増える +0.17／−0.02%（561／665回・勝ち48／50%）、同じ −0.22／−0.59%、
//   増える・営業益も増える +0.21／−0.11%、10%以上増える・営業益も増える +0.22／+0.11%（220／247回）。★決算増配（表題に増配がある開示、2年 +0.44%）より弱く、後半はほぼ0。
//   → 決算短信の中だけの増配は候補に足さない（増配の開示を別に出す会社のほうが強い）。10%以上・増益の組は小さくプラスなので、データが増えたら見直す
import { readFileSync } from 'node:fs'
import { loadAll, mean, fmt } from './lib_signals.mjs'
const fins = JSON.parse(readFileSync(new URL('../jq_fins.json', import.meta.url), 'utf-8'))
const { stocks, bench } = loadAll({ withSwing: false, withSmall: true })
const bi = new Map(bench.map((b, i) => [b.date, i]))
const G = {}
const add = (g, p, v, gap) => { const x = (G[g] ||= [[], []]); x[p].push([v, gap]) }
for (const day of Object.values(fins)) for (const r of day) {
  if (!/^FYFinancialStatements/.test(r.DocType) || r.DiscTime < '15:00') continue
  const code = r.Code.slice(0, 4), st = stocks[code]; if (!st) continue
  const a = parseFloat(r.DivAnn), f = parseFloat(r.NxFDivAnn); if (!Number.isFinite(a) || !Number.isFinite(f) || r.NxFDivAnn === '' || r.DivAnn === '') continue
  const B = st.bars, i = B.findIndex(b => b.date >= r.DiscDate); if (i < 21 || B[i].date !== r.DiscDate || !B[i + 1]) continue
  let t = 0; for (let k = i - 19; k <= i; k++) t += B[k].c * B[k].v; if (t / 20 < 5e7) continue
  const n = B[i + 1], gap = (n.o / B[i].c - 1) * 100; if (gap > 10) continue
  const k0 = bi.get(n.date); if (k0 === undefined) continue
  const v = (n.c / n.o - 1) * 100 - (bench[k0].c / bench[k0].o - 1) * 100 - 0.2
  const p = r.DiscDate < '2025-09-01' ? 0 : 1
  const op = parseFloat(r.OP), fop = parseFloat(r.NxFOP)
  const g = f > a ? '増える' : f === a ? '同じ' : '減る'
  add('来期の配当予想が' + g, p, v, gap)
  if (f > a && a > 0) add('増える（今期も配当あり）', p, v, gap)
  if (f > a && a > 0 && Number.isFinite(op) && Number.isFinite(fop) && fop > op) add('増える・来期の営業益予想も増える', p, v, gap)
  if (f > a && a > 0 && Number.isFinite(op) && Number.isFinite(fop) && fop > op && (f / a - 1) >= 0.1) add('10%以上増える・営業益も増える', p, v, gap)
}
const s = a => a.length ? `寄り→引け ${fmt(mean(a.map(x => x[0])))}%・勝${Math.round(a.filter(x => x[0] > 0).length / a.length * 100)}%・窓 ${fmt(mean(a.map(x => x[1])))}%(${a.length})` : '-'
for (const [g, x] of Object.entries(G).sort()) console.log(g.padEnd(30), x.map(s).join(' ／ '))
