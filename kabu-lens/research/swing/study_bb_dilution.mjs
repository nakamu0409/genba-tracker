// 自社株買いと同じ日に第三者割当（新しい株を出す）を発表した会社は、ふつうの自社株買いと同じに買ってよいか（12/8 本人の問い：ビジネスブレイン太田昭和 9658。第三者割当 387万株＝11.11% を出し、同じ株数を市場で買い戻す）
// 見分け方：A) 自社株買いの開示の本文（buyback_pdfs.json）に「第三者割当」「希薄化」がある、B) 同じ日の開示の表題（irevents・irevents2）に第三者割当・資本業務提携・新株式の発行がある（自己株式の処分は除く）
// 買い方：翌日の寄り（寄指＝終値×1.02 以下で買えた日だけ）→ その日の引け。TOPIX との差 − 0.2%。期間：前半／後半／直近
// 結果（12/8）：自社株買い全部 1,730件（買えた807）寄り→引け −0.00／+0.23／+0.77%。第三者割当・希薄化と同じ日は32件・買えたのは13件だけ（−0.55(3)／+1.85(9)／−0.10(1)、真ん中 +0.08%、勝ち9/13、+10.6%・+6.4% の2回が平均を押し上げ）。本文の「第三者割当」は株式報酬・ASR・新株予約権など中身がばらばらで、9658 と同じ「割当と同じ株数を市場で買い戻す」形は0件 → 数が足りず判断できない。悪い証拠も無いので決まりどおり買う（外さない）
import { readFileSync } from 'node:fs'
import { loadAll, mean } from './lib_signals.mjs'
const rd = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf-8'))
const pdfs = rd('../buyback_pdfs.json'), ir1 = rd('../irevents.json'), ir2 = rd('../irevents2.json')
const D = loadAll({ withSwing: false, withSmall: true })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const per = d => d < '2021-11-18' ? 0 : d < '2025-11-14' ? 1 : 2
const titles = (code, date) => [...(ir1[code] || []), ...(ir2[code] || [])].filter(r => r?.date === date).map(r => r.title || '')
const isTP = t => /(第三者割当|資本業務提携|新株式の発行|新株式発行)/.test(t) && !/自己株式の処分/.test(t)
const rows = []
for (const e of D.events) {
  if (e.kind !== 'buyback') continue
  const st = stocks[e.code]; if (!st) continue
  const B = st.bars, k = e.i + 1; if (k >= B.length) continue
  const o = B[k].o, c = B[k].c, c0 = B[e.i].c
  const j = bi.get(B[k].date); if (j === undefined || !(o > 0)) continue
  const bm = (bench[j].c / bench[j].o - 1) * 100
  const txt = pdfs[`${e.code}|${e.date}`]?.text || ''
  const a = /第三者割当/.test(txt.replace(/第三者割当による自己株式の処分/g, '')) || /希薄化/.test(txt)
  const tl = titles(e.code, e.date).filter(isTP)
  rows.push({ code: e.code, d: B[k].date, score: e.score, gap: (o / c0 - 1) * 100, inRule: o <= c0 * 1.02, oc: (c / o - 1) * 100 - bm - 0.2, flag: a || tl.length > 0, a, b: tl.length > 0, t: tl[0] || '' })
}
const show = (lab, A) => {
  const f = k => [0, 1, 2].map(p => { const x = A.filter(r => per(r.d) === p && r.inRule).map(r => r[k]); return `${x.length ? mean(x).toFixed(2) : '—'}(${x.length})` }).join('／')
  const g = A.map(r => r.gap).sort((x, y) => x - y)
  console.log(`■ ${lab}（${A.length}件・買えた ${A.filter(r => r.inRule).length}）寄り→引け ${f('oc')}  窓の真ん中 ${g.length ? g[g.length >> 1].toFixed(2) : '—'}%`)
}
show('自社株買い すべて', rows)
show('第三者割当などと同じ日（A か B）', rows.filter(r => r.flag))
show('  A 本文に第三者割当・希薄化', rows.filter(r => r.a))
show('  B 同じ日の表題', rows.filter(r => r.b))
show('それ以外', rows.filter(r => !r.flag))
for (const r of rows.filter(r => r.flag)) console.log(' ', r.code, r.d, 'score', r.score, 'gap', r.gap.toFixed(1), r.inRule ? `oc ${r.oc.toFixed(2)}` : '買えない', r.t.slice(0, 50))
