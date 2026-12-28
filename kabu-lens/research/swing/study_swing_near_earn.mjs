// スイングの候補を「次の決算までの日数」で分ける（12/10 本人の問い：決算が近いところを対象にするのはどうか。良い条件の上乗せとして、または条件なしでも結果が良ければ）
// 決算の日：../irhist_all.json（IR BANK・約10年・1,438銘柄）。15:00 以降の発表は翌営業日を反応の日とする
// スイング：今の決まり（翌日の寄りで買う・終値+2%以内・損切り 2×ATR・目標 3R・40日）。合図の日から反応の日まで何営業日か
// 数字は平均R（前半／後半／直近）と勝ち%
// 結果（12/10・平均R 前半／後半／直近）：全部 +0.055／+0.111／+0.257。反応の日まで 1（買う日）−0.141／−0.020／+0.156、2〜4 +0.031／+0.302／+0.167、
//   5〜10 +0.061／+0.314／+0.349、11〜20 +0.001／+0.264／+0.179、21〜40 −0.042／−0.039／+0.467、40日以内に無し +0.196／+0.089／+0.023。
//   口座全体（study_combined の earnFirst）：今 69.1／89.8／143.0%・約6,684万、5〜10日を先に 69.7／87.9／141.5%、2〜20日を先に 69.2／91.2／152.6%・約6,621万（一番下げ −27.1%）
import { readFileSync } from 'node:fs'
import { loadAll, simulate, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
const BB = '2025-11-14', per = d => (d < SPLIT_DATE ? 0 : d < BB ? 1 : 2)
const ir = JSON.parse(readFileSync(new URL('../irhist_all.json', import.meta.url), 'utf-8'))
const D = loadAll(), { stocks } = D
const react = {}, firstOf = {}
for (const [code, list] of Object.entries(ir)) {
  const st = stocks[code]; if (!st || !Array.isArray(list)) continue
  const set = new Set()
  for (const k of list) { if (!k?.date || !/決算短信/.test(k.title || '')) continue; let i = st.idx.get(k.date); if (i === undefined) continue; if ((k.time || '15:00') >= '15:00') i++; set.add(i) }
  react[code] = set; firstOf[code] = list.filter(k => k?.date && /決算短信/.test(k.title || '')).map(k => k.date).sort()[0] || '9'
}
const G = {}
const add = (g, d, r) => ((G[g] ||= [[], [], []])[per(d)].push(r))
const ORD = ['1（買う日＝今は見送り）', '2〜4', '5〜10', '11〜20', '21〜40', '40日以内に無し']
for (const s of D.swing) {
  const set = react[s.code]; if (!set || s.date < firstOf[s.code]) continue
  const t = simulate(stocks[s.code].bars, s.i, s.stop, { rMult: 3, maxDays: 40, gapMax: 2 }); if (!t) continue
  let lag = 0; for (let k = s.i + 1; k <= s.i + 40; k++) if (set.has(k)) { lag = k - s.i; break }
  const g = !lag ? ORD[5] : lag === 1 ? ORD[0] : lag <= 4 ? ORD[1] : lag <= 10 ? ORD[2] : lag <= 20 ? ORD[3] : ORD[4]
  add(g, s.date, t.r); add('全部', s.date, t.r)
  if (lag >= 2 && lag <= 20) add('2〜20（決算が近い）', s.date, t.r); else if (lag !== 1) add('それ以外（1を除く）', s.date, t.r)
}
for (const g of ['全部', ...ORD, '2〜20（決算が近い）', 'それ以外（1を除く）']) { const a = G[g]; if (!a) continue; console.log(`${g.padEnd(22)} ${a.map(x => `${fmt(mean(x), 3)}R 勝${x.length ? Math.round(x.filter(r => r > 0).length / x.length * 100) : 0}%(${x.length})`).join(' ／ ')}`) }
