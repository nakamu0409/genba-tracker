// 12/15 本人「調べて」：経営統合・株式交換・合併の開示と同じ日に自社株買いを出した会社は、翌日どう動いたか（いよぎんHD：愛媛銀行の株式交換の最終合意と同じ日に 2%・200億円の自社株買い）
// 結果（12/15）：同じ日の例は10回だけで、8回は「株式交換の端数の買取り」など別物＝比べられる例は無い。銀行の自社株買い263回：寄り→引け +0.59%（2022年から179回 +0.78%・プラス60%、2021年まで +0.20%）。売買代金20億円以上の会社 1,011回 +0.20%、そのうち25日線より下 +0.09%。いよぎん自身の前の3回：+1.5／+5.4／−2.0%。
// 愛媛銀行÷いよぎんの値段の比：7/24 の基本合意の前 0.72 → 9月末 0.90 → 10月末 1.12 → 12/14 0.98。決まった比率 0.87 は市場の見込み（約0.98）より約11%いよぎんに有利。
// 開示の題名は irevents・irevents_more・irevents2・irhist_all を合わせる。値段は wide.json（売買の多い約1,400銘柄）。手数料は引かない。
// 比べる相手：同じ期間の自社株買い全部（同じ日に統合の開示が無いもの）
import { readFileSync } from 'node:fs'
const R = f => JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf-8'))
const wide = R('wide.json'), T = {}
for (const f of ['irevents.json', 'irevents_more.json', 'irevents2.json', 'irhist_all.json']) for (const [c, l] of Object.entries(R(f))) for (const r of l || []) { const k = `${c}|${r.date}`; (T[k] ||= new Set()).add(r.title || '') }
const BB = /自己株式(の)?取得に係る事項の決定|自己株式取得に係る事項の決定/, NG = /訂正|結果|終了|状況/
const MG = /株式交換|経営統合|合併/, MGNG = /訂正|延期|中止|完了|効力発生|結果|子会社(化)?の異動のみ/
const out = { mg: [], base: [] }
for (const [k, ts] of Object.entries(T)) {
  const [c, d] = k.split('|'); const tl = [...ts]
  if (!tl.some(t => BB.test(t) && !NG.test(t))) continue
  const B = wide[c]?.d; if (!B) continue
  const i = B.findIndex(b => b[0] > d); if (i < 1 || i + 5 >= B.length) continue
  const p = B[i - 1][4], o = B[i][1], cl = B[i][4], c5 = B[i + 4][4]
  const row = { c, d, name: wide[c].name, gap: (o / p - 1) * 100, oc: (cl / o - 1) * 100, cc: (cl / p - 1) * 100, d5: (c5 / o - 1) * 100, mtitle: tl.find(t => MG.test(t) && !MGNG.test(t)) }
  ;(row.mtitle ? out.mg : out.base).push(row)
}
const m = a => a.length ? (a.reduce((s, x) => s + x, 0) / a.length).toFixed(2) : '-'
const md = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)].toFixed(2) : '-' }
for (const [n, a] of [['統合・株式交換・合併と同じ日', out.mg], ['ほかの自社株買い全部', out.base]]) {
  console.log(`${n}：${a.length}回  窓（前日終値→寄り）平均 ${m(a.map(r => r.gap))}%・真ん中 ${md(a.map(r => r.gap))}%  寄り→引け 平均 ${m(a.map(r => r.oc))}%・プラス ${(a.filter(r => r.oc > 0).length / a.length * 100).toFixed(0)}%  前日終値→引け ${m(a.map(r => r.cc))}%  寄り→5日後 ${m(a.map(r => r.d5))}%`)
}
for (const r of out.mg.sort((a, b) => a.d.localeCompare(b.d))) console.log(`  ${r.d} ${r.c} ${r.name}：窓 ${r.gap.toFixed(1)}%・寄り→引け ${r.oc.toFixed(1)}%・5日 ${r.d5.toFixed(1)}%｜${r.mtitle.slice(0, 50)}`)

// 比べられる例がほぼ無いので（上の10回の多くは端数の買取りで別物）、銀行の自社株買い・大きい会社の自社株買いの成績も見る
const jm = R('jq_master.json'), M = {}
for (const x of [...(jm.first || []), ...(jm.last || [])]) M[String(x.Code).slice(0, 4)] = x
const tov = r => { const B = wide[r.c].d, i = B.findIndex(b => b[0] > r.d); const s = B.slice(Math.max(0, i - 21), i - 1); return s.reduce((a, b) => a + b[4] * b[5], 0) / (s.length || 1) }
const show = (n, a) => console.log(`${n}：${a.length}回  窓 平均 ${m(a.map(r => r.gap))}%・真ん中 ${md(a.map(r => r.gap))}%  寄り→引け 平均 ${m(a.map(r => r.oc))}%・プラス ${(a.filter(r => r.oc > 0).length / (a.length || 1) * 100).toFixed(0)}%  寄り→5日後 ${m(a.map(r => r.d5))}%`)
const all = [...out.base, ...out.mg]
const bank = all.filter(r => M[r.c]?.S17Nm === '銀行')
show('銀行の自社株買い', bank)
show('銀行・2021年まで', bank.filter(r => r.d < '2022-01-01'))
show('銀行・2022年から', bank.filter(r => r.d >= '2022-01-01'))
show('売買代金20億円以上の会社', all.filter(r => tov(r) >= 2e9))
show('売買代金20億円以上・25日線より下', all.filter(r => { if (tov(r) < 2e9) return false; const B = wide[r.c].d, i = B.findIndex(b => b[0] > r.d), s = B.slice(i - 25, i).map(b => b[4]); return s.length === 25 && B[i - 1][4] < s.reduce((a, b) => a + b, 0) / 25 }))
for (const r of bank.filter(r => r.d >= '2025-06-01').sort((a, b) => a.d.localeCompare(b.d))) console.log(`  ${r.d} ${r.c} ${r.name}：窓 ${r.gap.toFixed(1)}%・寄り→引け ${r.oc.toFixed(1)}%・5日 ${r.d5.toFixed(1)}%`)
