// 12/18 本人の問い（ノリタケ：寄り 3,095〈+3.9%〉→ 最初の5分で 3,125 → 相場はほぼ横ばいのままじりじり下げ 13:00 に 3,010 → 引け 3,035）：
//   自社株買い・増配を寄指で買った日に、途中で売って損を防ぐ決まりはあるか。1時間足（day/hour.json：2023-11〜2026-11）。
//   今の決まり＝寄りで買い引けで売る。比べる売り方：(A) 10:00 に寄りより X% 下なら売る (B) 寄りから −S% の逆指値（1時間足の安値で判定、S の値で約定とみる）
//   (C) 10:00 の時点でその日の高値から Z% 下げていたら売る (D) 11:30 に寄りより下なら売る。
//   1時間足は 10年の「後半」（2023-11〜2025-11-13）と「直近」（2025-11-14〜）だけ。後半で選び、直近で確かめる（前半は無い）。
// 使い方: SMALL=1 node --max-old-space-size=7000 kabu-lens/research/swing/study_ev_intraday_exit.mjs
import { readFileSync } from 'node:fs'
import { loadAll, SLIP } from './lib_signals.mjs'
const D = loadAll({ withSwing: false, withSmall: true, evMinTurn: 3e7 })
const { stocks } = D
const BBD = JSON.parse(readFileSync(new URL('../bb_detail.json', import.meta.url), 'utf-8'))
const HOUR = JSON.parse(readFileSync(new URL('../day/hour.json', import.meta.url), 'utf-8'))
const rows = []
for (const e of D.events) {
  if (e.kind !== 'buyback' && e.kind !== 'divup') continue
  const st = stocks[e.code], B = st.bars, x = B[e.i + 1]; if (!x || x.h === x.l) continue
  let L = 1.02
  if (e.kind === 'buyback') {
    const pct = BBD[`${e.code}|${e.date}|${e.time}`]?.pct ?? 0
    if ((e.score ?? 0) + (pct >= 2 ? 1 : 0) < 2) continue
    L = pct >= 2 && st.turn[e.i] < 3e8 ? 1.08 : 1.04
  }
  const gap = x.o / e.close - 1; if (gap > L - 1) continue
  const H = HOUR[e.code]?.[x.date]; if (!H || H.length < 5) continue
  const o = x.o, at = m => { let p = null; for (const b of H) if (b[0] <= m) p = b[4]; return p }
  rows.push({ code: e.code, kind: e.kind, date: x.date, gap: gap * 100, o, c: x.c, H, p10: at(540), p1130: at(660), hi1: H[0][2], v1: H[0][5] / (H.reduce((s, b) => s + b[5], 0) || 1) })
}
const per = d => (d < '2025-11-14' ? 0 : 1)
const net = (buy, sell) => (sell * (1 - SLIP) / (buy * (1 + SLIP)) - 1) * 100
const av = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN
const show = (name, f) => {
  const g = [0, 1].map(p => rows.filter(r => per(r.date) === p))
  const t = g.map(a => { const v = a.map(f), b = a.map(r => net(r.o, r.c)); return `${av(v).toFixed(2)}（今 ${av(b).toFixed(2)}・差 ${(av(v) - av(b) >= 0 ? '+' : '')}${(av(v) - av(b)).toFixed(2)}）` })
  console.log(`  ${name}: 後半 ${t[0]}／直近 ${t[1]}`)
}
console.log('寄指で買えた自社株買い（良い条件2つ以上）・増配：', rows.length, '回（後半', rows.filter(r => per(r.date) === 0).length, '・直近', rows.filter(r => per(r.date) === 1).length, '）。1回の平均%（そのまま）')
show('今（引けで売る）', r => net(r.o, r.c))
for (const X of [0, 0.5, 1, 1.5, 2]) show(`(A) 10:00 に寄りより ${X}% 以上下なら売る`, r => r.p10 != null && r.p10 <= r.o * (1 - X / 100) ? net(r.o, r.p10) : net(r.o, r.c))
for (const S of [1, 1.5, 2, 3, 4]) show(`(B) 寄りから −${S}% の逆指値`, r => { const sp = r.o * (1 - S / 100); for (const b of r.H) if (b[3] <= sp) return net(r.o, Math.min(sp, b[1])); return net(r.o, r.c) })
for (const Z of [1, 1.5, 2]) show(`(C) 10:00 にその日の高値から ${Z}% 以上下なら売る`, r => r.p10 != null && r.p10 <= r.hi1 * (1 - Z / 100) ? net(r.o, r.p10) : net(r.o, r.c))
show('(D) 11:30 に寄りより下なら売る', r => r.p1130 != null && r.p1130 < r.o ? net(r.o, r.p1130) : net(r.o, r.c))
// ノリタケの形：寄りの窓 +3〜4.5%、10:00 に寄りより下
console.log('\nノリタケの形（窓 +3〜4.5%・自社株買い）だけ：')
const nr = rows.filter(r => r.kind === 'buyback' && r.gap > 3 && r.gap <= 4.5)
for (const [n, f] of [['全部', () => true], ['10:00 に寄りより下', r => r.p10 < r.o], ['10:00 に寄りより上', r => r.p10 >= r.o], ['最初の1時間の出来高が1日の50%以上', r => r.v1 >= 0.5]]) {
  const a = nr.filter(f); const g = [0, 1].map(p => a.filter(r => per(r.date) === p))
  console.log(`  ${n}: 10:00→引け ${g.map(b => `${av(b.map(r => net(r.p10, r.c))).toFixed(2)}（${b.length}）`).join('／')}・寄り→引け ${g.map(b => av(b.map(r => net(r.o, r.c))).toFixed(2)).join('／')}`)
}
