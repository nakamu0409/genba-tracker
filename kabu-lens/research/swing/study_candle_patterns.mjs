// ローソク足の名前のついた形（12/14 本人が持ってきたSNSの早見表「勝率78%」）を10年で数える。先に一覧と決め方を決めてから回す
// 使い方: node --max-old-space-size=7000 kabu-lens/research/swing/study_candle_patterns.mjs
// 日足10年・約1,150銘柄（売買代金1億円以上の日）。形が出た日の次の日の寄りで買い、1日・5日・20日後の引けで売る。全体（1306）との差%と、差がプラスの割合（勝率）
// 「大きい実体」＝実体が20日平均の値幅の0.8倍以上。「下げの後」＝前の日の引けが6日前の引けより3%以上安い。「上げの後」＝3%以上高い
// 買いの形：赤三兵／陽線包み足（下げの後）／明けの明星／切り込み線／三空叩き込み／たくり・ハンマー（下げの後）
// 売りの形：黒三兵／陰線包み足（上げの後）／宵の明星／首吊り線（上げの後）／流れ星（上げの後）／三空踏み上げ
// 期間：前半（〜分けた日）／後半／直近（2025-11-14〜）
// 結果（12/14。全体との差・手数料0.2%込み、前半／後半／直近）：比べる相手（どの日でも）5日 −0.17／−0.22／−0.13%・勝ち45%。
//   買いの形はどれも比べる相手と同じか悪い（5日：赤三兵 −0.15／−0.28／−0.08%、陽線包み足 −0.16／−0.31／−0.40%、明けの明星 −0.40／−0.37／−0.62%、切り込み線 −0.18／−0.42／−0.39%、ハンマー −0.11／−0.13／−0.10%）。勝ちの割合は39〜48%で、78%に近いものは無い。
//   売りの形も、その後に全体より下がるとは言えない（宵の明星 20日 −0.37／−0.50／+1.42%、黒三兵 5日 −0.03／−0.11／−0.11%）。三空叩き込み・三空踏み上げは数百回で期間ごとに向きが変わる。→ 採らない
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
const BB = '2025-11-14', per = d => (d < SPLIT_DATE ? 0 : d < BB ? 1 : 2)
const { stocks, bench } = loadAll({ withSwing: false })
const bi = new Map(bench.map((b, i) => [b.date, i]))
const G = {}
const H = [1, 5, 20]
const add = (g, p, B, i) => { const x = (G[g] ||= H.map(() => [[], [], []])); H.forEach((h, k) => { const v = fwd(B, i, h); if (v != null) x[k][p].push(v) }) }
const fwd = (B, i, h) => { const e = B[i + 1], x = B[i + h]; if (!e || !x) return null; const k0 = bi.get(e.date), k1 = bi.get(x.date); if (k0 === undefined || k1 === undefined) return null; return (x.c / e.o - 1) * 100 - (bench[k1].c / bench[k0].o - 1) * 100 - 0.2 }
for (const st of Object.values(stocks)) {
  const B = st.bars
  for (let i = 26; i < B.length - 21; i++) {
    if (st.turn[i] < 1e8) continue
    let rng = 0; for (let k = i - 20; k < i; k++) rng += B[k].h - B[k].l; rng /= 20
    if (!(rng > 0)) continue
    const p = per(B[i].date)
    const t = B[i], y = B[i - 1], z = B[i - 2]
    const body = b => Math.abs(b.c - b.o), up = b => b.c > b.o, dn = b => b.c < b.o, big = b => body(b) >= 0.8 * rng
    const down = B[i - 1].c < B[i - 6].c * 0.97, rise = B[i - 1].c > B[i - 6].c * 1.03
    add('0 比べる相手（どの日でも）', p, B, i)
    // 買い
    if (up(z) && up(y) && up(t) && y.c > z.c && t.c > y.c && y.o >= z.o && y.o <= z.c && t.o >= y.o && t.o <= y.c) add('買 赤三兵', p, B, i)
    if (down && dn(y) && up(t) && t.o <= y.c && t.c >= y.o && body(t) > body(y)) add('買 陽線包み足（下げの後）', p, B, i)
    if (dn(z) && big(z) && body(y) < 0.3 * rng && Math.max(y.o, y.c) < z.c && up(t) && big(t) && t.c > (z.o + z.c) / 2) add('買 明けの明星', p, B, i)
    if (dn(y) && big(y) && t.o < y.l && up(t) && t.c > (y.o + y.c) / 2 && t.c < y.o) add('買 切り込み線', p, B, i)
    if (B[i - 2].h < B[i - 3].l && y.h < z.l && t.h < y.l) add('買 三空叩き込み（3日続けて窓を開けて下げ）', p, B, i)
    const lo = Math.min(t.o, t.c) - t.l, hi = t.h - Math.max(t.o, t.c)
    if (down && body(t) > 0 && lo >= 2 * body(t) && hi <= body(t) && (t.h - t.l) >= 0.8 * rng) add('買 たくり・ハンマー（下げの後）', p, B, i)
    // 売り
    if (dn(z) && dn(y) && dn(t) && y.c < z.c && t.c < y.c) add('売 黒三兵', p, B, i)
    if (rise && up(y) && dn(t) && t.o >= y.c && t.c <= y.o && body(t) > body(y)) add('売 陰線包み足（上げの後）', p, B, i)
    if (up(z) && big(z) && body(y) < 0.3 * rng && Math.min(y.o, y.c) > z.c && dn(t) && big(t) && t.c < (z.o + z.c) / 2) add('売 宵の明星', p, B, i)
    if (rise && body(t) > 0 && lo >= 2 * body(t) && hi <= body(t) && (t.h - t.l) >= 0.8 * rng) add('売 首吊り線（上げの後）', p, B, i)
    if (rise && body(t) > 0 && hi >= 2 * body(t) && lo <= body(t) && (t.h - t.l) >= 0.8 * rng) add('売 流れ星（上げの後）', p, B, i)
    if (B[i - 2].l > B[i - 3].h && y.l > z.h && t.l > y.h) add('売 三空踏み上げ（3日続けて窓を開けて上げ）', p, B, i)
  }
}
const f = a => a.length ? `${fmt(mean(a))}%・勝${Math.round(a.filter(v => v > 0).length / a.length * 100)}%(${a.length})` : '-'
for (const [g, x] of Object.entries(G).sort()) {
  console.log(g)
  H.forEach((h, k) => console.log(`  ${String(h).padStart(2)}日  ` + x[k].map(f).join(' ／ ')))
}
