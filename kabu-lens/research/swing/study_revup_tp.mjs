// 上方修正（株探の見出し2年・15時以降・../kessan.json）の翌日、寄りで買って「寄り+x%の指値で利確、届かなければ引け」（12/4 本人の案）
// 値段の帯（〜300円／300円〜）と寄りの高さ（〜+4%／+4〜10%／+10%〜）ごとに。数字は1回あたりの平均%（寄りから）。損切りなし
// 結果（12/4。寄りから1回の平均%）：300円以上 寄り〜+4%（662回）+3%利確 +0.32・+8% +0.54・引け +0.50／+4〜10%（263回）+0.38・+0.31・+0.29／+10%以上（197回）−0.21・−0.31・−0.28
//   300円未満は14／5／6回だけ（+0.4〜+1.8%、数が少なく決め手にならない）
//   → 上方修正の翌日も、利確の値段を決めても引けで売るのとほぼ同じ。決まり（寄指×1.02・引けで売る）は変えない。超低位株は数を集める（pts_watch）
import { readFileSync } from 'node:fs'
import { loadAll, mean } from './lib_signals.mjs'
const D = loadAll({ withSwing: false, withSmall: true })
const K = JSON.parse(readFileSync(new URL('../kessan.json', import.meta.url), 'utf-8'))
const TPS = [3, 5, 8, 10, 15, 20, 999], R = {}
for (const [code, l] of Object.entries(K)) {
  const st = D.stocks[code]; if (!st) continue
  const idx = new Map(st.bars.map((b, i) => [b.date, i])), seen = new Set()
  for (const x of l) {
    const m = x.title.match(/今期.*?を([0-9.]+)(％|倍)上方修正/); if (!m) continue
    const [d, t] = x.t.split('T'); if (t < '15:00' || seen.has(d)) continue; seen.add(d)
    const i = idx.get(d); if (i === undefined || !st.bars[i + 1]) continue
    const p = st.bars[i], n = st.bars[i + 1]; if (!(n.o > 0)) continue
    const g = (n.o / p.c - 1) * 100
    const band = p.c < 300 ? '〜300円' : '300円〜'
    const gb = g < 4 ? '〜+4%' : g < 10 ? '+4〜10%' : '+10%〜'
    const hi = (n.h / n.o - 1) * 100, cl = (n.c / n.o - 1) * 100
    for (const tp of TPS) (R[band + '|' + gb + '|' + tp] ||= []).push(tp !== 999 && hi >= tp ? tp : cl)
  }
}
for (const band of ['〜300円', '300円〜']) for (const gb of ['〜+4%', '+4〜10%', '+10%〜']) {
  const a = R[band + '|' + gb + '|999']; if (!a) continue
  console.log(`${band} 寄り${gb}（${a.length}回） ` + TPS.map(tp => `${tp === 999 ? '引け' : '+' + tp}:${mean(R[band + '|' + gb + '|' + tp]).toFixed(2)}`).join('  '))
}
