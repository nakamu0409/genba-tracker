// 超低位株が高く寄った日、寄りで買って「寄り+x%の指値で利確、届かなければ引けで売る」は稼げるか（12/4 本人の案：引けまで持つと悪いが、いくらで利確と決めれば儲かるのでは）
// 全銘柄（日足10年・小さい会社も）。前の日の売買代金 MINTURN 以上。寄り→（高値が寄り×(1+x)に届けば x%、届かなければ引け）。損切りなし／損切りあり（安値が寄り×(1−y)なら −y%。高値と安値の順は分からないので、両方届いた日は損切りを先とみなす＝悪い側）
// 数字は1回あたりの平均%（全体との差は取らない：1日の中の話で、全体の寄り→引けは0.1%前後）、期間：前半／後半／直近
// 結果（12/4・前の日の売買代金3,000万円以上。寄り→ 1回の平均%、前半／後半／直近）：
//   〜100円 寄り+10〜20%（185／344／112回）：損切りなし +3%利確 −4.00／−3.54／−3.87、+8% −3.89／−3.38／−4.05、引けまで −4.03／−3.88／−4.70
//   100〜300円 寄り+10〜20%：+3% −1.22／−0.93／−0.31、+10% −1.72／−1.46／−1.15、引けまで −2.83／−2.01／−2.16
//   300〜1000円 寄り+10〜20%：+3% −1.65／−0.95／−1.35、引けまで −2.37／−1.63／−2.63。寄り+20%以上・損切りあり（−5／−10%）もすべてマイナス
//   → 高く寄った株を寄りで買うと、利確の値段をどこに置いてもマイナス（寄りが一日の高値近くで、+3%にも届かない日が多い）。利確で引けよりは損が小さくなるだけ。稼ぎは「跳ねる前（前の夜のPTS・寄指の上限の内側）に買えたとき」だけ
import { loadAll, mean, SPLIT_DATE } from './lib_signals.mjs'
const BB = '2025-11-14', per = d => d < SPLIT_DATE ? 0 : d < BB ? 1 : 2
const MINTURN = +(process.env.MINTURN || 3e7)
const D = loadAll({ withSwing: false, withSmall: true })
const BANDS = [['〜100円', 0, 100], ['100〜300円', 100, 300], ['300〜1000円', 300, 1000]]
const GAPS = [[4, 10], [10, 20], [20, 999]]
const TPS = [0, 3, 5, 8, 10, 15, 20, 999]   // 0＝寄りで売る（=0%）、999＝引けまで
const SLS = [null, 5, 10]
const R = {}
for (const st of Object.values(D.stocks)) {
  const B = st.bars
  for (let i = 21; i < B.length; i++) {
    const p = B[i - 1], x = B[i]; if (!(p.c > 0) || !(x.o > 0) || x.h === x.l) continue
    if ((st.turn?.[i - 1] ?? 0) < MINTURN) continue
    const g = (x.o / p.c - 1) * 100
    const band = BANDS.find(([, lo, hi]) => p.c >= lo && p.c < hi); if (!band) continue
    const gb = GAPS.find(([lo, hi]) => g >= lo && g < hi); if (!gb) continue
    const hiP = (x.h / x.o - 1) * 100, loP = (x.l / x.o - 1) * 100, cl = (x.c / x.o - 1) * 100
    for (const sl of SLS) for (const tp of TPS) {
      let r
      if (tp === 0) r = 0
      else if (sl !== null && loP <= -sl) r = -sl
      else if (tp !== 999 && hiP >= tp) r = tp
      else r = cl
      const key = `${band[0]}|${gb.join('-')}|${sl}|${tp}`; (R[key] ||= [[], [], []])[per(x.date)].push(r)
    }
  }
}
const f = a => a.length ? `${(mean(a) >= 0 ? '+' : '') + mean(a).toFixed(2)}` : '—'
for (const [band] of BANDS) for (const gb of GAPS) {
  const n = R[`${band}|${gb.join('-')}|null|999`]; if (!n) continue
  console.log(`■ ${band} 寄り+${gb[0]}〜${gb[1] === 999 ? '' : gb[1]}%（回数 ${n.map(a => a.length).join('／')}）`)
  for (const sl of SLS) {
    const line = TPS.filter(t => t).map(tp => `${tp === 999 ? '引け' : '+' + tp}:${R[`${band}|${gb.join('-')}|${sl}|${tp}`].map(f).join('/')}`).join('  ')
    console.log(`  ${sl === null ? '損切りなし' : '損切り−' + sl + '%'}  ${line}`)
  }
}
