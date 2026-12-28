// まだ試していない開示の種類（12/14 本人の希望：いいアイディアを）：①自己株式の消却（自社株買いと同じ日を除く／含む）②資本コストや株価を意識した経営（東証の要請への対応、2023〜）③MBO・TOBの賛同（買われる側。参考）
// 開示：../irhist_all.json（IR BANK・約1,440銘柄の全開示の表題）。15:00 以降は翌営業日に寄りで買う（寄りが前の日の終値×1.04 以下）。その日の引け・5日後の引けで売る。全体（1306）との差%・手数料0.2%込み。前半／後半／最近（2025-11-14〜）
import { readFileSync } from 'node:fs'
import { loadAll, mean, fmt } from './lib_signals.mjs'
const ir = JSON.parse(readFileSync(new URL('../irhist_all.json', import.meta.url), 'utf-8'))
const D = loadAll({ withSwing: false }), { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const per = d => (d < '2021-11-19' ? 0 : d < '2025-11-14' ? 1 : 2)
const G = {}
const add = (g, d, a) => ((G[g] ||= [[], [], []])[per(d)].push(a))
for (const [code, list] of Object.entries(ir)) {
  const st = stocks[code]; if (!st || !Array.isArray(list)) continue
  const byDay = {}; for (const k of list) if (k?.date) (byDay[k.date] ||= []).push(k.title || '')
  for (const k of list) {
    if (!k?.date) continue
    const t = k.title || '', all = byDay[k.date].join(' ')
    let g = null
    if (/消却/.test(t) && !/訂正/.test(t)) g = /自己株式の取得|自己株式取得/.test(all) ? '①消却（自社株買いと同じ日）' : '①消却だけ'
    else if (/資本コスト/.test(t) && /株価/.test(t) && !/訂正/.test(t)) g = /決算短信/.test(all) ? '②資本コスト（決算と同じ日）' : '②資本コストだけ'
    else if (/(公開買付け|ＴＯＢ|TOB)/.test(t) && /賛同/.test(t)) g = '③TOBの賛同（参考）'
    if (!g) continue
    let i = st.idx.get(k.date); if (i === undefined) continue
    const after = (k.time || '15:00') >= '15:00'; const e = after ? i + 1 : i + 1
    if (!after && (k.time || '') >= '09:00') continue // 場中の発表は除く
    const B = st.bars; if (!B[e + 4] || B[e].h === B[e].l) continue
    if (B[e].o > B[e - 1].c * 1.04) { add(g + '・寄り高すぎで買えず', k.date, [0, 0, (B[e].o / B[e - 1].c - 1) * 100]); continue }
    const k0 = bi.get(B[e].date), k4 = bi.get(B[e + 4].date); if (k0 === undefined || k4 === undefined) continue
    const v1 = (B[e].c / B[e].o - 1) * 100 - (bench[k0].c / bench[k0].o - 1) * 100 - 0.2
    const v5 = (B[e + 4].c / B[e].o - 1) * 100 - (bench[k4].c / bench[k0].o - 1) * 100 - 0.2
    add(g, k.date, [v1, v5, (B[e].o / B[e - 1].c - 1) * 100])
  }
}
const f = a => a.length ? `当日 ${fmt(mean(a.map(x => x[0])))} 5日 ${fmt(mean(a.map(x => x[1])))} 窓 ${fmt(mean(a.map(x => x[2])))}(${a.length})` : '-'
for (const [g, x] of Object.entries(G).sort()) console.log(g.padEnd(24), x.map(f).join(' ／ '))
