// 企業の行動の買い方を種類ごとに決める（12/9 本人の希望：PTS か、寄りか、寄り後15分か、寄指 ×1.02／×1.04／×1.08 か）
// A) 寄指の上限（日足10年）：上限以下で寄れば寄りで買い引けで売る。候補1件あたり（買えない回は0）と、買えた1回あたり。TOPIX との差 − 0.2%
// B) 寄りで買う／10:00 で買う（60分足・約2年。10:00 の値段も同じ上限以下のときだけ）
// C) 9:15 で買う（5分足・約3か月。件数が少ないので参考）
// 種類：増配／自社株買い 良い条件1つ／2つ以上（割合5%未満）／割合5%以上。期間：前半／後半／直近（B・C は 前半／後半＝2025-06-01 で分ける）
import { readFileSync } from 'node:fs'
// 結果（12/9。候補1件あたり＝買えない回は0、前半／後半／直近）：増配 ×1.02 +0.15／+0.09／+0.00（×1.04 +0.11／−0.04／−0.14、×1.08 +0.15／+0.01／−0.28）。自社株買い良い条件2つ以上 ×1.02 +0.17／+0.20／+0.52、×1.04 +0.13／+0.31／+0.46、×1.08 −0.05／+0.34／+0.46。小さめの大きい（2%以上・売買代金3億未満）×1.02 +0.07／+0.37／+0.41、×1.04 +0.01／+0.27／+0.45、×1.08 +0.24／+0.59／+0.50（一番良い）。割合5%以上（売買代金3億以上）×1.04 +0.14／+0.11／+0.77、×1.08 −0.58／+0.19／+1.28。
// 60分足（2年）：どの種類も 10:00 で買うと寄りで買うより悪い（例 良い条件2つ ×1.04 寄り +0.77／+0.90、10:00 +0.01／−0.15）。5分足（3か月）の 9:15 も寄りより良くない。→ 今の上限（増配×1.02・自社株買い×1.04・小さめの大きい×1.08）と「寄りで買う」はデータどおり。PTS は過去のデータが無く、本番の記録（--with-pts）で数える
import { loadAll, mean } from './lib_signals.mjs'
const rd = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf-8'))
const det = rd('../bb_detail.json'), hour = rd('../day/hour.json'), five = rd('../day/five.json')
const D = loadAll({ withSwing: false, withSmall: true })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const per = d => d < '2021-11-18' ? 0 : d < '2025-11-14' ? 1 : 2
const t20 = (st, i) => { let s = 0; for (let x = Math.max(0, i - 19); x <= i; x++) s += st.turn[x] || 0; return s / 20 }
const grpOf = e => { if (e.kind === 'divup') return '増配'; if (e.kind !== 'buyback' || !(e.score >= 1)) return null; const s = det[`${e.code}|${e.date}|${e.time}`]?.pct; if (s >= 2 && stocks[e.code] && t20(stocks[e.code], e.i) < 3e8) return '小さめの大きい（2%以上・売買代金3億未満）'; if (s >= 5) return '自社株買い 割合5%以上'; return e.score >= 2 ? '自社株買い 良い条件2つ以上' : '自社株買い 良い条件1つ' }
const LIM = [1.02, 1.04, 1.08, 99]
const rows = []
for (const e of D.events) {
  const g = grpOf(e); if (!g) continue
  const st = stocks[e.code]; if (!st) continue
  const B = st.bars, k = e.i + 1; if (k >= B.length) continue
  const c0 = B[e.i].c, o = B[k].o, c = B[k].c, day = B[k].date
  if (!(o > 0) || B[k].h === B[k].l) continue
  const j = bi.get(day); if (j === undefined) continue
  const bm = (bench[j].c / bench[j].o - 1) * 100
  const r = { g, d: day, gap: o / c0, open: (c / o - 1) * 100 - bm - 0.2 }
  const H = hour[e.code]?.[day]
  if (H && H.length >= 5) { const p10 = H[0][4]; r.h = { o: (H[H.length - 1][4] / H[0][1] - 1) * 100 - 0.2, t10: (H[H.length - 1][4] / p10 - 1) * 100 - 0.2, p10: p10 / c0 } }
  const F5 = five[e.code]?.[day]
  if (F5 && F5.length >= 10) { const b = F5.find(x => x[0] >= 555) || F5[3]; r.f = { o: (F5[F5.length - 1][4] / F5[0][1] - 1) * 100 - 0.2, t15: (F5[F5.length - 1][4] / b[4] - 1) * 100 - 0.2, p15: b[4] / c0 } }
  rows.push(r)
}
const fm = x => x.length ? `${mean(x) >= 0 ? '+' : ''}${mean(x).toFixed(2)}` : '—'
for (const g of ['小さめの大きい（2%以上・売買代金3億未満）', '増配', '自社株買い 良い条件1つ', '自社株買い 良い条件2つ以上', '自社株買い 割合5%以上']) {
  const A = rows.filter(r => r.g === g)
  console.log(`\n■ ${g}（${A.length}回）`)
  for (const L of LIM) {
    const cand = p => A.filter(r => per(r.d) === p).map(r => r.gap <= L ? r.open : 0)
    const tr = p => A.filter(r => per(r.d) === p && r.gap <= L).map(r => r.open)
    const got = A.filter(r => r.gap <= L).length
    console.log(`  寄指 ${L === 99 ? '上限なし' : '×' + L}  1件あたり ${[0, 1, 2].map(p => fm(cand(p))).join('／')}   買えた1回 ${[0, 1, 2].map(p => fm(tr(p))).join('／')}  買えた ${(got / A.length * 100).toFixed(0)}%`)
  }
  for (const L of [1.02, 1.04, 1.08]) {
    const Hh = A.filter(r => r.h); const half = r => r.d < '2025-06-01' ? 0 : 1
    const op = h => Hh.filter(r => half(r) === h && r.gap <= L).map(r => r.h.o), t10 = h => Hh.filter(r => half(r) === h && r.h.p10 <= L).map(r => r.h.t10)
    console.log(`  60分足 上限×${L}：寄りで買う ${fm(op(0))}(${op(0).length})／${fm(op(1))}(${op(1).length})   10:00で買う ${fm(t10(0))}(${t10(0).length})／${fm(t10(1))}(${t10(1).length})`)
  }
  const Ff = A.filter(r => r.f)
  if (Ff.length) console.log(`  5分足（3か月・上限なし）：寄りで買う ${fm(Ff.map(r => r.f.o))}  9:15で買う ${fm(Ff.map(r => r.f.t15))}  (${Ff.length}回)`)
}
