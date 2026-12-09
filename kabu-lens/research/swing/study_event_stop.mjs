// 企業の行動を寄りで買った日に、寄りから −X% の逆指値を置くと、大きく負ける日を抑えて稼ぎも守れるか（12/9 本人の問い：負けるのは仕方ないが、大きく下げすぎ。9658 は寄り1,616→場中1,537）
// 日足（10年）：安値が寄り×(1−X%) 以下なら、その値段で売れたとみる（窓で飛ぶことは場中には無いので、そのまま）。届かなければ引け。TOPIX との差 − 0.2%（損切りで売った日も同じ）
// 対象：今の本番に近い買い方で寄りで買えた日（自社株買い：良い条件1つ以上・寄指×1.04／増配：寄指×1.02）。期間：前半／後半／直近
// 結果（12/9。寄りで買えた1,413回）：引けまで（今）+0.10／+0.26／+0.37%・悪い方1% −7.34%・勝ち52%。−2% −0.03／+0.17／+0.41（悪い方1% −3.64）、−3% +0.02／+0.21／+0.53（−4.59）、−4% −0.03／+0.23／+0.38、−5% +0.01／+0.27／+0.48（−5.83）、−7% +0.04／+0.25／+0.43（−7.30）。引けまでで −4%以下の日は92回（6.5%）。→ 損切りは平均をほぼ変えずに一番悪い日を小さくする（−5% で後半・直近は同じか良く、前半だけ −0.09）。3つそろって良くはないので「稼ぎを増やす」決まりではなく「大負けの保険」。楽天は同じ株に逆指値と引成を同時に出せないので、11:30 に入れ替える手間がある
import { loadAll, mean } from './lib_signals.mjs'
const D = loadAll({ withSwing: false, withSmall: true })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const per = d => d < '2021-11-18' ? 0 : d < '2025-11-14' ? 1 : 2
const rows = []
for (const e of D.events) {
  if (!((e.kind === 'buyback' && e.score >= 1) || e.kind === 'divup')) continue
  const st = stocks[e.code]; if (!st) continue
  const B = st.bars, k = e.i + 1; if (k >= B.length) continue
  const c0 = B[e.i].c, o = B[k].o
  if (!(o > 0) || o > c0 * (e.kind === 'buyback' ? 1.04 : 1.02) || B[k].h === B[k].l) continue
  const j = bi.get(B[k].date); if (j === undefined) continue
  const bm = (bench[j].c / bench[j].o - 1) * 100
  const r = { d: B[k].date, base: (B[k].c / o - 1) * 100 - bm - 0.2 }
  for (const x of [2, 3, 4, 5, 7]) { const L = o * (1 - x / 100); r['s' + x] = (B[k].l <= L ? -x : (B[k].c / o - 1) * 100) - bm - 0.2 }
  rows.push(r)
}
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))] }
console.log('件数', rows.length, [0, 1, 2].map(p => rows.filter(r => per(r.d) === p).length).join('／'))
for (const k of ['base', 's2', 's3', 's4', 's5', 's7']) {
  const lab = k === 'base' ? '引けまで（今）' : `寄りから−${k.slice(1)}%で損切り`
  const m = [0, 1, 2].map(p => mean(rows.filter(r => per(r.d) === p).map(r => r[k])).toFixed(2)).join('／')
  const a = rows.map(r => r[k])
  console.log(lab.padEnd(16), m, ' 悪い方5% ', q(a, 0.05).toFixed(2), ' 悪い方1% ', q(a, 0.01).toFixed(2), ' 勝ち', (a.filter(v => v > 0).length / a.length * 100).toFixed(0) + '%')
}
const lose = rows.filter(r => r.base <= -4)
console.log('引けまでで −4%以下の日', lose.length, '件（', (lose.length / rows.length * 100).toFixed(1), '%）')
