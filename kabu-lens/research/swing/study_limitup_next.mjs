// 12/25：ストップ高で引けた株を持っているとき、翌日いつ売るのがよいか（日足。値は前の日の終値から%）
import { loadAll, mean, fmt, SPLIT_DATE } from './lib_signals.mjs'
const { stocks } = loadAll({ withSwing: false, withSmall: true, evMinTurn: 5e7, withOrders: false }), R = []
const W = [[100,30],[200,50],[500,80],[700,100],[1000,150],[1500,300],[2000,400],[3000,500],[5000,700],[7000,1000],[10000,1500],[15000,3000],[20000,4000],[30000,5000],[50000,7000]]
for (const [code, s] of Object.entries(stocks)) for (let i = 1; i < s.bars.length - 1; i++) { const p = s.bars[i - 1], a = s.bars[i], b = s.bars[i + 1]; if (p.c < 80) continue
  const w = W.find(x => p.c < x[0])?.[1]; if (!w || Math.abs(a.c - (p.c + w)) > 0.01 || a.c !== a.h) continue
  const q = x => (x / a.c - 1) * 100, st = (d) => { const L = a.c * (1 - d / 100); return b.o <= L ? q(b.o) : b.l <= L ? -d : q(b.c) }
  const so = (d) => { const L = b.o * (1 - d / 100); return b.l <= L ? q(L) : q(b.c) }
  R.push({ p: a.d ?? a.date, price: a.c, stuck: a.l === a.h, o: q(b.o), h: q(b.h), c: q(b.c), s3: so(3), s5: so(5) }) }
const show = (n, r) => { if (!r.length) return; console.log('\n' + n, r.length + '回'); for (const [k, l] of [['o','寄りで売る'],['c','大引けで売る'],['s3','寄りから−3%の逆指値、なければ引け'],['s5','寄りから−5%の逆指値、なければ引け']]) { const v = r.map(x => x[k]), t = [...v].sort((a, b) => a - b); console.log(' ', l, '平均', fmt(mean(v)), '真ん中', fmt(t[t.length >> 1]), '勝ち', Math.round(v.filter(x => x > 0).length / v.length * 100) + '%', '悪い1割', fmt(t[Math.floor(t.length * .1)]), '良い1割', fmt(t[Math.floor(t.length * .9)])) } }
show('全部', R); show('300〜3,000円・日中に動いてから張り付き', R.filter(r => r.price >= 300 && r.price < 3000 && !r.stuck))
const ds = R.map(r => String(r.p)).sort(), m = ds[ds.length >> 1]; console.log('期間', ds[0], ds.at(-1)); show('前半', R.filter(r => String(r.p) < m)); show('後半', R.filter(r => String(r.p) >= m))
