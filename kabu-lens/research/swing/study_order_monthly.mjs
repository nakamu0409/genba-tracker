// 月次の受注速報（毎月の定例の報告）は買う価値があるか（12/10 本人の問い：毎月決まって出す会社の月次の受注を含めているせいで成績が悪いのでは）
// 受注の開示（irevents_more.json）の 15:00 以降・売買代金1億円以上・決算と別の日。翌朝の寄指（終値×1.02）で買えた回の寄り→引け（1306 との差%）
// 結果（12/10）：毎月決まって出す会社の月次 −0.19／−0.09／−1.42%、タマホーム 44回 −0.25%。口座全体（study_combined の orderNoRegular）は 63.8／89.0／154.8%（今 69.1／89.8／143.0%）で前半・後半が悪く、入れない
// 月次（題名に 月次・月度・受注実績・受注高・受注状況・受注残）と、それ以外（単発の受注）を比べる。会社ごとの回数と、タマホームだけも出す
import { readFileSync } from 'node:fs'
import { loadAll, mean, SPLIT_DATE } from './lib_signals.mjs'
const BB = '2025-11-14'
const D = loadAll({ withSwing: false, withSmall: true })
const { stocks, bench } = D
const bi = new Map(bench.map((b, i) => [b.date, i]))
const rd = f => JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf-8'))
const ir3 = rd('irevents_more.json'), irh = rd('irhist.json')
const isOrder = t => /受注/.test(t) && !/(訂正|損失|取消)/.test(t)
const isMonthly = t => /(月次|月度|受注実績|受注高|受注状況|受注残)/.test(t)
const per = d => d < SPLIT_DATE ? '前半' : d < BB ? '後半' : '直近'
const R = {}, byCo = {}
const push = (k, v) => (R[k] ||= []).push(v)
for (const [code, list] of Object.entries(ir3)) {
  const st = stocks[code]; if (!st || !Array.isArray(list)) continue
  const kd = new Set((irh[code] || []).map(r => r.date)), seen = new Set()
  for (const r of list) {
    if (r.time < '15:00' || !isOrder(r.title) || kd.has(r.date)) continue
    const i = st.idx.get(r.date); if (i === undefined || i < 60 || st.turn[i] < 1e8 || !st.bars[i + 1] || seen.has(i)) continue
    seen.add(i)
    const p = st.bars[i], n = st.bars[i + 1]; if (n.h === n.l) continue
    const k = bi.get(n.date); if (k === undefined) continue
    const m = isMonthly(r.title) ? '月次' : '単発'
    if (m === '月次') byCo[code] = (byCo[code] || 0) + 1
    if (n.o > p.c * 1.02) continue
    const oc = (n.c / n.o - 1) * 100 - (bench[k].c / bench[k].o - 1) * 100
    const raw = (n.c / n.o - 1) * 100
    const rec = { oc, raw, code }
    push(`${m}|${per(n.date)}`, rec); push(`${m}|全部`, rec)
    if (code === '1419') push('タマホーム', rec)
  }
}
const f = a => a?.length ? `${a.length}回 ${mean(a.map(x => x.oc)) >= 0 ? '+' : ''}${mean(a.map(x => x.oc)).toFixed(2)}%（勝ち${Math.round(a.filter(x => x.raw > 0).length / a.length * 100)}%）` : '—'
for (const m of ['月次', '単発']) console.log(`${m}：全部 ${f(R[`${m}|全部`])}｜` + ['前半', '後半', '直近'].map(p => `${p} ${f(R[`${m}|${p}`])}`).join(' ／ '))
// 毎月出す会社（10年で月次が30回以上）と、たまに出す会社
const reg = new Set(Object.entries(byCo).filter(([, n]) => n >= 30).map(([c]) => c))
for (const [g, test] of [['毎月出す会社（30回以上）', x => reg.has(x.code)], ['ほかの会社の月次', x => !reg.has(x.code)]]) console.log(`${g}：` + ['前半', '後半', '直近'].map(p => `${p} ${f((R[`月次|${p}`] || []).filter(test))}`).join(' ／ '))
console.log(`タマホーム：${f(R['タマホーム'])}`)
console.log(`毎月出す会社の数：${reg.size}`)
