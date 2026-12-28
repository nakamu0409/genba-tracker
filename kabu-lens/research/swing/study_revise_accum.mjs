// 上方修正（+20%以上）と「公開買付けに準ずる買い集め行為」の翌日（12/1 本人の希望：今日の開示で面白そうなもの）
// 上方修正：../kessan.json（株探の決算速報の見出し・約2年）。15:00以降で、決算と同じ見出しでない「今期◯◯を N％（N倍）上方修正」。翌日の寄り→引け・寄りの窓ごと・5日
// 買い集め：../irevents*.json の題名に「買集め」「買い集め」（約10年）。発表の翌日の寄り→引け・終値→翌日の引け・5日
// 全体（1306）との差%。期間：上方修正は前半（〜2025-11-13）／後半、買い集めは 前半／後半／直近
// 結果（12/1。15:00以降の発表だけ。寄り→引け 全体との差%、前半／後半（回数））：
//  （最初は場中の発表も入れてしまい、寄りで買う前に発表が出ていない分が混ざって +2%台と良く見えた。除いたのが下）
//  上方修正 +20%以上 330回：寄りの窓の真ん中 +4.7%（翌朝にほぼ織り込まれる）、寄り→引け +0.07／−0.58、5日 −0.35／−1.02。+50%以上は −0.58／−1.86
//  +10〜20% 267回：寄り→引け +0.62／+0.91（寄り+2%以下 +0.92／+0.98、+2〜4% +2.02／+1.23）、5日 +0.62／+0.92
//  +10%未満 402回：+0.49／+0.51。+10%以上で寄り+2%以下（寄指×1.02）：240回（1年に約120回）+0.58／+0.47・勝ち54%・5日はマイナス
//  買い集め（公開買付けに準ずる）76回：寄りの窓の真ん中 +0.0%、寄り→引け −0.46／0.00／+0.49 ＝効かない
//  → 大きい上方修正は朝にもう織り込まれていて、寄りで買っても取れない。+10〜20% の上方修正（増配とは別に）を寄指×1.02 で買う案は、増配と同じくらい（+0.5〜0.9%）。データが2年だけ
//  注意：練習口座の「決算後のドリフト（+20%以上・5日）」の元の検証（study_pead_detail.mjs、J-Quants）は、場中の発表の扱いを確かめ直す
import { readFileSync } from 'node:fs'
import { loadAll, mean, SPLIT_DATE } from './lib_signals.mjs'
const D = loadAll({ withSwing: false, withSmall: true, evMinTurn: 3e7 })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const idx = st => st._m || (st._m = new Map(st.bars.map((b, i) => [b.date, i])))
const out = (code, date, after15) => {
  const st = stocks[code]; if (!st) return null
  const m = idx(st); let i = m.get(date); if (i === undefined) return null
  if (!after15) i -= 1 // 場中の発表なら前の日の終値から
  const B = st.bars, k = i + 1; if (!B[k + 4] || B[k].h === B[k].l) return null
  const k0 = bi.get(B[i].date), k1 = bi.get(B[k].date), k5 = bi.get(B[k + 4].date); if (k0 === undefined || k1 === undefined || k5 === undefined) return null
  return { gap: (B[k].o / B[i].c - 1) * 100, o2c: (B[k].c / B[k].o - 1) * 100 - (bench[k1].c / bench[k1].o - 1) * 100, c2c: (B[k].c / B[i].c - 1) * 100 - (bench[k1].c / bench[k0].c - 1) * 100, d5: (B[k + 4].c / B[k].o - 1) * 100 - (bench[k5].c / bench[k1].o - 1) * 100, turn: st.turn[i] }
}
const show = (n, a, P) => { const g = a.map(r => r.gap).sort((x, y) => x - y); console.log(`■ ${n} ${a.length}回 寄りの窓の真ん中 ${g[a.length >> 1]?.toFixed(2)}% 終値→翌日引け ${mean(a.map(r => r.c2c)).toFixed(2)}% 上がった ${(a.filter(r => r.c2c > 0).length / a.length * 100).toFixed(0)}%`)
  const f = (b, k) => P.map(p => { const c = b.filter(r => r.p === p); return `${c.length ? mean(c.map(r => r[k])).toFixed(2) : '—'}(${c.length})` }).join('／')
  console.log(`  寄りで買い引けで売る ${f(a, 'o2c')}  寄りで買い5日 ${f(a, 'd5')}`)
  for (const [gn, lo, hi] of [['〜+2%', -99, 2], ['+2〜4%', 2, 4], ['+4〜8%', 4, 8], ['+8%超', 8, 999]]) { const b = a.filter(r => r.gap > lo && r.gap <= hi); console.log(`  寄り${gn.padEnd(7)} 寄り→引け ${f(b, 'o2c')}  5日 ${f(b, 'd5')}`) } }
