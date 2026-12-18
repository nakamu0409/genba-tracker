// 12/18 本人の希望（カナモトのような決算の日の勝ちを掴みたい）：決算と同じ日の増配（KDAY）を翌日の寄り（上限 終値×1.10）で買い、
//   N 営業日後の引けで売る（1306比%）。寄りの窓・増配の幅・会社の大きさで分ける。前半で決め、後半・直近で確かめる。
// 使い方: KDAY=divup,buyback SPDIV=1 node --max-old-space-size=7000 kabu-lens/research/swing/study_kday_hold.mjs
import { readFileSync } from 'node:fs'
import { loadAll, SPLIT_DATE, SLIP } from './lib_signals.mjs'
const BBs = '2025-11-14', per = d => (d < SPLIT_DATE ? 0 : d < BBs ? 1 : 2)
const D = loadAll({ withSwing: false, withSmall: true, evMinTurn: 3e7 })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const DD = JSON.parse(readFileSync(new URL('../div_detail.json', import.meta.url), 'utf-8'))
const av = a => a.length ? (a.reduce((s, v) => s + v, 0) / a.length).toFixed(2) : '—'
for (const kind of ['divup', 'buyback']) {
  const rows = []
  for (const e of D.events) {
    if (!e.kday || e.kind !== kind) continue
    const st = stocks[e.code], B = st.bars, x = B[e.i + 1]; if (!x || x.h === x.l) continue
    const gap = (x.o / e.close - 1) * 100; if (gap > 10) continue
    const k0 = bi.get(x.date); if (k0 === undefined) continue
    const r = {}
    for (const N of [1, 2, 3, 5, 10, 20]) { const y = B[e.i + N]; if (!y) continue; const k1 = bi.get(y.date); if (k1 === undefined) continue; r[N] = ((y.c * (1 - SLIP)) / (x.o * (1 + SLIP)) - 1) * 100 - ((bench[k1].c / bench[k0].o - 1) * 100) }
    const det = DD[`${e.code}|${e.date}|${e.time}`]
    rows.push({ date: x.date, gap, r, up: det?.up_pct, turn: st.turn[e.i], pre: (e.close / B[e.i - 1].c - 1) * 100 })
  }
  const show = (n, a) => console.log(`  ${n}（${a.length}）: ` + [1, 2, 3, 5, 10, 20].map(N => `${N}日 ` + [0, 1, 2].map(p => av(a.filter(x => per(x.date) === p && x.r[N] != null).map(x => x.r[N]))).join('／')).join('  '))
  console.log(`\n■ 決算と同じ日の${kind === 'divup' ? '増配' : '自社株買い'}：寄り（終値×1.10 以下）で買って N 日後の引け（1306比% 前半／後半／直近）`)
  show('全部', rows)
  for (const [n, lo, hi] of [['寄り 0%以下', -99, 0], ['寄り 0〜2%', 0, 2], ['寄り 2〜5%', 2, 5], ['寄り 5〜10%（カナモト +5.1%）', 5, 10]]) show(n, rows.filter(x => x.gap > lo && x.gap <= hi))
  for (const [n, lo, hi] of [['売買代金3億未満', 0, 3e8], ['3〜30億', 3e8, 3e9], ['30億以上', 3e9, 1e99]]) show(n, rows.filter(x => x.turn >= lo && x.turn < hi))
  if (kind === 'divup') for (const [n, f] of [['増配の幅 20%以上', x => x.up >= 20], ['幅 20%未満', x => x.up != null && x.up < 20]]) show(n, rows.filter(f))
}
