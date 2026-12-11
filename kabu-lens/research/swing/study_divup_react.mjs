// 増配の翌朝の反応の大きさは何で決まるか（12/2 本人の問い：同じ「増配＋上方修正」でも、翌朝の寄りが+11%の会社と+2.4%の会社があった）
// 増配（15:00以降・決算と別の日）について、翌朝の寄りの窓と、終値→翌日引け（全体との差）を、(1) 同じ日の上方修正の大きさ（株探の見出し・2年）、(2) 会社の大きさ（20日平均の売買代金・10年）、(3) 業種が銀行か で分ける
// 結果（12/2）：反応の大きさを一番よく分けるのは「同じ日の上方修正の大きさ」。増配で修正+10%未満は寄りの真ん中 +1.7%（+5%超は8%）、+10〜30% は +4.3%（47%）、+30〜100% は +11.4%（75%・12回）。
//  終値→翌日引けも +2.41／+6.38／+11.59% と同じ順。会社の大きさは少しだけ（売買代金3億円未満 +2.1%、30億円以上 +1.3%）。銀行かどうか・市場はほぼ関係ない。
//  → 小さい修正の増配は寄り+2%前後でふつう、大きい修正（数倍）は+10%前後でふつう。大きい上方修正つきの増配は、×1.02 の寄指ではまず買えない。
import { readFileSync } from 'node:fs'
import { loadAll, mean, SPLIT_DATE } from './lib_signals.mjs'
const D = loadAll({ withSwing: false, withSmall: true, evMinTurn: 3e7 })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const K = JSON.parse(readFileSync(new URL('../kessan.json', import.meta.url), 'utf-8'))
const REV = {}
for (const [code, l] of Object.entries(K)) for (const x of l) { const m = x.title.match(/今期.*?を([0-9.]+)(％|倍)上方修正/); if (!m) continue; const pct = m[2] === '倍' ? (Number(m[1]) - 1) * 100 : Number(m[1]); REV[`${code}|${x.t.slice(0, 10)}`] = pct }
const M = JSON.parse(readFileSync(new URL('../jq_master.json', import.meta.url), 'utf-8'))
const s17 = {}, mkt = {}
for (const l of Object.values(M)) for (const r of l) { s17[r.Code.slice(0, 4)] = r.S17Nm; mkt[r.Code.slice(0, 4)] = r.MktNm }
const R = []
for (const e of D.events) {
  if (e.kind !== 'divup') continue
  const st = stocks[e.code], B = st.bars, k = e.i + 1, c = B[e.i].c
  if (!B[k] || B[k].h === B[k].l) continue
  const k0 = bi.get(B[e.i].date), k1 = bi.get(B[k].date); if (k0 === undefined || k1 === undefined) continue
  R.push({ d: e.date, rev: REV[`${e.code}|${e.date}`], turn: st.turn[e.i], bank: s17[e.code] === '銀行', mkt: mkt[e.code] || '',
    gap: (B[k].o / c - 1) * 100, c2c: (B[k].c / c - 1) * 100 - (bench[k1].c / bench[k0].c - 1) * 100, o2c: (B[k].c / B[k].o - 1) * 100 - (bench[k1].c / bench[k1].o - 1) * 100 })
}
const show = (n, a) => { if (!a.length) return console.log(`  ${n.padEnd(26)} 0`); const g = a.map(r => r.gap).sort((x, y) => x - y); console.log(`  ${n.padEnd(26)} ${String(a.length).padStart(4)}回 寄りの真ん中 ${g[a.length >> 1].toFixed(1)}%・平均 ${mean(g).toFixed(1)}% ／ 寄り+5%超 ${(a.filter(r => r.gap > 5).length / a.length * 100).toFixed(0)}% ／ 終値→翌日引け ${mean(a.map(r => r.c2c)).toFixed(2)}% ／ 寄り→引け ${mean(a.map(r => r.o2c)).toFixed(2)}%`) }
console.log('■ 増配 全部'); show('全部', R)
console.log('■ 同じ日の上方修正の大きさ（株探の見出しがある2年分）')
const W = R.filter(r => r.d >= '2024-11-19')
show('修正なし（見出しで見つからない）', W.filter(r => r.rev === undefined))
show('上方修正 +10%未満', W.filter(r => r.rev !== undefined && r.rev < 10))
show('上方修正 +10〜30%', W.filter(r => r.rev >= 10 && r.rev < 30))
show('上方修正 +30〜100%', W.filter(r => r.rev >= 30 && r.rev < 100))
show('上方修正 2倍以上', W.filter(r => r.rev >= 100))
console.log('■ 会社の大きさ（20日平均の売買代金・10年）')
show('3億円未満', R.filter(r => r.turn < 3e8))
show('3〜10億円', R.filter(r => r.turn >= 3e8 && r.turn < 1e9))
show('10〜30億円', R.filter(r => r.turn >= 1e9 && r.turn < 3e9))
show('30億円以上', R.filter(r => r.turn >= 3e9))
console.log('■ 業種・市場')
show('銀行', R.filter(r => r.bank))
show('銀行以外', R.filter(r => !r.bank))
show('グロース', R.filter(r => /グロース|マザーズ/.test(r.mkt)))
show('プライム', R.filter(r => /プライム|第一部/.test(r.mkt)))
