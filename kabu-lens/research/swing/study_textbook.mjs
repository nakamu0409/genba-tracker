// 教科書の形を数字で確かめる（11/29 本人の希望：入門書のゴールデンクロス・はらみ線・三角保ち合い・PER/PBR/ROE の組み合わせ）
// 日足10年（wide.json の約1,150銘柄、売買代金1億円以上の日だけ）。合図の次の日の寄りで買い、5日後・20日後の引けまでの全体（1306）との差%。
// 比べる相手：同じ銘柄・同じ期間で、どの日に買っても（全部の日の平均）。期間：前半／後半／直近
// 1) 週足 13週線と26週線のゴールデンクロス（買い）・デッドクロス（売り＝下がるか）
// 2) はらみ線：前の日が大きな足（実体が20日平均の値幅の1.2倍以上）、今日の実体が前の日の実体の中に収まる。陰の陽・陰の陰・陽の陽・陽の陰
// 3) 保ち合いからの上抜け：直近30日の高値の並びと安値の並びの傾き（回帰）で 上昇三角（高値ほぼ水平・安値上向き）／ペナント（高値下向き・安値上向き）／ウエッジ（両方下向き）、今日の終値が30日の高値を上抜けた日
// 4) PER・PBR・ROE（J-Quants 2年分・約500銘柄。ROE＝EPS÷BPS）：月の初めに ROE 上位3割×PBR 下位3割（教科書の「A社」）とそれ以外の20日後
// 結果（11/29）：週足ゴールデンクロスはどの日に買っても同じ、デッドクロスは後半・直近だけ効く。はらみ線4つはどれも3期間そろわない。保ち合いの上抜けは負け。
//  PBR・PER の低い株は2年分で1回ごと +1〜1.5%（20日）勝つが、本番の口座に入れても円ではほぼ差なし（study_combined の maxPBRSoft・pbrFirst）。くわしい数字は HANDOFF の候補30
import { readFileSync } from 'node:fs'
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
const BB = '2025-11-14', per = d => (d < SPLIT_DATE ? 0 : d < BB ? 1 : 2)
const { stocks, bench } = loadAll({ withSwing: false })
const bi = new Map(bench.map((b, i) => [b.date, i]))
const G = {}
const add = (g, p, v5, v20) => { const x = (G[g] ||= { a5: [[], [], []], a20: [[], [], []] }); if (v5 != null) x.a5[p].push(v5); if (v20 != null) x.a20[p].push(v20) }
const fwd = (B, i, h) => { const e = B[i + 1], x = B[i + h]; if (!e || !x) return null; const k0 = bi.get(e.date), k1 = bi.get(x.date); if (k0 === undefined || k1 === undefined) return null; return (x.c / e.o - 1) * 100 - (bench[k1].c / bench[k0].o - 1) * 100 }
for (const st of Object.values(stocks)) {
  const B = st.bars
  // 週足（金曜＝週の最後の日）
  const wk = []
  for (let i = 0; i < B.length; i++) { const d = new Date(B[i].date + 'T00:00:00Z'), n = B[i + 1] ? new Date(B[i + 1].date + 'T00:00:00Z') : null; if (!n || n.getUTCDay() < d.getUTCDay() || (n - d) / 864e5 > 3) wk.push({ i, c: B[i].c }) }
  const sma = (a, j, n) => { if (j < n - 1) return null; let s = 0; for (let k = j - n + 1; k <= j; k++) s += a[k].c; return s / n }
  for (let j = 26; j < wk.length; j++) {
    const i = wk[j].i; if (st.turn[i] < 1e8) continue
    const a0 = sma(wk, j - 1, 13), b0 = sma(wk, j - 1, 26), a1 = sma(wk, j, 13), b1 = sma(wk, j, 26)
    if (a0 == null || b0 == null) continue
    const p = per(B[i].date)
    if (a0 <= b0 && a1 > b1) add('1 週足ゴールデンクロス（13週>26週）', p, fwd(B, i, 5), fwd(B, i, 20))
    if (a0 >= b0 && a1 < b1) add('1 週足デッドクロス', p, fwd(B, i, 5), fwd(B, i, 20))
  }
  let rng = 0
  for (let i = 31; i < B.length - 21; i++) {
    if (st.turn[i] < 1e8) continue
    rng = 0; for (let k = i - 20; k < i; k++) rng += B[k].h - B[k].l; rng /= 20
    const p = per(B[i].date)
    add('0 比べる相手（どの日でも）', p, fwd(B, i, 5), fwd(B, i, 20))
    const y = B[i - 1], t = B[i]
    const yb = Math.abs(y.c - y.o), tb = Math.abs(t.c - t.o)
    if (yb >= 1.2 * rng && Math.max(t.o, t.c) <= Math.max(y.o, y.c) && Math.min(t.o, t.c) >= Math.min(y.o, y.c) && tb > 0) {
      const name = (y.c < y.o ? '陰の' : '陽の') + (t.c >= t.o ? '陽はらみ' : '陰はらみ')
      add('2 はらみ線・' + name, p, fwd(B, i, 5), fwd(B, i, 20))
    }
    // 保ち合い（30日）
    const n = 30, xs = [...Array(n).keys()]
    const hs = B.slice(i - n, i).map(b => b.h), ls = B.slice(i - n, i).map(b => b.l)
    const slope = a => { const mx = (n - 1) / 2, my = mean(a); let s1 = 0, s2 = 0; xs.forEach((x, k) => { s1 += (x - mx) * (a[k] - my); s2 += (x - mx) ** 2 }); return s1 / s2 / my * 100 } // 1日あたり%
    const hi = Math.max(...hs)
    if (t.c > hi) {
      const sh = slope(hs), sl = slope(ls)
      const kind = Math.abs(sh) < 0.05 && sl > 0.1 ? '上昇三角' : sh < -0.05 && sl > 0.05 ? 'ペナント' : sh < -0.05 && sl < -0.05 ? 'ウエッジ（下向き）' : null
      if (kind) add('3 保ち合いの上抜け・' + kind, p, fwd(B, i, 5), fwd(B, i, 20))
      add('3 参考：30日高値の上抜け（全部）', p, fwd(B, i, 5), fwd(B, i, 20))
    }
  }
}
// 4) PER・PBR・ROE
try {
  const f = JSON.parse(readFileSync(new URL('../jq_fins.json', import.meta.url), 'utf-8'))
  const FS = {}
  for (const l of Object.values(f)) for (const r of l) { const e = +r.EPS, b = +r.BPS; if (r.CurPerType === 'FY' && Number.isFinite(e) && Number.isFinite(b) && b > 0 && r.EPS !== '' && r.BPS !== '') (FS[r.Code.slice(0, 4)] ||= []).push([r.DiscDate, e, b]) }
  const months = [...new Set(bench.map(b => b.date.slice(0, 7)))].filter(m => m >= '2024-10')
  for (const m of months) {
    const rows = []
    for (const [code, l] of Object.entries(FS)) {
      const st = stocks[code]; if (!st) continue
      const i = st.bars.findIndex(b => b.date >= m + '-01'); if (i < 1) continue
      let last = null; for (const r of l.sort((a, b) => a[0].localeCompare(b[0]))) if (r[0] < st.bars[i].date) last = r
      if (!last) continue
      const pr = st.bars[i - 1].c, roe = last[1] / last[2] * 100, pbr = pr / last[2], perx = last[1] > 0 ? pr / last[1] : null
      rows.push({ st, i: i - 1, roe, pbr, perx })
    }
    if (rows.length < 50) continue
    const q = (a, k, qq) => { const v = a.map(r => r[k]).filter(x => x != null).sort((x, y) => x - y); return v[Math.floor(v.length * qq)] }
    const roe70 = q(rows, 'roe', 0.7), pbr30 = q(rows, 'pbr', 0.3), per30 = q(rows, 'perx', 0.3)
    for (const r of rows) {
      const p = r.st.bars[r.i].date < '2025-11-01' ? 1 : 2
      const v20 = fwd(r.st.bars, r.i, 20)
      add('4 全部（2年・約500銘柄）', p, null, v20)
      if (r.roe >= roe70 && r.pbr <= pbr30) add('4 ROE上位3割×PBR下位3割（教科書のA社）', p, null, v20)
      if (r.pbr <= pbr30) add('4 PBR下位3割', p, null, v20)
      if (r.perx != null && r.perx <= per30) add('4 PER下位3割', p, null, v20)
      if (r.roe >= roe70) add('4 ROE上位3割', p, null, v20)
    }
  }
} catch (e) { console.log('4 は確認できず', e.message) }
console.log('（全体との差%。5日後 ／ 20日後。各：前半／後半／直近（回数））')
for (const g of Object.keys(G).sort()) { const x = G[g]; console.log(`${g.padEnd(30)} 5日 ${x.a5.map(a => fmt(mean(a))).join('／')}  20日 ${x.a20.map(a => fmt(mean(a)) + '(' + a.length + ')').join('／')}`) }
