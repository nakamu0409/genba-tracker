// 「最近勝っている買い方」に乗りかえると勝てるか（12/14 本人の問い：10年より、今勝てる結果がほしい）
// 約1,440銘柄（売買代金1億円以上）。5営業日ごとに形を判定し、翌朝の寄りで買って5日後の引けで売る（全体＝1306との差%・手数料0.2%込み）
// 形ごとの月の平均を出し、毎月「直近3か月で一番良かった形」を次の月に使う（乗りかえ）。決まった形を使い続けるのと比べる
// 結果（12/14）：直近3か月で一番の形に毎月乗りかえる → 月の平均 +0.01／−0.20／+0.01%、選んだ形がその月の上半分に入ったのは 51／52／69%（ほぼ五分五分）。
//   → 「最近勝っている買い方に乗る」だけでは勝てない。ずっと同じ形で一番安定しているのは E 25日線より10%以上下（+0.47／−0.06／+0.18%、2026-06〜11 は 10月以外プラス）
import { loadAll, mean, fmt } from './lib_signals.mjs'
const D = loadAll({ withSwing: false }), { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const STY = ['A 5日で一番下げた5%', 'B 60日で一番上げた5%', 'C 値動きが小さい10%', 'D 1年の高値の2%以内', 'E 25日線より10%以上下', 'F 5日で一番上げた5%', 'G 300円未満', 'H 20日で出来高が一番増えた5%']
const M = {} // month -> style -> []
const days = bench.map(b => b.date).filter(d => d >= '2017-06-01')
for (let di = 0; di < days.length; di += 5) {
  const d = days[di], mo = d.slice(0, 7), rows = []
  for (const st of Object.values(stocks)) {
    const i = st.idx.get(d); if (i === undefined || i < 250 || st.turn[i] < 1e8) continue
    const B = st.bars; if (!B[i + 5]) continue
    const e = B[i + 1].o, ke = bi.get(B[i + 1].date), k5 = bi.get(B[i + 5].date); if (ke === undefined || k5 === undefined) continue
    const v = (B[i + 5].c / e - 1) * 100 - (bench[k5].c / bench[ke].o - 1) * 100 - 0.2
    let m25 = 0; for (let k = i - 24; k <= i; k++) m25 += B[k].c; m25 /= 25
    let hi = 0; for (let k = i - 249; k <= i; k++) hi = Math.max(hi, B[k].h)
    let sv = 0; for (let k = i - 59; k <= i; k++) { const r = Math.log(B[k].c / B[k - 1].c); sv += r * r }
    let v20 = 0, v60 = 0; for (let k = i - 19; k <= i; k++) v20 += B[k].v; for (let k = i - 79; k < i - 19; k++) v60 += B[k].v
    rows.push({ r5: B[i].c / B[i - 5].c - 1, r60: B[i].c / B[i - 60].c - 1, vol: sv, d25: B[i].c / m25 - 1, nh: B[i].c >= hi * 0.98, px: B[i].c, vr: (v20 / 20) / (v60 / 60 + 1), v })
  }
  if (rows.length < 200) continue
  const n = rows.length, o = (M[mo] ||= {}), put = (s, a) => (o[s] ||= []).push(...a.map(r => r.v))
  const top = (k, f, desc) => [...rows].sort((a, b) => desc ? b[k] - a[k] : a[k] - b[k]).slice(0, Math.floor(n * f))
  put('全部', rows); put(STY[0], top('r5', 0.05)); put(STY[1], top('r60', 0.05, true)); put(STY[2], top('vol', 0.1)); put(STY[3], rows.filter(r => r.nh))
  put(STY[4], rows.filter(r => r.d25 <= -0.1)); put(STY[5], top('r5', 0.05, true)); put(STY[6], rows.filter(r => r.px < 300)); put(STY[7], top('vr', 0.05, true))
}
const mos = Object.keys(M).sort(), avg = (mo, s) => (M[mo][s]?.length ? mean(M[mo][s]) : NaN)
console.log('最近の月ごと（5日の平均%）'); console.log(''.padEnd(26), mos.slice(-6).join('  '))
for (const s of ['全部', ...STY]) console.log(s.padEnd(26), mos.slice(-6).map(m => fmt(avg(m, s)).padStart(7)).join(' '))
// 乗りかえ
const per = m => (m < '2021-11' ? 0 : m < '2025-11' ? 1 : 2)
const rot = [[], [], []], fixed = Object.fromEntries(STY.map(s => [s, [[], [], []]])), hit = [[], [], []]
for (let k = 3; k < mos.length; k++) {
  const m = mos[k], score = s => mean([1, 2, 3].map(j => avg(mos[k - j], s)).filter(Number.isFinite))
  const best = [...STY].sort((a, b) => score(b) - score(a))[0]
  rot[per(m)].push(avg(m, best)); for (const s of STY) fixed[s][per(m)].push(avg(m, s))
  const rank = [...STY].sort((a, b) => avg(m, b) - avg(m, a)).indexOf(best); hit[per(m)].push(rank < 4 ? 1 : 0)
}
const f = a => fmt(mean(a.filter(Number.isFinite)))
console.log('\n月の平均（前半〜2021-10／後半〜2025-10／直近）')
console.log('乗りかえ（直近3か月で一番の形を使う）'.padEnd(30), rot.map(f).join(' ／ '), ' 上半分に入った割合', hit.map(a => Math.round(mean(a) * 100) + '%').join('／'))
for (const s of STY) console.log(('ずっと ' + s).padEnd(30), fixed[s].map(f).join(' ／ '))
