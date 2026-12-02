// どんな株が急騰するか（12/2 本人の問い：値上がりランキングの上位に来る株に法則はあるか）
// 10年の日足（約1,150銘柄＋売買代金3,000万円以上の小さい会社）。翌日に終値→終値で+10%以上上げた日を「急騰」とし、前の日の引けの時点で分かる特徴ごとに
//  急騰の起きやすさ（全体の何倍か）と、その特徴の株を前の日の引けで買って翌日の引けで売ったときの平均（全体との差。急騰の起きやすさ ≠ 儲かる、を見るため）を出す。期間：前半／後半／直近
// 結果（12/2）：翌日+10%以上の急騰は1日あたり 0.66／0.66／0.79%。起きやすさ（全体の何倍）：引け後に企業の行動の開示 18.9／22.2／17.3倍（翌日の平均 +3.37／+3.34／+2.89%）、
//  5日で+30%以上 19.6／22.4／21.5倍（平均 −0.06／−0.26／−0.15%）、その日+10%以上 17.7／17.9／18.7倍（+0.56／+0.41／+0.64% だが、ストップ高で引けて買えない回の分。
//  引けで買える+10%の日は −0.13／−0.25／−0.54%）、出来高3倍 6倍（−0.08／−0.14／−0.18%）、値幅5%以上 5倍（ほぼ0）、株価100円未満 4〜5倍（ほぼ0）、52週高値更新 2〜3倍（+0.13／−0.02／+0.15）。
//  → 急騰しやすい株（低位・値動きが荒い・出来高急増・直前に大きく上げた）は、急落もしやすく、平均では儲からない。急騰を前もって儲けに変えられるのは「引け後の開示」だけ（今の本番の決まり）
import { loadAll, mean, SPLIT_DATE } from './lib_signals.mjs'
const D = loadAll({ withSwing: false, withSmall: true, evMinTurn: 3e7 })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const per = d => (d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2)
const EV = new Set(D.events.map(e => e.code + '|' + e.date))
const F = {}, ALL = [[], [], []], ALLS = [0, 0, 0]
const add = (name, p, r, surge) => { const x = (F[name] ||= { r: [[], [], []], s: [0, 0, 0] }); x.r[p].push(r); if (surge) x.s[p]++ }
for (const [code, st] of Object.entries(stocks)) {
  const B = st.bars
  for (let i = 25; i < B.length - 1; i++) {
    if (st.turn[i] < 3e7) continue
    const k0 = bi.get(B[i].date), k1 = bi.get(B[i + 1].date); if (k0 === undefined || k1 === undefined) continue
    const c = B[i].c, r1 = (B[i + 1].c / c - 1) * 100, ex = r1 - (bench[k1].c / bench[k0].c - 1) * 100, surge = r1 >= 10
    const p = per(B[i].date)
    ALL[p].push(ex); if (surge) ALLS[p]++
    let atr = 0; for (let j = i - 13; j <= i; j++) atr += (B[j].h - B[j].l) / B[j].c; atr = atr / 14 * 100
    let v20 = 0; for (let j = i - 20; j < i; j++) v20 += B[j].v; v20 /= 20
    const d1 = (c / B[i - 1].c - 1) * 100, d5 = (c / B[i - 5].c - 1) * 100
    let hi = 0; for (let j = Math.max(0, i - 250); j <= i; j++) hi = Math.max(hi, B[j].h)
    const f = {
      '株価100円未満': c < 100, '株価100〜300円': c >= 100 && c < 300, '株価300〜1,000円': c >= 300 && c < 1000, '株価1,000円以上': c >= 1000,
      '1日の値幅（ATR）5%以上': atr >= 5, '1日の値幅3%未満': atr < 3,
      '売買代金1億円未満（小さい）': st.turn[i] < 1e8, '売買代金10億円以上（大きい）': st.turn[i] >= 1e9,
      'その日+10%以上上げた': d1 >= 10, 'その日−10%以下に下げた': d1 <= -10,
      '5日で+30%以上上げていた': d5 >= 30, '5日で−20%以下': d5 <= -20,
      'その日の出来高が20日平均の3倍以上': v20 > 0 && B[i].v >= v20 * 3,
      '52週高値を更新した日': B[i].h >= hi,
      'その日の引け後に企業の行動の開示': EV.has(code + '|' + B[i].date),
    }
    for (const [n, on] of Object.entries(f)) if (on) add(n, p, ex, surge)
  }
}
const base = [0, 1, 2].map(p => ALLS[p] / ALL[p].length)
console.log(`全部：翌日+10%以上の急騰は ${[0, 1, 2].map(p => (base[p] * 100).toFixed(2) + '%').join('／')}（前半／後半／直近）。翌日の平均（全体との差）${[0, 1, 2].map(p => mean(ALL[p]).toFixed(2)).join('／')}%`)
console.log('特徴（前の日の引けで分かる）  急騰の起きやすさ（全体の何倍）／翌日の引けまでの平均（全体との差%）／回数')
for (const [n, x] of Object.entries(F)) console.log(`  ${n.padEnd(26)} ${[0, 1, 2].map(p => (x.s[p] / x.r[p].length / base[p]).toFixed(1) + '倍').join('／')}  平均 ${[0, 1, 2].map(p => mean(x.r[p]).toFixed(2)).join('／')}%  (${x.r.map(a => a.length).join('／')})`)
