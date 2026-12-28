// 超低位株（1円刻みで1刻みが1%近くある株）の寄指の上限（12/3 本人の問い：41円の株で「終値×1.02 を切り下げ」だと終値と同じ値段になり、ほぼ買えない。%ではなく刻みで考えたら？）
// 企業の行動（自社株買い・増配・受注・上方修正+10〜30%）のうち、終値が lowMax 円未満のもの。翌朝の寄指の上限を次の形で比べる：
//   今（終値×1.02 を切り下げ。自社株買いは×1.04）／×1.02 を切り上げ／終値+1円／+2円／+3円／+4%まで／+6%まで（切り下げ）
// 寄りが上限以下なら寄りで買い、その日の引けで売る（全体＝1306 の寄り→引けとの差%）。1回の機会あたり＝買えた割合×買えたときの平均。期間：前半／後半／直近
// 結果（12/3）：データが足りない。終値100円未満の企業の行動は10年で7回だけ（前半4／後半3／直近0）。100〜200円は33回、200〜300円は50回。
//   100〜200円：今（×1.02切り下げ）1回あたり +0.70／+1.41%、+4%まで +0.70／+1.15、+6%まで +0.55／+1.35、終値+1〜3円 +0.65／+0.92〜1.01 → 今の形より良いものは無い。
//   200〜300円：今 −0.48／+0.45／+0.16、+6%まで −0.11／+0.01／+0.74（直近は10回）→ 決め手なし。
//   考え方：41円の株は1円＝2.4%。この形の稼ぎ（平均+0.5〜0.9%）は1刻みより小さく、寄りが1円ずれるだけで消える。超低位株は刻みの都合で「割合の決まり」が働きにくい
import { readFileSync } from 'node:fs'
import { loadAll, mean, SPLIT_DATE } from './lib_signals.mjs'
const BB = '2025-11-14', per = d => d < SPLIT_DATE ? 0 : d < BB ? 1 : 2
const D = loadAll({ withSwing: false, withSmall: true })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const idx = st => st._m || (st._m = new Map(st.bars.map((b, i) => [b.date, i])))
const R = []
const add = (code, i, kind, date) => {
  const st = stocks[code]; if (!st) return
  const B = st.bars, x = B[i + 1], c = B[i].c; if (!x || x.h === x.l || !(c > 0)) return
  const k = bi.get(x.date); if (k === undefined) return
  R.push({ code, kind, date, c, o: x.o, cl: x.c, bOC: (bench[k].c / bench[k].o - 1) * 100, p: per(date), turn: st.turn?.[i] })
}
for (const e of D.events) if (e.kind !== 'split') add(e.code, e.i, e.kind, e.date)
// 上方修正（株探の見出し・2年。15:00以降・+10〜30%）
try {
  const K = JSON.parse(readFileSync(new URL('../kessan.json', import.meta.url), 'utf-8'))
  for (const [code, l] of Object.entries(K)) for (const x of l) {
    const m = x.title.match(/今期.*?を([0-9.]+)(％|倍)上方修正/); if (!m) continue
    if (/上期|下期|1-|4-|7-|10-|決算|着地|期末/.test(x.title.split('、')[1]?.split('を')[0] || '')) continue
    const pct = m[2] === '倍' ? (Number(m[1]) - 1) * 100 : Number(m[1]); if (pct < 10 || pct >= 30) continue
    const [d, t] = x.t.split('T'); if (t < '15:00') continue
    const st = stocks[code]; if (!st) continue; const i = idx(st).get(d); if (i === undefined) continue
    add(code, i, 'revup', d)
  }
} catch {}
const V = [
  ['今（×1.02切り下げ、自社株買い×1.04）', r => Math.floor(r.c * (r.kind === 'buyback' ? 1.04 : 1.02))],
  ['×1.02（×1.04）を切り上げ', r => Math.ceil(r.c * (r.kind === 'buyback' ? 1.04 : 1.02) - 1e-9)],
  ['終値+1円', r => r.c + 1], ['終値+2円', r => r.c + 2], ['終値+3円', r => r.c + 3],
  ['+4%まで（切り下げ）', r => Math.floor(r.c * 1.04)], ['+6%まで（切り下げ）', r => Math.floor(r.c * 1.06)],
  ['「今」と「終値+2円」の高いほう', r => Math.max(Math.floor(r.c * (r.kind === 'buyback' ? 1.04 : 1.02)), r.c + 2)],
]
const fmt = v => (v >= 0 ? '+' : '') + v.toFixed(2)
for (const [nm, lo, hi] of [['終値100円未満', 0, 100], ['100〜200円', 100, 200], ['200〜300円', 200, 300]]) {
  const a = R.filter(r => r.c >= lo && r.c < hi)
  console.log(`■ ${nm} ${a.length}回（${[0, 1, 2].map(p => a.filter(r => r.p === p).length).join('／')}）`)
  for (const [vn, f] of V) {
    const s = [0, 1, 2].map(p => {
      const b = a.filter(r => r.p === p); if (!b.length) return '—'
      const fill = b.filter(r => r.o <= f(r)), g = fill.map(r => (r.cl / r.o - 1) * 100 - r.bOC)
      return `買えた${Math.round(fill.length / b.length * 100)}% 平均${g.length ? fmt(mean(g)) : '—'} 1回あたり${fmt(g.reduce((x, y) => x + y, 0) / b.length)}`
    })
    console.log(`  ${vn.padEnd(24)} ${s.join(' ｜ ')}`)
  }
}
// 寄りの高さ（終値からの円）ごとの寄り→引け（100円未満）
{ const a = R.filter(r => r.c < 100)
  console.log('■ 100円未満：寄りが終値から何円上か（寄り→引け 全体との差%、前半／後半／直近）')
  for (const t of [-99, 0, 1, 2, 3, 4, 5]) { const b = a.filter(r => t === -99 ? r.o - r.c < 0 : t === 5 ? r.o - r.c >= 5 : r.o - r.c === t)
    console.log(`  ${t === -99 ? '下で寄り' : t === 5 ? '+5円以上' : '+' + t + '円'}  ${[0, 1, 2].map(p => { const g = b.filter(r => r.p === p).map(r => (r.cl / r.o - 1) * 100 - r.bOC); return g.length ? fmt(mean(g)) + '(' + g.length + ')' : '—' }).join('／')}`) } }
