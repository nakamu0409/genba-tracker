# 12/24：自社株買いの「内容から見た目安」の本番用の式（content_value.py の「中身だけ」を、少ない項目で書けるようにしたもの）と、決まりの株／見送りの株での確認
# 使い方: python3 content_value_buyback.py <content_value_data.mjs の出力>
import sys, numpy as np, pandas as pd
RES = np.array([-3.04,-2.08,-1.52,-1.43,-1.22,-1.17,-1.09,-.84,-.81,-.67,-.61,-.36,-.3,-.14,-.11,0,.24,.27,.31,.5,.6,.66,.83,1.14,1.81,1.83,1.92,1.93,2.47,2.96,3.63,3.67,3.89,4.82,5.45])
d = pd.read_json(sys.argv[1], lines=True); d['date'] = d.date.astype(str).str[:10]
x = d[(d.kind == 'buyback') & (d.kday == 0) & d.pct.notna() & d.lpace.notna() & d.ret.notna()].sort_values('date').reset_index(drop=True)
x['p'] = np.where(x.date < '2021-11-19', 0, np.where(x.date < '2025-11-14', 1, 2))
F = lambda a: np.column_stack([np.ones(len(a)), np.log(a.pct.clip(.3, 12)), np.log(a.pace.clip(.5, 60)), a.score, a.ret, np.minimum(a.lag.fillna(1).clip(0), 60) / 30])
NM = ['土台', '割合ln', '1日の買いln', '良い条件', '還元', '始まるまで30日ごと']
def fit(a, lam=15):
    X, y = F(a), np.clip(a.c.values, -10, 15); mu, sd = X[:, 1:].mean(0), X[:, 1:].std(0) + 1e-9; Z = (X[:, 1:] - mu) / sd; b = np.linalg.solve(Z.T @ Z + lam * np.eye(Z.shape[1]), Z.T @ (y - y.mean())); w = b / sd; return np.r_[y.mean() - w @ mu, w]
val = lambda c, p: ((1 + c / 100) / (1 + p / 100) - 1) * 100 - .2
T = pd.PeriodIndex(x.date, freq='Q'); v = np.full(len(x), np.nan)
for q in sorted(T.unique()):
    if (T < q).sum() >= 100: v[T == q] = F(x[T == q]) @ fit(x[T < q])
x['v'] = v; y = x.dropna(subset=['v']).reset_index(drop=True)
print(len(x), '件。確かめ', len(y), '件（', [int((y.p == q).sum()) for q in range(3)], '）順位の相関', [round(y[y.p == q].v.corr(y[y.p == q].c, method='spearman'), 2) for q in range(3)])
w = fit(x); print('本番の式（全部で作る）', dict(zip(NM, w.round(3)))); print('前半だけの式', dict(zip(NM, fit(x[x.p == 0]).round(3))))
big = (y.pct >= 2) & (y['T'] < 3e8); lim = np.where(big, 8, 4)
def pts(a, cap):
    P = a.g.values[:, None] + RES; B = P <= np.asarray(cap)[:, None]; return B, val(a.c.values[:, None], P)
def line(nm, a, cap):
    B, V = pts(a, cap); L = np.where((a.pct >= 2) & (a['T'] < 3e8), 8, 4); W = np.where((a.rule == 1) & (a.g <= L), val(a.c, a.g), 0)[:, None]
    f = lambda m: (V[m] * B[m]).sum() / max(1, B[m].sum()); g = lambda m: np.where(B[m], V[m], np.broadcast_to(W, V.shape)[m]).mean(); al = np.ones(len(a), bool); ps = [(a.p == q).values for q in range(3)]
    return f'  {nm.ljust(20)} 買えた{B.mean()*100:.0f}% 勝ち{(V[B] > 0).mean()*100:.0f}% 1回{f(al):+.2f}（{"／".join(f"{f(m):+.2f}" for m in ps)}）｜だめなら朝の寄指も入れて1件{g(al):+.2f}（{"／".join(f"{g(m):+.2f}" for m in ps)}）'
for gn, m in [('全部', y.rule >= 0), ('決まりで買う', y.rule == 1), ('見送り', y.rule == 0)]:
    a = y[m].reset_index(drop=True); print(f'\n== {gn} {len(a)}件')
    for q in [0, 1, 2, 3, 4]: print(line(f'一律+{q}%', a, np.full(len(a), q)))
    for k in [0, .5, .8, 1, 1.5]: print(line(f'目安−{k}（0〜+4%）', a, np.clip(a.v - k, 0, 4))); 
    print(line('目安−0.8（上は+6%）', a, np.clip(a.v - .8, 0, 6))); print(line('目安−0.8（下も無し）', a, a.v - .8))
print('\n== 目安ごとの本当の値（予測 → 寄り・引け）')
for lo, hi in [(-9, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 7), (7, 20)]:
    a = y[(y.v >= lo) & (y.v < hi)]; print(f'  {lo}〜{hi}% {len(a)}件', '' if len(a) < 10 else f'寄り{a.g.mean():+.2f} 引け{a.c.mean():+.2f} 真ん中{a.c.median():+.2f}（{"／".join(f"{a[a.p==q].c.mean():+.2f}" for q in range(3))}）')
z = pd.DataFrame([dict(pct=3.12, pace=11.8, score=0, ret=0, lag=1), dict(pct=3.12, pace=11.8, score=0, ret=1, lag=1)]); print('藤倉コンポ 目安', F(z) @ w)
# 決まりで買うもの：今（PTS も寄指と同じ +4%・小さめの会社の大きいもの +8%）との差。ずれの平均を0にした場合も
a = y[y.rule == 1].reset_index(drop=True); L = np.where((a.pct >= 2) & (a['T'] < 3e8), 8, 4); print('\n== 決まりで買うもの：PTS＋だめなら朝の寄指、今との差（1件あたり%）')
for nm, Z in [('ずれは本物のまま', RES), ('ずれの平均を0に', RES - RES.mean())]:
    P = a.g.values[:, None] + Z; V = val(a.c.values[:, None], P); W = np.broadcast_to(np.where(a.g <= L, val(a.c, a.g), 0)[:, None], P.shape); f = lambda cap: np.where(P <= np.asarray(cap)[:, None], V, W).mean(1); now = f(L)
    for n2, cap in [('一律+2%', np.full(len(a), 2)), ('一律+3%', np.full(len(a), 3)), ('目安−0.8（0〜+4%）', np.clip(a.v - .8, 0, 4)), ('目安−0.5（0〜+4%）', np.clip(a.v - .5, 0, 4))]:
        D = f(cap) - now; g = pd.Series(D).groupby(a.date).sum(); print(f'  {nm} {n2} 今{now.mean():+.2f} → {f(cap).mean():+.2f} 差のt {g.sum()/np.sqrt((g**2).sum()):+.1f}（{"／".join(f"{D[(a.p==q).values].mean():+.2f}" for q in range(3))}）')
