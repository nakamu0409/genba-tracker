// 12/18 本人の案（決算だけでも、夜の PTS で早めに取りに行く）：株探の決算の見出し（kessan.json・2年分）で、15:00以降の発表を中身ごとに分け、
//   終値→翌日の引け（cc）・翌朝の窓（gap）・寄り→引け（oc）を 1306比% で数える。早い時間の PTS で終値+x% で買えれば、取れるのはほぼ cc − x。
//   1年目（〜2025-11-13）で選び、2年目（2025-11-14〜）で確かめる。増配・自社株買いと同じ日は別に分ける。
// 使い方: node --max-old-space-size=7000 kabu-lens/research/swing/study_kessan_pts.mjs
import { readFileSync } from 'node:fs'
import { loadAll } from './lib_signals.mjs'
import { classifyKessan } from '../../../.claude/scripts/kabu-lens.mjs'
const D = loadAll({ withSwing: false, withSmall: true, evMinTurn: 3e7 })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const K = JSON.parse(readFileSync(new URL('../kessan.json', import.meta.url), 'utf-8'))
const per = d => (d < '2025-11-14' ? 0 : 1)
const rows = []
for (const [code, list] of Object.entries(K)) {
  const st = stocks[code]; if (!st) continue
  const by = new Map()
  for (const x of list) { const [d, t] = x.t.split('T'); if (t < '15:00') continue; (by.get(d) || by.set(d, []).get(d)).push(x.title) }
  for (const [d, titles] of by) {
    const i = st.idx.get(d); if (i === undefined || i < 25) continue
    const B = st.bars, x = B[i + 1]; if (!x || x.h === x.l) continue // 張り付いて買えない日は除く
    const k0 = bi.get(d), k1 = bi.get(x.date); if (k0 === undefined || k1 === undefined) continue
    const T = titles.join(' ')
    const cls = titles.map(classifyKessan)
    const up = Math.max(...cls.map(c => c.kind === 'REVISE_UP' ? (c.revise_pct ?? 0) : -1))
    const kind = cls.some(c => c.kind === 'REVISE_UP') ? 'REVISE_UP' : cls.some(c => c.kind === 'REVISE_DOWN') ? 'REVISE_DOWN' : cls.some(c => c.kind === 'GOOD') ? 'GOOD' : cls.some(c => c.kind === 'BAD') ? 'BAD' : 'OTHER'
    const m = T.match(/([\d.]+)(％|%)増益|([\d.]+)倍増益/), gr = m ? (m[3] ? (Number(m[3]) - 1) * 100 : Number(m[1])) : null
    const mc = (bench[k1].c / bench[k0].c - 1) * 100, mo = (bench[k1].c / bench[k1].o - 1) * 100
    const hold = {}
    for (const N of [1, 2, 3, 5, 10]) { const y = B[i + N]; if (!y) continue; const k2 = bi.get(y.date); if (k2 === undefined) continue; hold[N] = (y.c / x.o - 1) * 100 - (bench[k2].c / bench[k1].o - 1) * 100 }
    rows.push({ ccRaw: (x.c / B[i].c - 1) * 100, hold, date: x.date, kind, up, gr, rec: /最高益/.test(T), div: /増配/.test(T), turn: st.turn[i], cc: (x.c / B[i].c - 1) * 100 - mc, gap: (x.o / B[i].c - 1) * 100, oc: (x.c / x.o - 1) * 100 - mo, hi: (x.h / B[i].c - 1) * 100 })
  }
}
const av = a => a.length ? (a.reduce((s, v) => s + v, 0) / a.length).toFixed(2) : '—'
const md = a => a.length ? [...a].sort((p, q) => p - q)[a.length >> 1].toFixed(1) : '—'
const show = (n, f) => { const a = rows.filter(f); const g = [0, 1].map(p => a.filter(r => per(r.date) === p)); console.log(`  ${n}: 件 ${g.map(x => x.length).join('／')}・終値→翌日引け ${g.map(x => av(x.map(r => r.cc))).join('／')}（真ん中 ${g.map(x => md(x.map(r => r.cc))).join('／')}・プラス ${g.map(x => Math.round(x.filter(r => r.cc > 0).length / (x.length || 1) * 100) + '%').join('／')}）・窓の真ん中 ${md(a.map(r => r.gap))}%・寄→引 ${g.map(x => av(x.map(r => r.oc))).join('／')}`) }
console.log('15:00以降の決算・修正（1年目／2年目）。1306比%', rows.length)
show('全部', () => true)
console.log('■ 増配なし')
const nd = r => !r.div
show('上方修正 0〜10%', r => nd(r) && r.kind === 'REVISE_UP' && r.up < 10)
show('上方修正 10〜30%', r => nd(r) && r.kind === 'REVISE_UP' && r.up >= 10 && r.up < 30)
show('上方修正 30〜100%', r => nd(r) && r.kind === 'REVISE_UP' && r.up >= 30 && r.up < 100)
show('上方修正 100%以上', r => nd(r) && r.kind === 'REVISE_UP' && r.up >= 100)
show('良い（修正なし）・最高益', r => nd(r) && r.kind === 'GOOD' && r.rec)
show('良い（修正なし）・増益 50%以上', r => nd(r) && r.kind === 'GOOD' && !r.rec && r.gr >= 50)
show('良い（修正なし）・増益 50%未満', r => nd(r) && r.kind === 'GOOD' && !r.rec && (r.gr == null || r.gr < 50))
show('悪い（減益・赤字）', r => nd(r) && r.kind === 'BAD')
show('下方修正', r => nd(r) && r.kind === 'REVISE_DOWN')
console.log('■ 増配つき')
show('増配＋上方修正', r => r.div && r.kind === 'REVISE_UP')
show('増配＋良い', r => r.div && r.kind === 'GOOD')
console.log('■ 会社の大きさ（上方修正 10〜100%・増配なし）')
for (const [n, lo, hi] of [['売買代金3億未満', 0, 3e8], ['3〜30億', 3e8, 3e9], ['30億以上', 3e9, 1e99]]) show(n, r => nd(r) && r.kind === 'REVISE_UP' && r.up >= 10 && r.up < 100 && r.turn >= lo && r.turn < hi)
console.log('■ 最高益＋上方修正（増配なし）'); show('当てはまる', r => nd(r) && r.kind === 'REVISE_UP' && r.rec && r.up >= 10)

