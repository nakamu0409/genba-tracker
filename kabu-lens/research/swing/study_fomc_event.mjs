// FOMC の結果発表の前の日は、企業の行動の翌朝の買いが弱いか（12/10 本人の問い：12/9 の GO は深夜の FOMC 前に売られ、12/10 に戻した）
// FOMC の発表は米国の午後2時＝日本の翌朝3〜4時。日本の「その日（米国の日付と同じ日）」の取引は発表の前、翌営業日が発表の後
// 企業の行動（lib_signals の events。15:00以降・決算と別の日）を、翌朝の寄指（自社株買い×1.04・ほか×1.02）で買えた回の寄り→引け（1306 との差%）を
//   買う日＝FOMC の前の日（米国の日付と同じ日）／後の日（翌営業日）／ほか で比べる。あわせて発表の夜の窓（終値→寄り）と、1306 自身の寄り→引け
// 結果（12/10。寄指で買えた回の寄り→引け、1306 との差、前半／後半／直近）：
//   FOMC の前の日 +0.88／+0.50／−0.46%（16／34／9回。全部 +0.46%・勝ち58%）、後の日 −0.19／+0.34／−0.50%（18／21／10回。全部 −0.02%・−4%以下 10%）、ほかの日 +0.23／+0.39／+0.41%
//   1306 自身の寄り→引け：前の日 +0.07%、後の日 −0.19%（ほかの日 0.00%）。夜の窓は前の日 +2.89%・後の日 +3.39%・ほか +2.70%
//   → 「FOMC の前の日は怖くて売られる」は10年では見えない（むしろ良い）。直近の9回だけ弱い。弱いのは発表の後の日（朝高く寄って引けにかけて下げやすい）。ただ回数が少なく、決まりを変えるほどではない
import { loadAll, mean, SPLIT_DATE } from './lib_signals.mjs'
const FOMC = `2017-02-01 2017-03-15 2017-05-03 2017-06-14 2017-07-26 2017-09-20 2017-11-01 2017-12-13
2018-01-31 2018-03-21 2018-05-02 2018-06-13 2018-08-01 2018-09-26 2018-11-08 2018-12-19
2019-01-30 2019-03-20 2019-05-01 2019-06-19 2019-07-31 2019-09-18 2019-10-30 2019-12-11
2020-01-29 2020-03-03 2020-03-15 2020-04-29 2020-06-10 2020-07-29 2020-09-16 2020-11-05 2020-12-16
2021-01-27 2021-03-17 2021-04-28 2021-06-16 2021-07-28 2021-09-22 2021-11-03 2021-12-15
2022-01-26 2022-03-16 2022-05-04 2022-06-15 2022-07-27 2022-09-21 2022-11-02 2022-12-14
2023-02-01 2023-03-22 2023-05-03 2023-06-14 2023-07-26 2023-09-20 2023-11-01 2023-12-13
2024-01-31 2024-03-20 2024-05-01 2024-06-12 2024-07-31 2024-09-18 2024-11-07 2024-12-18
2025-01-29 2025-03-19 2025-05-07 2025-06-18 2025-07-30 2025-09-17 2025-10-29 2025-12-10
2026-01-28 2026-03-18 2026-04-29 2026-06-17 2026-07-29 2026-09-16 2026-10-28 2026-12-09`.split(/\s+/)
const BB = '2025-11-14'
const D = loadAll({ withSwing: false, withSmall: true })
const { stocks, bench, events } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const dates = bench.map(b => b.date)
// 日本の取引日で：FOMC の米国の日付と同じ日か、その日が休みならその前の取引日＝「前の日」。その次の取引日＝「後の日」
const pre = new Set(), post = new Set()
for (const f of FOMC) {
  let k = dates.findIndex(d => d > f) - 1; if (k < 0) continue
  pre.add(dates[k]); if (dates[k + 1]) post.add(dates[k + 1])
}
const per = d => d < SPLIT_DATE ? '前半' : d < BB ? '後半' : '直近'
const R = {}
const push = (k, v) => (R[k] ||= []).push(v)
for (const e of events) {
  if (e.kday) continue
  const st = stocks[e.code], n = st.bars[e.i + 1]; if (!n || n.h === n.l) continue
  const k = bi.get(n.date); if (k === undefined || !bench[k - 1]) continue
  const lim = e.close * (e.kind === 'buyback' ? 1.04 : 1.02)
  const g = pre.has(n.date) ? 'FOMC の前の日' : post.has(n.date) ? 'FOMC の後の日' : 'ほかの日'
  const gap = (n.o / e.close - 1) * 100 - (bench[k].o / bench[k - 1].c - 1) * 100
  push(`gap|${g}`, gap)
  if (n.o > lim) continue
  const oc = (n.c / n.o - 1) * 100 - (bench[k].c / bench[k].o - 1) * 100
  const raw = (n.c / n.o - 1) * 100
  push(`${g}|${per(n.date)}`, { oc, raw })
  push(`${g}|全部`, { oc, raw })
}
const f = a => a?.length ? `${a.length}回 ${mean(a.map(x => x.oc)) >= 0 ? '+' : ''}${mean(a.map(x => x.oc)).toFixed(2)}%（そのままの値動き ${mean(a.map(x => x.raw)).toFixed(2)}%・勝ち${Math.round(a.filter(x => x.raw > 0).length / a.length * 100)}%・−4%以下 ${Math.round(a.filter(x => x.raw <= -4).length / a.length * 100)}%）` : '—'
console.log('■ 企業の行動を翌朝の寄指で買い、その日の引けで売る（1306 との差）')
for (const g of ['FOMC の前の日', 'FOMC の後の日', 'ほかの日']) {
  console.log(`  ${g}：全部 ${f(R[`${g}|全部`])}`)
  console.log('     ' + ['前半', '後半', '直近'].map(p => `${p} ${f(R[`${g}|${p}`])}`).join(' ／ '))
}
console.log('■ 発表の夜→翌朝の寄りの窓（1306 との差。PTS で買う形の目安）')
for (const g of ['FOMC の前の日', 'FOMC の後の日', 'ほかの日']) { const a = R[`gap|${g}`] || []; console.log(`  ${g}：${a.length}回 平均 ${mean(a).toFixed(2)}%`) }
console.log('■ 1306 自身の寄り→引け')
for (const [g, S] of [['FOMC の前の日', pre], ['FOMC の後の日', post]]) {
  const a = bench.map((b, i) => S.has(b.date) ? (b.c / b.o - 1) * 100 : null).filter(x => x != null)
  const o = bench.map((b, i) => !pre.has(b.date) && !post.has(b.date) ? (b.c / b.o - 1) * 100 : null).filter(x => x != null)
  console.log(`  ${g}：${a.length}日 平均 ${mean(a).toFixed(3)}%（ほかの日 ${mean(o).toFixed(3)}%）`)
}