// 上方修正
const K = JSON.parse(readFileSync(new URL('../kessan.json', import.meta.url), 'utf-8'))
const U = []
for (const [code, l] of Object.entries(K)) for (const x of l) {
  const m = x.title.match(/今期.*?を([0-9.]+)(％|倍)上方修正/); if (!m) continue
  if (/上期|下期|1-|4-|7-|10-|決算|着地|期末/.test(x.title.split('、')[1]?.split('を')[0] || '')) continue
  const pct = m[2] === '倍' ? (Number(m[1]) - 1) * 100 : Number(m[1])
  const [d, t] = x.t.split('T'); if (t < '15:00') continue // 場中の発表は除く（寄りで買う前に発表が出ていないため）
  const o = out(code, d, true); if (!o) continue
  U.push({ ...o, pct, p: d < '2025-11-14' ? 0 : 1, sp: /特別利益/.test(x.title) })
}
show('上方修正 +20%以上', U.filter(r => r.pct >= 20), [0, 1])
show('上方修正 +50%以上', U.filter(r => r.pct >= 50), [0, 1])
show('上方修正 +10〜20%', U.filter(r => r.pct >= 10 && r.pct < 20), [0, 1])
show('上方修正 +10%未満', U.filter(r => r.pct < 10), [0, 1])
// 買い集め
const A = [], seen = new Set()
for (const f of ['irevents.json', 'irevents_more.json', 'irevents2.json']) { try { const e = JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf-8')); for (const [c, rows] of Object.entries(e)) for (const r of rows || []) { if (!/買集め|買い集め/.test(r.title || '') || /訂正/.test(r.title)) continue; const key = c + r.date; if (seen.has(key)) continue; seen.add(key); const o = out(c, r.date, !r.time || r.time >= '15:00'); if (o) A.push({ ...o, p: r.date < SPLIT_DATE ? 0 : r.date < '2025-11-14' ? 1 : 2 }) } } catch {} }
show('公開買付けに準ずる買い集め', A, [0, 1, 2])
// 寄指（×1.02）で買えた日だけ・10%以上まとめて：1年あたりの回数
{ const a = U.filter(r => r.pct >= 10 && r.gap <= 2); console.log(`■ 上方修正 +10%以上・寄り+2%以下（寄指×1.02で買える） ${a.length}回（2年で。1年に約${Math.round(a.length / 2)}回） 寄り→引け 前半 ${mean(a.filter(r => r.p === 0).map(r => r.o2c)).toFixed(2)}／後半 ${mean(a.filter(r => r.p === 1).map(r => r.o2c)).toFixed(2)}  勝ち ${(a.filter(r => r.o2c > 0).length / a.length * 100).toFixed(0)}%  5日 ${mean(a.filter(r => r.p === 0).map(r => r.d5)).toFixed(2)}／${mean(a.filter(r => r.p === 1).map(r => r.d5)).toFixed(2)}`) }
