// 高く寄った日は寄りで売るのが得か（12/3 本人の問い：低位株以外でも、PTS や寄りで売ればいい場面は？）
// 全銘柄（日足10年・20日平均の売買代金1億円以上）の「前の日の終値から高く寄った日」の寄り→引け（全体＝1306 との差%）を、窓の大きさ・値段の帯ごとに。期間：前半／後半／直近
// 寄り→引けがマイナスなら、持っている株は「寄りで売る」ほうが引けまで持つより得
// 結果（12/3。寄り→引け 全体との差%、前半／後半／直近）：
//   寄り+10〜15%：〜300円 −2.42／−3.01／−4.08、300〜1000円 −1.91／−0.92／−1.54、1000〜3000円 −1.59／−0.71／−0.14、3000円〜 −1.24／−0.36／−0.84
//   寄り+15%以上：〜300円 −3.59／−4.59／−4.31、300〜1000円 −2.77／−2.55／−3.21、1000〜3000円 −2.87／−2.32／−1.11、3000円〜 −2.90／−2.12／−3.03
//   寄り+4〜6%：〜300円だけ −0.65／−0.50／−0.41（ほかの帯は0近く）。寄り+2〜4% はどの帯も0近く
//   → 値段の帯を問わず、+10%以上高く寄った日は場中に売られる（3つの期間すべて）。持っている株が+10%以上で寄ったら寄りで売るほうが得。低位株（300円未満）は+4%から
import { loadAll, mean, SPLIT_DATE } from './lib_signals.mjs'
const BB = '2025-11-14', per = d => d < SPLIT_DATE ? 0 : d < BB ? 1 : 2
const D = loadAll({ withSwing: false, withSmall: true })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const G = {}
const BANDS = [['〜300円', 0, 300], ['300〜1000円', 300, 1000], ['1000〜3000円', 1000, 3000], ['3000円〜', 3000, 1e9]]
const GAPS = [[2, 4], [4, 6], [6, 10], [10, 15], [15, 999]]
for (const st of Object.values(stocks)) {
  const B = st.bars
  for (let i = 21; i < B.length; i++) {
    const p = B[i - 1], x = B[i]; if (!(p.c > 0) || x.h === x.l) continue
    if ((st.turn?.[i - 1] ?? 0) < 1e8) continue
    const g = (x.o / p.c - 1) * 100; if (g < 2) continue
    const k = bi.get(x.date); if (k === undefined) continue
    const oc = (x.c / x.o - 1) * 100 - (bench[k].c / bench[k].o - 1) * 100
    const band = BANDS.find(([, lo, hi]) => p.c >= lo && p.c < hi)[0]
    const gb = GAPS.find(([lo, hi]) => g >= lo && g < hi); if (!gb) continue
    const key = band + '|' + gb.join('-'); (G[key] ||= [[], [], []])[per(x.date)].push(oc)
  }
}
const f = a => a.length ? `${(mean(a) >= 0 ? '+' : '') + mean(a).toFixed(2)}(${a.length})` : '—'
for (const [band] of BANDS) {
  console.log('■ ' + band)
  for (const gb of GAPS) { const a = G[band + '|' + gb.join('-')]; if (a) console.log(`  寄り+${gb[0]}〜${gb[1] === 999 ? '' : gb[1]}%  寄り→引け ${a.map(f).join(' ／ ')}  上がった割合 ${a.map(z => z.length ? Math.round(z.filter(v => v > 0).length / z.length * 100) + '%' : '—').join('／')}`) }
}
