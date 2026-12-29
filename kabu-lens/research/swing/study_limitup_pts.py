# ストップ高で終わった株は、夜の PTS と翌朝の寄り、どちらで売るのが得か（12/30 本人の問い。きっかけは夜の PTS +11% で売れた回）
# 夜の値段＝株探の 17:30 時点の値上がり・値下がり上位10（pts_rank.json。fetch_pts_rank.py）。日足は wide.json・wide_small.json。費用は引いていない
# 使い方: python3 swing/study_limitup_pts.py
import json, os
from statistics import mean, median, pstdev
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W = json.load(open(R + '/wide.json'))
if os.path.exists(R + '/wide_small.json'):
    for c, w in json.load(open(R + '/wide_small.json')).items(): W.setdefault(c, w)
P = json.load(open(R + '/pts_rank.json'))
T = [(100, 30), (200, 50), (500, 80), (700, 100), (1000, 150), (1500, 300), (2000, 400), (3000, 500), (5000, 700), (7000, 1000), (10000, 1500), (15000, 3000), (20000, 4000), (30000, 5000)]
lim = lambda p: next((p + w for m, w in T if p < m), 1e9)
X = {}; miss = 0; A = []; LU = []
for c, w in W.items():
    b = [x for x in (w or {}).get('d') or [] if None not in x[1:5]]
    X[c] = (b, {x[0]: i for i, x in enumerate(b)})
def row(c, d):
    if c not in X or d not in X[c][1]: return None
    b, ix = X[c]; i = ix[d]
    if i < 21 or i + 1 >= len(b): return None
    p, x, n = b[i - 1][4], b[i], b[i + 1]; L = lim(p)
    return dict(c=c, d=d, close=x[4], lu=x[4] >= L - max(1.01, L * .002), stuck=x[2] == x[3], up=p / min(y[4] for y in b[i - 20:i]) - 1, o=n[1], h=n[2], l=n[3], cl=n[4])
for d, r in sorted(P.items()):
    for k in ('up', 'dn'):
        for c, n, v, x in r[k]:
            q = row(c, d)
            if not q: miss += 1; continue
            if abs(v / q['close'] - 1 - x / 100) > .012: miss += 1; continue  # 分割などで値段が合わない回は使わない
            q.update(n=n, pts=v, g=(v / q['close'] - 1) * 100, op=(q['o'] / v - 1) * 100, cp=(q['cl'] / v - 1) * 100, og=(q['o'] / q['close'] - 1) * 100); A.append(q)
def t(z):  # 同じ日をまとめた t
    g = {}
    for d, v in z: g.setdefault(d, []).append(v)
    m = [mean(v) for v in g.values()]; return mean(m) / (pstdev(m) / len(m) ** .5) if len(m) > 4 and pstdev(m) else float('nan')
def show(n, a):
    if len(a) < 5: print(f'{n} {len(a)}回（少ない）'); return
    z = [x['op'] for x in a]
    print(f"{n} {len(a)}回 夜は終値から{mean(x['g'] for x in a):+.1f}% | 夜→翌寄り 平均{mean(z):+.2f} 真ん中{median(z):+.2f} 寄りのほうが高い{100 * mean(v > 0 for v in z):.0f}% t{t([(x['d'], x['op']) for x in a]):.1f} | 夜→翌引け {mean(x['cp'] for x in a):+.2f} | 悪い1割{sorted(z)[len(z) // 10]:+.1f} 良い1割{sorted(z)[-len(z) // 10]:+.1f}")
if __name__ == '__main__':
    ds = sorted(P); print('日', len(ds), ds[0], ds[-1], '使えた', len(A), '日足が無い・合わない', miss)
    S = [x for x in A if x['lu']]; mid = ds[len(ds) // 2]
    for n, F in (('ストップ高で終わった株', S), ('それ以外の株', [x for x in A if not x['lu']])):
        print('■', n)
        show('全部', F)
        for a, z in ((-99, 0), (0, 5), (5, 10), (10, 15), (15, 99)): show(f' 夜が {a}〜{z}%', [x for x in F if a <= x['g'] < z])
        up = [x for x in F if x['g'] >= 5]
        show(' 夜+5%以上・前半', [x for x in up if x['d'] < mid]); show(' 夜+5%以上・後半', [x for x in up if x['d'] >= mid]); show(' 夜+5%以上・2026-10〜', [x for x in up if x['d'] >= '2026-10'])
    up = [x for x in S if x['g'] >= 5]
    show('夜+5%以上・1日中張り付き', [x for x in up if x['stuck']]); show('夜+5%以上・日中に動いた', [x for x in up if not x['stuck']]); show('夜+5%以上・20日で+50%以上', [x for x in up if x['up'] >= .5])
    for x in S[-14:]: print(x['d'], x['c'], x['n'], f"夜{x['g']:+.1f} 寄{x['og']:+.1f} 差{x['op']:+.1f}")
