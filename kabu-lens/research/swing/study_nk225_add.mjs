// 日経平均の新規採用（12/10 本人「入れ替えの検証やってみて」。HANDOFF の候補3）
// 採用の一覧：Wikipedia「日経平均株価」の構成銘柄除外および採用の歴史（年と社名だけ）。発表日：株探の材料ニュース（定期見直しの9月初め・3月初めを読んだ）
// 入力：../nk225_events.json＝[{code, name, ann（発表の日。引け後の発表）, eff（採用の日）}]（gitignore しない小さい表）
// 見る形（1306 との差%）：①発表の翌日 寄り→引け ②翌日の寄りで買い、採用の前の日の引けで売る（指数の買いは採用の前の日の引けに入る）
//   ③発表の前の20日（先回り）④採用の日の引け→5日後（採用の後の戻り）⑤発表の日の引け→翌日の寄り（PTS で買えたら）
import { readFileSync } from 'node:fs'
import { loadAll, mean } from './lib_signals.mjs'
const D = loadAll({ withSwing: false, withSmall: true })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const ev = JSON.parse(readFileSync(new URL('../nk225_events.json', import.meta.url), 'utf-8'))
const rel = (st, i0, p0, i1, p1) => { const a = bi.get(st.bars[i0].date), b = bi.get(st.bars[i1].date); if (a === undefined || b === undefined) return null; return (p1 / p0 - 1) * 100 - (bench[b][p1 === st.bars[i1].o ? 'o' : 'c'] / bench[a][p0 === st.bars[i0].o ? 'o' : 'c'] - 1) * 100 }
const R = { gap: [], oc1: [], toEff: [], pre20: [], post5: [], effDay: [] }
const rows = []
for (const e of ev) {
  const st = stocks[e.code]; if (!st) { rows.push(`${e.code} ${e.name}：日足なし`); continue }
  const ia = st.bars.findIndex(b => b.date >= e.ann); if (ia < 0 || st.bars[ia].date !== e.ann) { rows.push(`${e.code} ${e.name}：発表日 ${e.ann} の足なし`); continue }
  const i1 = ia + 1, ie = st.bars.findIndex(b => b.date >= e.eff)
  if (!st.bars[i1] || ie < 0) { rows.push(`${e.code} ${e.name}：足が足りない`); continue }
  const A = st.bars[ia], N = st.bars[i1]
  const ba = bi.get(A.date), bn = bi.get(N.date), bp = bi.get(st.bars[ie - 1].date), be = bi.get(st.bars[ie].date)
  const gap = (N.o / A.c - 1) * 100 - (bench[bn].o / bench[ba].c - 1) * 100
  const oc1 = (N.c / N.o - 1) * 100 - (bench[bn].c / bench[bn].o - 1) * 100
  const toEff = (st.bars[ie - 1].c / N.o - 1) * 100 - (bench[bp].c / bench[bn].o - 1) * 100
  const pre20 = ia >= 20 ? (A.c / st.bars[ia - 20].c - 1) * 100 - (bench[ba].c / bench[bi.get(st.bars[ia - 20].date)].c - 1) * 100 : null
  const i5 = Math.min(ie + 5, st.bars.length - 1), b5 = bi.get(st.bars[i5].date)
  const post5 = (st.bars[i5].c / st.bars[ie - 1].c - 1) * 100 - (bench[b5].c / bench[bp].c - 1) * 100
  const effDay = (st.bars[ie].c / st.bars[ie - 1].c - 1) * 100 - (bench[be].c / bench[bp].c - 1) * 100
  for (const [k, v] of Object.entries({ gap, oc1, toEff, pre20, post5, effDay })) if (v != null) R[k].push(v)
  rows.push(`${e.code} ${e.name}（発表 ${e.ann}・採用 ${e.eff}、${ie - i1}日）：先回り20日 ${pre20?.toFixed(1)}%・翌朝の窓 ${gap.toFixed(1)}%・翌日 寄り→引け ${oc1.toFixed(1)}%・寄り→採用の前の日の引け ${toEff.toFixed(1)}%・採用の後5日 ${post5.toFixed(1)}%`)
}
rows.forEach(r => console.log(r))
const s = a => `${a.length}回 平均 ${mean(a) >= 0 ? '+' : ''}${mean(a).toFixed(2)}%・真ん中 ${[...a].sort((x, y) => x - y)[a.length >> 1].toFixed(2)}%・プラス ${Math.round(a.filter(x => x > 0).length / a.length * 100)}%`
console.log('■ まとめ（1306 との差）')
for (const [k, l] of [['pre20', '発表の前の20日（先回り）'], ['gap', '発表の日の引け→翌朝の寄り（PTS で買えたら）'], ['oc1', '翌日の寄り→引け'], ['toEff', '翌日の寄りで買い→採用の前の日の引けで売る'], ['effDay', '採用の日（前の日の引け→引け）'], ['post5', '採用の前の日の引け→採用の5日後']]) console.log(`  ${l}：${s(R[k])}`)
