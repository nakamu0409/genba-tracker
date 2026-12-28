// 月次の売上（前年比）が急に強くなった・弱くなった月のその後（12/22 本人「月次の売上やってみて」。note の記事の「月次の変化を拾う」から）
// 使い方: node --max-old-space-size=7000 kabu-lens/research/swing/study_monthly_sales.mjs   （先に fetch_monthly_titles.mjs・fetch_monthly_pdfs.mjs）
// 前年比は、年度の最後の月の PDF の表から読む（既存店の売上を優先、無ければ全店・全社）。あとで直された数字のことがある（少しだけ未来を見ている）
// 分け方は結果を見る前に決めた：伸びの高さ（+10%以上／0〜10%／マイナス）と、変化＝その月 − 前の3か月の平均（±5pt・±10pt）
// 買い方：発表の次の営業日の寄り → その日・5日目・20日目の引け。1306 との差、手数料なし。売買代金1億円以上。決算と同じ日は除く
import { readFileSync, writeFileSync } from 'node:fs'
import { loadAll, mean, median, SPLIT_DATE } from './lib_signals.mjs'
const rd = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf-8'))
const P = rd('../monthly_pdfs.json'), T = rd('../monthly_titles.json'), H = rd('../irhist_all.json')
const add = (ym, k) => { let [y, m] = ym.split('-').map(Number); m += k; while (m < 1) { m += 12; y-- } while (m > 12) { m -= 12; y++ } return `${y}-${String(m).padStart(2, '0')}` }
/** 文字の表 → { "YYYY-MM": 前年比% }。end＝表の最後の月 */
export function parseTable(text, end, title = '') {
  const L = text.replace(/[０-９．％＋－（）]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/[−‐―]/g, '-').replace(/[Ｑ]/g, 'Q').replace(/(\d) (?=月)/g, ' $1').split('\n')
  const rows = []; let head = null, headAt = -99, ctx = ''
  L.forEach((l, i) => {
    const hs = [...l.replace(/(\d{1,2}月)まで/g, '累計　').matchAll(/(?<![\d,.])(?:\d{2,4}年)?(\d{1,2})月(?:度|分)?|[1-4]Q累計|[1-4]Q|第?\s?[1-4１-４]\s?Q|第[一二三四1-4]四?半?期?|上期|下期|上半期|下半期|通期|累計|年間|合計|年計|年度計|小計|Total/g)]
    const ms = hs.filter(m => m[1] && +m[1] >= 1 && +m[1] <= 12)
    if (ms.length >= 5 && !/[。、]/.test(l)) { head = hs.map(m => ({ x: m.index + m[0].length / 2, m: m[1] ? +m[1] : null })); headAt = i; return }
    const lz = l.replace(/[\s\u3000]/g, '')
    if (/売上|営業収益|販売高|客数|客単価|店舗数|稼働|会員|仕入/.test(lz) && !/既存店?売上|全店売上/.test(lz)) ctx = lz.slice(0, 40)
    if (!head || i - headAt > 45) return
    const lab = l.match(/^[^\d△▲+\-]*(?:※?\d\s)?/)[0]
    const ns = [...l.matchAll(/([△▲+\-]?)\s?(\d{1,3}(?:\.\d{1,2})?)\s?(%?)(?![\d,月年日])/g)].filter(m => m.index >= Math.min(lab.length, head[0].x - 12) && !/[\d,.]/.test(l[m.index - 1] || ''))
    if (ns.length < 5) return
    const v = ns.map(m => ({ x: m.index + m[0].length / 2, v: (/[△▲-]/.test(m[1]) ? -1 : 1) * +m[2], s: !!m[1], dot: /\./.test(m[2]) || m[3] }))
    if (v.filter(q => q.dot).length < v.length * .7) return
    const got = {}; const mon = head.filter(q => q.m)
    if (v.length === head.length) v.forEach((q, j) => { if (head[j].m) got[head[j].m] = q.v })
    else if (v.length === mon.length) v.forEach((q, j) => { got[mon[j].m] = q.v })
    else for (const q of v) { const b = head.reduce((a, z) => (Math.abs(z.x - q.x) < Math.abs(a.x - q.x) ? z : a)); if (b.m && Math.abs(b.x - q.x) < 6 && !(b.m in got)) got[b.m] = q.v }
    if (Object.keys(got).length < 5) return
    const lb = lab.replace(/[\s\u3000]/g, ''), bare = /^[(（]?(全店|既存店?|全社|合計|全店合計|既存店合計)/.test(lb) && (/売上|営業収益/.test(ctx) || (!/客|店舗数|稼働|会員|仕入/.test(ctx) && /売上/.test(title)))
    const isSales = bare || /売上|営業収益|Sales|Revenue/.test(lb) || (/前年|昨対|対前|前期比|増減率|^[%(（]*$/.test(lb) && /売上|営業収益/.test(ctx)), same = /既存/.test(lb) || (/既存/.test(ctx) && /前年|昨対|前期比/.test(lb))
    if (!isSales || /客単価|客数|店舗数|構成|単価|件数|原価/.test(lb)) return
    const vs = Object.values(got), idx = median(vs.map(Math.abs)) > 60 && !v.some(q => q.s)
    const out = {}; for (const [m, x] of Object.entries(got)) out[m] = idx ? x - 100 : x
    if (Object.values(out).some(x => Math.abs(x) > 300)) return
    rows.push({ score: (same ? 2 : 0) + (/全店|全社|合計|計/.test(lab) ? 1 : 0), i, out, head: headAt, lab: lab.trim().slice(0, 24) })
  })
  if (!rows.length) return null
  const best = Math.max(...rows.map(r => r.score)), pick = {}, used = new Set(), lab = rows.find(r => r.score === best).lab
  for (const r of rows) if (r.score === best && !used.has(r.head) && r.lab === lab) { used.add(r.head); for (const [m, x] of Object.entries(r.out)) if (!(m in pick)) pick[m] = x }
  const e = +end.slice(5), res = {}; for (const [m, x] of Object.entries(pick)) res[add(end, -((e - m + 12) % 12))] = x
  return { res, lab }
}
const Y = {}; let ok = 0, tot = 0; const samples = []
for (const [key, x] of Object.entries(P)) {
  if (!x.text || x.text.length < 300) continue; tot++
  const [c, d] = key.split('|'); let end = x.fy
  if (end === 'now') { const m = Object.values(P).length && Object.entries(P).find(([k, q]) => k.startsWith(c + '|') && q.fy !== 'now'); if (!m) continue; const fm = +m[1].fy.slice(5); let e = add(d.slice(0, 7), -1); while (+e.slice(5) !== fm) e = add(e, 1); end = e }
  const r = parseTable(x.text, end, x.title.normalize('NFKC')); if (!r) continue; ok++
  for (const [m, v] of Object.entries(r.res)) if (m < d.slice(0, 7)) (Y[c] ||= {})[m] ??= v
  if (samples.length < 6 && ok % 60 === 7) samples.push([key, x.title.slice(0, 30), r.lab, JSON.stringify(r.res)])
}
console.log('PDF', tot, '読めた', ok, '会社', Object.keys(Y).length); if (process.env.SHOW) samples.forEach(s => console.log(...s))
const { stocks, bench } = loadAll({ withSwing: false, withSmall: true }), bi = new Map(bench.map((b, i) => [b.date, i])), R = []
for (const [c, ys] of Object.entries(Y)) {
  const B = stocks[c]?.bars, tu = stocks[c]?.turn; if (!B) continue
  const kes = new Set((H[c] || []).map(r => r.date)), seen = new Set()
  for (const t of [...T[c]].sort((a, b) => a.date.localeCompare(b.date))) {
    const cand = add(t.date.slice(0, 7), +t.date.slice(8) >= 25 && new RegExp(`(^|\\D)${+t.date.slice(5, 7)}月(度|分|の)?`).test(t.title.normalize('NFKC')) ? 0 : -1)
    if (seen.has(cand) || !(cand in ys) || kes.has(t.date)) continue; seen.add(cand)
    const pv = [1, 2, 3].map(k => ys[add(cand, -k)]); if (pv.some(v => v === undefined)) continue
    const k = B.findIndex(b => b.date > t.date); if (k < 21 || !B[k + 19] || !(tu[k - 1] >= 1e8)) continue
    const j = bi.get(B[k].date); if (j === undefined || !bench[j + 19]) continue
    const r = { c, m: cand, p: B[k].date < SPLIT_DATE ? 0 : B[k].date < '2025-11-14' ? 1 : 2, y: ys[cand], ch: ys[cand] - mean(pv), ch2: pv[0] - mean([ys[add(cand, -2)], ys[add(cand, -3)]]), cov: cand >= '2020-03' && cand <= '2021-12', late: (t.time || '15:00') >= '15:00', gap: (B[k].o / B[k - 1].c - 1) * 100, pre: (B[k - 1].c / B[k - 21].c - 1) * 100 }
    r.d = B[k].date; r.sig = B[k - 1].date; r.fill = B[k].o <= B[k - 1].c * 1.02; r.lim = r.fill ? (B[k].c / B[k].o - bench[j].c / bench[j].o) * 100 : 0; r.raw = r.fill ? (B[k].c / B[k].o - 1) * 100 : 0; r.lim4 = B[k].o <= B[k - 1].c * 1.04 ? (B[k].c / B[k].o - bench[j].c / bench[j].o) * 100 : 0
    for (const q of [-6, -2, 6, 11]) r['f' + q] = B[k + q] && bench[j + q] ? (B[k + q].c / B[k + q].o - bench[j + q].c / bench[j + q].o) * 100 : 0
    let bad = false; for (const h of [1, 5, 20]) { r['d' + h] = (B[k + h - 1].c / B[k].o - bench[j + h - 1].c / bench[j].o) * 100; if (!(Math.abs(r['d' + h]) < 60)) bad = true } if (!bad) R.push(r)
  }
}
console.log('使える回', R.length, '会社', new Set(R.map(r => r.c)).size)
const s = v => (v >= 0 ? '+' : '') + v.toFixed(2), f = (a, h) => [0, 1, 2].map(p => { const b = a.filter(r => r.p === p).map(r => r[h]); return b.length > 14 ? `${s(mean(b))}(${s(median(b))}・${b.length})` : `-(${b.length})` }).join('／')
const show = (l, g, S = R) => { const a = S.filter(g); console.log(l.padEnd(18, '　'), '窓', f(a, 'gap'), '| 1日', f(a, 'd1'), '| 5日', f(a, 'd5'), '| 20日', f(a, 'd20')) }
for (const [n, S] of [['全期間', R], ['コロナの2020/3〜2021/12を除く', R.filter(r => !r.cov)]]) {
  console.log('\n' + n + '：平均(真ん中・回数) 前半／後半／直近'); show('全部', () => true, S)
  show('+10%以上', r => r.y >= 10, S); show('0〜+10%', r => r.y >= 0 && r.y < 10, S); show('マイナス', r => r.y < 0, S)
  show('急に強く +10pt以上', r => r.ch >= 10, S); show('急に強く +5〜10pt', r => r.ch >= 5 && r.ch < 10, S); show('急に弱く −5〜−10pt', r => r.ch <= -5 && r.ch > -10, S); show('急に弱く −10pt以下', r => r.ch <= -10, S)
  show('強く+5pt・水準+10%', r => r.ch >= 5 && r.y >= 10, S); show('2か月続けて強く', r => r.ch >= 5 && r.ch2 >= 5, S); show('強く+5pt・株は上げていない', r => r.ch >= 5 && r.pre < 0, S)
}

// 1社に片寄っていないか：急に強く +5pt以上の回を、会社ごとの平均にしてから平均する／勝ち率／上位2社を抜く
const Q = R.filter(r => r.ch >= 5), by = {}; for (const r of Q) (by[r.c] ||= []).push(r)
for (const h of ['d1', 'd5', 'd20']) { const m = Object.values(by).filter(a => a.length > 2).map(a => mean(a.map(r => r[h]))), v = Q.map(r => r[h]), sd = Math.sqrt(mean(v.map(x => (x - mean(v)) ** 2)))
  const top = Object.entries(by).sort((a, b) => b[1].reduce((q, r) => q + r[h], 0) - a[1].reduce((q, r) => q + r[h], 0)).slice(0, 2).map(x => x[0])
  console.log(h, '+5pt以上', v.length + '回', s(mean(v)), 't=' + (mean(v) / sd * Math.sqrt(v.length)).toFixed(1), '勝ち' + (v.filter(x => x > 0).length / v.length * 100).toFixed(0) + '%', '会社平均の平均', s(mean(m)), 'プラスの会社', m.filter(x => x > 0).length + '/' + m.length, '上位2社を抜く', s(mean(Q.filter(r => !top.includes(r.c)).map(r => r[h])))) }

console.log('\n注文の形（急に強く +5pt以上）。前半／後半／直近')
const g3 = (l, a, h) => console.log(l.padEnd(22, '　'), f(a, h))
g3('寄指×1.02 1回あたり', Q, 'lim'); g3('寄指×1.04 1回あたり', Q, 'lim4'); g3('寄指×1.02 全体を引かない', Q, 'raw'); console.log('買えた ×1.02', (Q.filter(r => r.fill).length / Q.length * 100).toFixed(0) + '%')
g3('15時以降の発表だけ ×1.02', Q.filter(r => r.late), 'lim'); g3('15時より前の発表 ×1.02', Q.filter(r => !r.late), 'lim')
g3('窓+2%以下', Q.filter(r => r.gap <= 2), 'd1'); g3('窓+2%より上', Q.filter(r => r.gap > 2), 'd1')
console.log('偽の日付（発表と関係ない日の寄り→引け）'); for (const q of [-6, -2, 6, 11]) g3(`${q > 0 ? '+' : ''}${q}営業日`, Q, 'f' + q)
const yr = {}; for (const r of Q) (yr[r.d.slice(0, 4)] ||= []).push(r.lim); console.log('年ごと ×1.02', Object.entries(yr).map(([y, a]) => `${y} ${s(mean(a))}(${a.length})`).join(' '))
console.log('しきい値', [3, 5, 7, 10].map(t => { const a = R.filter(r => r.ch >= t); return `+${t}pt ${f(a, 'lim')}` }).join(' | '))
if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(Q.map(r => ({ code: r.c, date: r.sig })))) // study_combined の MSALES に渡す
