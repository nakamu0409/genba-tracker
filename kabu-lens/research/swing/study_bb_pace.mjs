// 12/24 本人の問い（過去問をやっていて）：会社が1日に買う量（総額 ÷ 取得期間の営業日 ÷ ふだんの売買代金）で、自社株買いの次の日の成績は変わるか。SMALL=1 で小さい会社も
// 区切りは前半だけの値で3等分してから、後半・直近で確かめる
import { readFileSync } from 'node:fs'
import { buybackPeriod as periodOf, parseBuybackPdf } from '../../../.claude/scripts/kabu-lens.mjs'
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
const { stocks, bench, events } = loadAll({ withSwing: false, withSmall: !!process.env.SMALL, evMinTurn: 5e7 })
const J = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf-8')), D = J('../bb_detail.json'), P = J('../buyback_pdfs.json')
const bi = new Map(bench.map((b, i) => [b.date, i])), per = d => (d < SPLIT_DATE ? 0 : d < '2025-11-14' ? 1 : 2)
const R = [], MISS = [], ALL = []; let all = 0
for (const e of events) {
  if (e.kind !== 'buyback') continue
  const d = { ...(D[`${e.code}|${e.date}|${e.time}`] || {}) }; const tx = P[`${e.code}|${e.date}`]?.text
  if (tx) { const x = parseBuybackPdf(tx), y = periodOf(tx, e.date); if (/取得(?:する|の|を行う)?期間.{0,60}?売出/.test(tx.normalize('NFKC').replace(/\s+/g, ''))) continue; d.amountOku = x.amount_oku ?? d.amountOku; d.days = y?.n ?? d.days; d.pct = d.pct ?? x.pct; if (!d.method) d.method = x.method }
  if (d?.method === 'ToSTNeT') continue
  const B = stocks[e.code].bars, a = B[e.i], b = B[e.i + 1]; if (!b || b.h === b.l) continue
  const T = stocks[e.code].turn[e.i], hot = d?.pct >= 2 && T < 3e8
  ALL.push({ cc: (b.c / a.c - 1) * 100, hh: (b.h / a.c - 1) * 100, p: per(e.date), base: e.score, pct: d.pct ?? null, pur: tx ? parseBuybackPdf(tx).purpose : null, T, g: (b.o / a.c - 1) * 100, pace: d.amountOku > 0 && d.days > 1 && d.days <= 800 ? d.amountOku * 1e8 / Math.max(1, d.days * 245 / 365) / T * 100 : null, oc: (b.c / b.o - 1) * 100, ex: bi.get(b.date) ? (b.c / b.o - bench[bi.get(b.date)].c / bench[bi.get(b.date)].o) * 100 : 0 })
  if (b.o > a.c * (hot ? 1.08 : 1.04)) { const g = (b.o / a.c - 1) * 100, am = d?.amountOku, bj = bench[bi.get(b.date)]; if (bj && am > 0 && d.days > 1 && d.days <= 800) MISS.push({ p: per(e.date), g, rule: e.score + (d.pct >= 2 ? 1 : 0) >= 2 || (e.score >= 1 && tx && /^(return|ma)$/.test(parseBuybackPdf(tx).purpose || '')), pace: am * 1e8 / Math.max(1, d.days * 245 / 365) / T * 100, oc: (b.c / b.o - 1) * 100, ex: (b.c / b.o - bj.c / bj.o) * 100 }); continue }
  const j = bi.get(b.date); if (!j) continue
  all++; if (!(d?.amountOku > 0) || !(d?.days > 1) || d.days > 800) continue
  const amt = d.amountOku * 1e8, wd = Math.max(1, d.days * 245 / 365), oc = (b.c / b.o - 1) * 100
  R.push({ p: per(e.date), day: b.date, rule: e.score + (d.pct >= 2 ? 1 : 0) >= 2 || (e.score >= 1 && tx && /^(return|ma)$/.test(parseBuybackPdf(tx).purpose || '')), pct: d.pct, days: d.days, T, pace: amt / wd / T * 100, tot: amt / T, oc, ex: oc - (bench[j].c / bench[j].o - 1) * 100 })
}
console.log('買えた自社株買い', all, 'うち金額と期間が分かる', R.length)
const line = (n, a) => { if (a.length < 8) return console.log(n, a.length, '少ない'); const m = mean(a.map(r => r.ex)), sd = Math.sqrt(mean(a.map(r => (r.ex - m) ** 2))); console.log(n.padEnd(26), a.length, '平均', fmt(mean(a.map(r => r.oc))), '全体比', fmt(m), 't', (m / sd * Math.sqrt(a.length)).toFixed(1), '勝ち', Math.round(a.filter(r => r.oc > 0).length / a.length * 100) + '%', [0, 1, 2].map(p => { const b = a.filter(r => r.p === p); return fmt(mean(b.map(r => r.oc))) + '(' + b.length + ')' }).join('／')) }
for (const [gn, G] of [['全部', R], ['決まりで買う（目的の決まりも）', R.filter(r => r.rule)], ['決まりで見送る', R.filter(r => !r.rule)]]) {
  console.log('\n== ' + gn); line('全体', G)
  for (const [k, n] of [['pace', '1日の買い（売買代金の%）'], ['tot', '総額÷1日の売買代金'], ['days', '期間（日）']]) {
    const s = R.filter(r => r.p === 0).map(r => r[k]).sort((a, b) => a - b), q1 = s[Math.floor(s.length / 3)], q2 = s[Math.floor(s.length * 2 / 3)]
    console.log('- ' + n, '区切り', q1.toFixed(1), q2.toFixed(1)); line('  小', G.filter(r => r[k] < q1)); line('  中', G.filter(r => r[k] >= q1 && r[k] < q2)); line('  大', G.filter(r => r[k] >= q2))
  }
  for (const [lo, hi] of [[0, 2], [2, 5], [5, 10], [10, 20], [20, 1e9]]) line(`  1日の買い ${lo}〜${hi > 1e8 ? '' : hi}%`, G.filter(r => r.pace >= lo && r.pace < hi))
}
console.log('\n== 割合が同じくらいの中で（取得の割合2%以上／未満）')
for (const [n, f] of [['2%以上', r => r.pct >= 2], ['2%未満', r => r.pct < 2]]) for (const [m, g] of [['1日10%以上', r => r.pace >= 10], ['1日10%未満', r => r.pace < 10]]) line(n + '・' + m, R.filter(r => f(r) && g(r)))