// 12/18 本人「決算は始値でもいい」：始値で買って N 日後の引け（1306比%、1年目／2年目）を、窓の大きさごとに
const showH = (n, f) => { const a = rows.filter(f); console.log(`  ${n}（${[0, 1].map(p => a.filter(r => per(r.date) === p).length).join('／')}）: ` + [1, 2, 3, 5, 10].map(N => `${N}日 ` + [0, 1].map(p => av(a.filter(r => per(r.date) === p && r.hold[N] != null).map(r => r.hold[N]))).join('／')).join('  ')) }
for (const [nm, f] of [['上方修正 10〜100%（増配なし）', r => !r.div && r.kind === 'REVISE_UP' && r.up >= 10 && r.up < 100], ['上方修正 0〜10%（増配なし）', r => !r.div && r.kind === 'REVISE_UP' && r.up < 10], ['最高益・増益50%以上（修正なし・増配なし）', r => !r.div && r.kind === 'GOOD' && (r.rec || r.gr >= 50)]]) {
  console.log(`\n■ ${nm}：始値で買う（窓ごと）`)
  showH('全部', f)
  for (const [n, lo, hi] of [['窓 0%以下', -99, 0], ['窓 0〜2%', 0, 2], ['窓 2〜5%', 2, 5], ['窓 5〜10%', 5, 10], ['窓 10%超', 10, 999]]) showH(n, r => f(r) && r.gap > lo && r.gap <= hi)
}

// 12/18 本人の希望：「PTS で終値の +x% までなら買ってよい」の表。PTS で終値×(1+x) で買えたとして、翌日の寄りで売る／引けで売るの平均（そのままの%。1年目／2年目）と勝ち
// 注意：夜の PTS でその値段で必ず買えたとみる（早い時間ほど近い）。PTS の昔の値段は無いので、この x で実際に買えたかは確かめられない
{
  const cats = [
    ['上方修正 0〜10%', r => !r.div && r.kind === 'REVISE_UP' && r.up < 10],
    ['上方修正 10〜30%', r => !r.div && r.kind === 'REVISE_UP' && r.up >= 10 && r.up < 30],
    ['上方修正 30〜100%', r => !r.div && r.kind === 'REVISE_UP' && r.up >= 30 && r.up < 100],
    ['上方修正 100%以上', r => !r.div && r.kind === 'REVISE_UP' && r.up >= 100],
    ['最高益＋上方修正10%以上', r => !r.div && r.kind === 'REVISE_UP' && r.rec && r.up >= 10],
    ['決算と同じ日の増配（良い決算・修正）', r => r.div && (r.kind === 'GOOD' || r.kind === 'REVISE_UP')],
    ['修正なし・最高益', r => !r.div && r.kind === 'GOOD' && r.rec],
    ['修正なし・増益50%以上', r => !r.div && r.kind === 'GOOD' && !r.rec && r.gr >= 50]
  ]
  const raw = rows // gap・hi は終値からのそのままの%。翌日引けのそのままの% は cc に市場分が引かれているので作り直す
  console.log('\n■■ PTS で終値+x% で買って翌日に売った場合（そのままの%。1年目／2年目）')
  for (const [n, f] of cats) {
    const a = raw.filter(f)
    console.log(`\n${n}（${a.filter(r => per(r.date) === 0).length}／${a.filter(r => per(r.date) === 1).length}件）`)
    for (const x of [0, 1, 2, 3, 5, 7, 10]) {
      const g = [0, 1].map(p => a.filter(r => per(r.date) === p))
      const sc = g.map(b => b.map(r => ((1 + r.ccRaw / 100) / (1 + x / 100) - 1) * 100 - 0.2))
      const so = g.map(b => b.map(r => ((1 + r.gap / 100) / (1 + x / 100) - 1) * 100 - 0.2))
      const w = v => Math.round(v.filter(z => z > 0).length / (v.length || 1) * 100)
      console.log(`  +${x}%：寄りで売る ${so.map(av).join('／')}（勝ち ${so.map(w).join('／')}%）・引けで売る ${sc.map(av).join('／')}（勝ち ${sc.map(w).join('／')}%）`)
    }
  }
}
