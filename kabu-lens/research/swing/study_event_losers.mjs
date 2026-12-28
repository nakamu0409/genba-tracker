// 企業の行動で負ける回の特徴（12/2 本人の希望：森六のような負けやすい形をほかにも探して外す）
// 対象：今の本番に近い買い方（自社株買い：良い条件2つ以上か割合2%以上で1つ以上、寄指×1.04／増配：寄指×1.02）で寄りに買えた日。寄り→引け（全体との差%）。
// 先に決めた特徴の一覧で、その特徴がある回の平均と、外したときの残りの平均を 前半／後半／直近 で出す。前半で悪く、後半・直近でも悪いものだけ「外す候補」
// 結果（12/2。1,404回、全部 +0.39／+0.60／+0.53%）：3つの期間そろって悪い特徴は見つからなかった（★なし）。
//  前半・後半で悪いが直近で逆：5日で+10%以上上げていた −1.34／−0.55／+1.13%、20日で+20%以上 −1.07／−0.07／+3.47%、25日線から+15%以上上 −0.72／−1.84／+2.67%（どれも各10回前後）。
//  同じ日に悪い開示 −1.31／+1.65／+1.73%、決算の訂正・延期 +0.46／−1.20／−3.01%（回数が少ない）。金曜の発表は3つともほかより良い（+0.48／+1.03／+0.65%）。
//  → 負ける回は特徴ではほぼ分けられない（運の分が大きい）。外す決まりは足さない。売出しの同時発表のような「中身がまるで違う」ものだけ外す
import { readFileSync } from 'node:fs'
import { loadAll, mean, SPLIT_DATE } from './lib_signals.mjs'
const per = d => (d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2)
const BBD = JSON.parse(readFileSync(new URL('../bb_detail.json', import.meta.url), 'utf-8'))
const TT = {}
for (const f of ['irevents.json', 'irevents_more.json', 'irevents2.json']) { try { const e = JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf-8')); for (const [c, rows] of Object.entries(e)) for (const r of rows || []) (TT[`${c}|${r.date}`] ||= []).push(r.title || '') } catch {} }
const D = loadAll({ withSwing: false, withSmall: true, evMinTurn: 3e7 })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const R = []
for (const e of D.events) {
  if (e.kind !== 'buyback' && e.kind !== 'divup') continue
  const pct = BBD[`${e.code}|${e.date}|${e.time}`]?.pct ?? 0
  if (e.kind === 'buyback' && !((e.score ?? 0) >= 2 || (pct >= 2 && (e.score ?? 0) >= 1))) continue
  const st = stocks[e.code], B = st.bars, i = e.i, k = i + 1, c = B[i].c
  if (!B[k] || B[k].h === B[k].l || i < 25) continue
  if (B[k].o > c * (e.kind === 'buyback' ? 1.04 : 1.02)) continue
  const k0 = bi.get(B[i].date), k1 = bi.get(B[k].date); if (k0 === undefined || k1 === undefined || k0 < 5) continue
  let s25 = 0; for (let j = i - 24; j <= i; j++) s25 += B[j].c
  const t = (TT[`${e.code}|${e.date}`] || []).join(' ')
  const dow = new Date(e.date + 'T00:00:00Z').getUTCDay()
  R.push({ p: per(e.date), kind: e.kind,
    o2c: (B[k].c / B[k].o - 1) * 100 - (bench[k1].c / bench[k1].o - 1) * 100,
    f: {
      '同じ日に悪い開示（下方修正・特別損失・減損など）': /下方修正|特別損失|減損|評価損|引当金|訴訟|不適切|赤字/.test(t),
      '同じ日に決算の訂正・延期': /訂正|延期/.test(t),
      '発表の日に+5%以上上げていた': (c / B[i - 1].c - 1) * 100 >= 5,
      '発表の日に−5%以下に下げていた': (c / B[i - 1].c - 1) * 100 <= -5,
      '5日で+10%以上上げていた': (c / B[i - 5].c - 1) * 100 >= 10,
      '20日で+20%以上上げていた': (c / B[i - 20].c - 1) * 100 >= 20,
      '25日線から+15%以上上': (c / (s25 / 25) - 1) * 100 >= 15,
      '25日線から−15%以下': (c / (s25 / 25) - 1) * 100 <= -15,
      '翌朝の寄りがマイナス': B[k].o < c,
      '翌朝の寄りが+3%超': (B[k].o / c - 1) * 100 > 3,
      '株価300円未満': c < 300,
      '売買代金1億円未満': st.turn[i] < 1e8,
      '相場全体が発表の日に−2%以下': (bench[k0].c / bench[k0 - 1].c - 1) * 100 <= -2,
      '相場全体が5日で−4%以下': (bench[k0].c / bench[k0 - 5].c - 1) * 100 <= -4,
      '金曜の発表（週末をはさむ）': dow === 5,
    } })
}
console.log(`対象 ${R.length}回。寄り→引け 全体との差%（前半／後半／直近（回数））`)
const f3 = a => [0, 1, 2].map(p => { const b = a.filter(r => r.p === p); return `${b.length ? mean(b.map(r => r.o2c)).toFixed(2) : '—'}(${b.length})` }).join('／')
console.log(`全部                              ${f3(R)}`)
for (const name of Object.keys(R[0].f)) {
  const has = R.filter(r => r.f[name]), rest = R.filter(r => !r.f[name])
  const bad = [0, 1, 2].filter(p => { const b = has.filter(r => r.p === p), a = R.filter(r => r.p === p); return b.length >= 5 && mean(b.map(r => r.o2c)) < mean(a.map(r => r.o2c)) }).length
  console.log(`${(bad === 3 ? '★' : '  ') + name.padEnd(30)} ある回 ${f3(has)}  外した残り ${f3(rest)}`)
}