console.log('\n== 決まりで買うものを、割合2%以上かと1日の買い10%で')
for (const [n, f] of [['2%以上', r => r.pct >= 2], ['2%未満', r => r.pct < 2]]) for (const [m, g] of [['1日10%以上', r => r.pace >= 10], ['1日10%未満', r => r.pace < 10], ['6か月以内', r => r.days <= 184], ['6か月超', r => r.days > 184]]) line(n + '・' + m, R.filter(r => r.rule && f(r) && g(r)))

console.log('\n== 上限を上げたら買えたもの（決まりで買う・上限より高く始まった回）')
for (const [lo, hi] of [[4, 6], [6, 8], [8, 12], [12, 99]]) for (const [n, g] of [['1日10%以上', r => r.pace >= 10], ['5〜10%', r => r.pace >= 5 && r.pace < 10], ['5%未満', r => r.pace < 5]]) line(`寄り +${lo}〜${hi}%・${n}`, MISS.filter(r => r.rule && r.g >= lo && r.g < hi && g(r)))

// 12/24 本人の問い（藤倉コンポ 5121 のような形は勝率が低いのか）：ほかの良い条件が0で、割合2%以上だけのもの。上限より高く始まった回も入れる
console.log('\n== 良い条件が「割合2%以上」だけ')
const F = ALL.filter(r => r.base === 0 && r.pct >= 2)
line('全部', F); line('目的が還元', F.filter(r => r.pur === 'return')); line('1日の買い10%以上', F.filter(r => r.pace >= 10)); line('1日の買い5%以上', F.filter(r => r.pace >= 5)); line('売買代金5億円未満', F.filter(r => r.T < 5e8))
for (const [lo, hi] of [[-99, 0], [0, 2], [2, 4], [3, 7], [4, 8], [8, 99]]) line(`寄り ${lo}〜${hi}%`, F.filter(r => r.g >= lo && r.g < hi))
console.log('- くらべる相手'); line('良い条件0（割合2%未満）', ALL.filter(r => r.base === 0 && r.pct !== null && r.pct < 2)); line('割合2%以上＋ほか1つ以上', ALL.filter(r => r.base >= 1 && r.pct >= 2)); line('決まりで買える形・寄り+4%まで', ALL.filter(r => r.base + (r.pct >= 2) >= 2 && r.g <= 4))

// 同じ問いの続き：発表の夜の PTS で、終値の +x% で買えたとしたら（売りは翌日の引け／翌日の寄り）。買えた回だけにはしぼれない（昔の PTS の値段は無い）
const med = a => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)]
for (const [n, G] of [['割合2%以上だけの形', F], ['良い条件0の全部（割合は問わない）', ALL.filter(r => r.base === 0 && r.pct !== null)], ['良い条件0のうち、寄りが+2%以上', ALL.filter(r => r.base === 0 && r.pct !== null && r.g >= 2)]]) {
  console.log('\n== PTS で買う：' + n, G.length + '回', '翌日の寄り 中央', fmt(med(G.map(r => r.g))), '翌日の引け 中央', fmt(med(G.map(r => r.cc))), '平均', fmt(mean(G.map(r => r.cc))))
  for (const x of [0, 1, 2, 3, 4, 5, 6]) { const w = f => { const v = G.map(r => ((1 + r[f] / 100) / (1 + x / 100) - 1) * 100); return `勝ち${Math.round(v.filter(z => z > 0).length / v.length * 100)}% 平均${fmt(mean(v))}` }; console.log(`  +${x}%で買う`, '引けで売る', w('cc'), '／寄りで売る', w('g')) }
}
