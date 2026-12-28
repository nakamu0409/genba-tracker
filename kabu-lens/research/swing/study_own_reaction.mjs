// 銘柄ごとの「決算の翌日の反応のくせ」は次の決算でも続くか（12/4 本人：こういうのを1つずつ見れば勝率が上がるのでは）
// 決算の日：../irhist_all.json（IR BANK・全銘柄・約10年。kind 通期・1Q〜3Q）。15:00以降の発表は翌営業日、より前はその日が反応の日
// その銘柄の過去の決算（4回以上）の平均で分け、次の決算の「寄り→引け」「前の引け→反応の日の引け」（1306 との差%）を見る。期間：前半／後半／直近
// 結果（12/4。約3.5万回。1306との差%、前半／後半／直近）：全部 寄→引 +0.03／+0.03／+0.12（上がった48／48／51%）
//   過去の寄→引の平均+1%以上の銘柄：+0.19／+0.02／−0.13、−1%未満：+0.06／−0.11／+0.26。上がった割合65%以上の銘柄：+0.04／+0.04／+0.06（上がった49／50／51%）
//   過去の翌引けの平均+2%以上：前の引け→翌引け −0.00／+0.08／+0.05
//   → 銘柄ごとの決算の反応のくせは次の決算に続かない（どの分け方でも 0 近く・勝ち48〜52%）。1銘柄の過去の表で勝率は上がらない
import { readFileSync } from 'node:fs'
import { loadAll, mean, SPLIT_DATE } from './lib_signals.mjs'
const BB = '2025-11-14', per = d => d < SPLIT_DATE ? 0 : d < BB ? 1 : 2
const irh = JSON.parse(readFileSync(new URL('../irhist_all.json', import.meta.url), 'utf-8'))
const D = loadAll({ withSwing: false, withSmall: true })
const { stocks, bench } = D, bi = new Map(bench.map((b, i) => [b.date, i]))
const G = {}
for (const [code, l] of Object.entries(irh)) {
  const st = stocks[code]; if (!st || !Array.isArray(l)) continue
  const ev = l.filter(r => /通期|1Q|2Q|3Q/.test(r.kind)).sort((a, b) => a.date.localeCompare(b.date))
  const hist = [], seen = new Set()
  for (const r of ev) {
    const i = st.idx.get(r.date); if (i === undefined) continue
    const rd = (r.time || '15:00') < '15:00' ? i : i + 1, pre = rd - 1
    if (rd >= st.bars.length || pre < 0 || seen.has(rd)) continue; seen.add(rd)
    const P = st.bars[pre], N = st.bars[rd], k0 = bi.get(P.date), k1 = bi.get(N.date); if (k0 === undefined || k1 === undefined || N.h === N.l) continue
    const oc = (N.c / N.o - 1) * 100 - (bench[k1].c / bench[k1].o - 1) * 100
    const cc = (N.c / P.c - 1) * 100 - (bench[k1].c / bench[k0].c - 1) * 100
    if (hist.length >= 4 && st.turn[pre] >= 1e8) {
      const h = hist.slice(-8), mo = mean(h.map(x => x.oc)), mc = mean(h.map(x => x.cc)), wo = h.filter(x => x.oc > 0).length / h.length
      const rec = { oc, cc, p: per(N.date) }
      const bo = mo >= 1 ? '寄→引の平均+1%以上' : mo >= 0 ? '寄→引の平均0〜+1%' : mo >= -1 ? '寄→引の平均−1〜0%' : '寄→引の平均−1%未満'
      const bw = wo >= 0.65 ? '寄→引で上がった割合65%以上' : wo <= 0.35 ? '寄→引で上がった割合35%以下' : '寄→引で上がった割合その間'
      const bc = mc >= 2 ? '翌引けの平均+2%以上' : mc >= 0 ? '翌引けの平均0〜+2%' : '翌引けの平均マイナス'
      for (const k of [bo, bw, bc, '全部']) ((G[k] ||= [[], [], []])[rec.p]).push(rec)
    }
    hist.push({ oc, cc })
  }
}
const f = (a, k) => a.length ? `${(mean(a.map(x => x[k])) >= 0 ? '+' : '') + mean(a.map(x => x[k])).toFixed(2)}` : '—'
for (const k of ['全部', '寄→引の平均+1%以上', '寄→引の平均0〜+1%', '寄→引の平均−1〜0%', '寄→引の平均−1%未満', '寄→引で上がった割合65%以上', '寄→引で上がった割合その間', '寄→引で上がった割合35%以下', '翌引けの平均+2%以上', '翌引けの平均0〜+2%', '翌引けの平均マイナス']) {
  const a = G[k]; if (!a) continue
  console.log(k.padEnd(18), '寄→引', a.map(z => f(z, 'oc')).join('／'), ' 前の引け→翌引け', a.map(z => f(z, 'cc')).join('／'), ' 寄→引が上がった', a.map(z => z.length ? Math.round(z.filter(x => x.oc > 0).length / z.length * 100) + '%' : '—').join('／'), ' 回数', a.map(z => z.length).join('／'))
}
