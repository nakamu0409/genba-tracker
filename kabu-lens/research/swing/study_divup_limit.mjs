// 増配の寄指の上限（12/1 本人の問い：今の×1.02 は的確か。十六FG＝上方修正つき、Ｇ－トライアル＝子会社売却の特別利益つき）
// 増配の翌日の寄りの窓ごとに、寄りで買って引けで売る（全体との差%）。期間：前半／後半／直近。題名で「業績予想の修正」つき・「特別利益」つきに分ける
// 結果（12/1。寄り→引け 全体との差%、前半／後半／直近（回数））：増配 全部1,190回：寄り〜+1% +0.11／+0.39／+0.13、+1〜2% +1.83／+0.54／+0.24、
//  **+2〜3% −0.62／−0.49／−2.04（3つとも負け）**、+3〜4% −0.01／−0.35／+0.74、+4〜6% +0.23／+0.18／−0.22、+6%超 −0.58／+0.11／+0.11
//  業績予想の修正つき402回：+2〜3% −1.67／−2.74／−1.58（3つとも負け）、ほかは向きがそろわない。特別利益・売却つきは10回だけで分からない
//  → 増配の寄指の上限 ×1.02 はちょうど負けが始まる手前で、的確。上げない（自社株買いの小さめの大きいものとは逆）
import { readFileSync } from 'node:fs'
import { loadAll, mean, SPLIT_DATE } from './lib_signals.mjs'
const per = d => (d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2)
const TT = {}
for (const f of ['irevents.json', 'irevents_more.json', 'irevents2.json']) { try { const e = JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf-8')); for (const [c, rows] of Object.entries(e)) for (const r of rows || []) (TT[`${c}|${r.date}`] ||= []).push(r.title || '') } catch {} }
const D = loadAll({ withSwing: false, withSmall: true, evMinTurn: 3e7 })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const R = []
for (const e of D.events) {
  if (e.kind !== 'divup') continue
  const B = stocks[e.code].bars, k = e.i + 1, c = B[e.i].c
  if (!B[k] || B[k].h === B[k].l) continue
  const k0 = bi.get(B[e.i].date), k1 = bi.get(B[k].date); if (k0 === undefined || k1 === undefined) continue
  const t = (TT[`${e.code}|${e.date}`] || []).join(' ')
  R.push({ p: per(e.date), rev: /業績予想/.test(t), sp: /特別利益|譲渡|売却/.test(t), gap: (B[k].o / c - 1) * 100, o2c: (B[k].c / B[k].o - 1) * 100 - (bench[k1].c / bench[k1].o - 1) * 100, c2c: (B[k].c / c - 1) * 100 - (bench[k1].c / bench[k0].c - 1) * 100 })
}
const f3 = a => [0, 1, 2].map(p => { const b = a.filter(r => r.p === p); return `${b.length ? mean(b.map(r => r.o2c)).toFixed(2) : '—'}(${b.length})` }).join('／')
const G = [['〜+1%', -99, 1], ['+1〜2%（今の上限まで）', 1, 2], ['+2〜3%', 2, 3], ['+3〜4%', 3, 4], ['+4〜6%', 4, 6], ['+6%超', 6, 99]]
for (const [n, f] of [['増配 全部', () => true], ['業績予想の修正つき（十六FGの形）', r => r.rev], ['特別利益・売却つき（Ｇ－トライアルの形）', r => r.sp]]) {
  const a = R.filter(f)
  const g = a.map(r => r.gap).sort((x, y) => x - y)
  console.log(`■ ${n} ${a.length}回 寄りの窓の真ん中 ${g[a.length >> 1]?.toFixed(2)}% 終値→翌日引け ${mean(a.map(r => r.c2c)).toFixed(2)}%`)
  for (const [gn, lo, hi] of G) console.log(`  寄り${gn.padEnd(16)} 寄り→引け ${f3(a.filter(r => r.gap > lo && r.gap <= hi))}`)
}
