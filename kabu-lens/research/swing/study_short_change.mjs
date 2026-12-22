// 機関の空売り残高が急に増えた・減った株のその後（12/22 本人が教えてくれた karauri.net の「増加・減少ランキング」をまねる）
// 使い方: node --max-old-space-size=7000 kabu-lens/research/swing/study_short_change.mjs
// 合計%（0.5%以上を報告した機関の和）の3営業日の変化。計算日から2営業日あと（公表のあと）の、次の営業日の寄りで買う。1306 との差・手数料なし。同じ株は20営業日に1回だけ
import { readFileSync } from 'node:fs'
import { loadAll, mean, median, SPLIT_DATE } from './lib_signals.mjs'
const D = JSON.parse(readFileSync(new URL('../supply_short.json', import.meta.url), 'utf-8'))
const { stocks, bench } = loadAll({ withSwing: false }), bi = new Map(bench.map((b, i) => [b.date, i])), R = []
for (const [c, l] of Object.entries(D)) {
  const B = stocks[c]?.bars, T = stocks[c]?.turn; if (!B || !Array.isArray(l) || !l.length) continue
  const L = [...l].sort((a, b) => (a[0] < b[0] ? -1 : 1)), cur = {}, tot = new Float64Array(B.length); let q = 0
  for (let i = 0; i < B.length; i++) { while (q < L.length && L[q][0] <= B[i].date) { cur[L[q][1]] = L[q][2] || 0; q++ } tot[i] = Object.values(cur).reduce((a, b) => a + b, 0) }
  const lastAt = {}
  for (let i = 23; i + 22 < B.length; i++) {
    const ch = tot[i] - tot[i - 3]; if (Math.abs(ch) < 0.5) continue
    const k = i + 3; if (!(T[i + 2] >= 1e8)) continue
    const s = ch > 0 ? 'u' : 'd'; if (lastAt[s] && i - lastAt[s] < 20) continue; lastAt[s] = i
    const j = bi.get(B[k].date); if (j === undefined || !bench[j + 19]) continue
    const r = { p: B[k].date < SPLIT_DATE ? 0 : B[k].date < '2025-11-14' ? 1 : 2, ch, tot: tot[i], pre: (B[k - 1].c / B[k - 21].c - 1) * 100 }; let bad = false
    for (const h of [1, 5, 20]) { r['d' + h] = B[k + h - 1] ? (B[k + h - 1].c / B[k].o - bench[j + h - 1].c / bench[j].o) * 100 : NaN; if (!(Math.abs(r['d' + h]) < 80)) bad = true }
    if (!bad) R.push(r)
  }
}
const f = (a, h) => [0, 1, 2].map(p => { const b = a.filter(r => r.p === p).map(r => r['d' + h]); return b.length > 14 ? `${mean(b).toFixed(2)}(${median(b).toFixed(2)}・${b.length})` : `-(${b.length})` }).join('／')
const show = (l, g) => { const a = R.filter(g); console.log(l.padEnd(20, '　'), '1日', f(a, 1), '| 5日', f(a, 5), '| 20日', f(a, 20)) }
console.log('平均(真ん中・回数)。前半／後半／直近')
show('減った 0.5〜1pt', r => r.ch <= -.5 && r.ch > -1); show('減った 1pt以上', r => r.ch <= -1); show('減った・まだ2%以上残る', r => r.ch <= -.5 && r.tot >= 2)
show('減った・20日で上げ', r => r.ch <= -.5 && r.pre > 5); show('減った・20日で下げ', r => r.ch <= -.5 && r.pre < -5)
show('増えた 0.5〜1pt', r => r.ch >= .5 && r.ch < 1); show('増えた 1pt以上', r => r.ch >= 1); show('増えた・合計5%以上', r => r.ch >= .5 && r.tot >= 5); show('増えた・20日で上げ', r => r.ch >= .5 && r.pre > 5); show('増えた・20日で下げ', r => r.ch >= .5 && r.pre < -5)
