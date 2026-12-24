# 12/24 本人の希望：いろいろな観点を組み合わせて「内容から見た翌日の引け」を予測し、PTS・朝の寄指の上限を内容で変えると良くなるか
# 使い方: python3 content_value.py <content_value_data.mjs の出力>。形・余裕は前半で決め、後半と直近で確かめる（上方修正は2年分だけなので、最初の1年で学び残りで見る）
import sys, warnings, numpy as np, pandas as pd
from sklearn.linear_model import RidgeCV
from sklearn.pipeline import make_pipeline
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler
from lightgbm import LGBMRegressor
warnings.filterwarnings('ignore'); np.random.seed(1)
RES = np.array([-3.04,-2.08,-1.52,-1.43,-1.22,-1.17,-1.09,-.84,-.81,-.67,-.61,-.36,-.3,-.14,-.11,0,.24,.27,.31,.5,.6,.66,.83,1.14,1.81,1.83,1.92,1.93,2.47,2.96,3.63,3.67,3.89,4.82,5.45])
d = pd.read_json(sys.argv[1], lines=True); d['date'] = d.date.astype(str).str[:10]
d['p'] = np.where(d.date < '2021-11-19', 0, np.where(d.date < '2025-11-14', 1, 2)); d['k'] = d.kind + np.where(d.kday == 1, '_k', '')
MK = ['lturn','r1','r5','r20','r60','dev25','atrp','volr','dhi','early','tpx1','tpx5','tpx20','multi','pastn','pastc']
CT = {'buyback':['lpct','ltot','ldays','lpace','ret','score','lag'],'divup':['lup','yinc','yld'],'split':['lratio','yutai','sdiv'],'order':['loamt'],'revup':['lrev','best','revdiv']}
JP = {'buyback':'自社株買い','buyback_k':'決算と同じ日の自社株買い','divup':'増配','divup_k':'決算と同じ日の増配','split':'株式分割','split_k':'決算と同じ日の分割','order':'受注','order_k':'決算と同じ日の受注','revup':'上方修正'}
wins = lambda y: np.clip(y, -10, 15)
ridge = lambda: make_pipeline(SimpleImputer(strategy='median', add_indicator=True), StandardScaler(), RidgeCV(np.logspace(1, 4, 13)))
gbm = lambda: LGBMRegressor(n_estimators=150, learning_rate=.03, num_leaves=7, min_child_samples=40, subsample=.7, subsample_freq=1, colsample_bytree=.6, reg_lambda=20, verbose=-1, n_jobs=3, random_state=1)
def bands(x, tr, te, F, m):
    G = [f for f in F if tr[f].notna().sum() >= 30]; M = m().fit(tr[G], wins(tr.c)); return M.predict(te[G]), M, G
val = lambda c, p: ((1 + c / 100) / (1 + p / 100) - 1) * 100 - .2
def tbl(x, cap):  # PTS だけ：1件ごとの（買えた割合, 損益の和）
    P = x.g.values[:, None] + RES; B = P <= np.asarray(cap)[:, None]; V = val(x.c.values[:, None], P) * B; return B.mean(1), V.mean(1)
def show(nm, x, cap):
    f, v = tbl(x, cap); s = [f'{v[(x.p == q).values].sum() / max(1e-9, f[(x.p == q).values].sum()):+.2f}' for q in sorted(x.p.unique())]; return f'{nm} 買えた{f.mean()*100:.0f}% 1回{v.sum()/f.sum():+.2f}（{"／".join(s)}）1件{v.mean():+.2f}'
out = []
for k, x in d.groupby('k'):
    x = x.sort_values('date').reset_index(drop=True); base = k.replace('_k', '')
    if len(x) < 200: print(f'\n==== {JP[k]} {len(x)}件：少ない'); continue
    if k == 'revup': x['p'] = (x.date >= x.date.iloc[len(x) // 2]).astype(int)
    tr = x[x.p == 0]; print(f'\n==== {JP[k]} {len(x)}件（{"／".join(str((x.p==q).sum()) for q in sorted(x.p.unique()))}）平均 寄り{x.g.mean():+.2f} 引け{x.c.mean():+.2f}')
    pr = {}
    for nm, F, m in [('中身だけ', CT[base], ridge), ('相場・株だけ', MK, ridge), ('全部', CT[base] + MK, ridge), ('全部・木', CT[base] + MK, gbm)]:
        v = np.full(len(x), np.nan); T = pd.PeriodIndex(x.date, freq='Q'); ok = True
        for q in sorted(T.unique()):  # 四半期ごとに、それより前だけで学び直す（未来を見ない）
            te = (T == q); a = x[(T < q)]
            if len(a) < 100: continue
            G = [f for f in F if a[f].notna().sum() >= 30 and a[f].nunique() > 1]
            if not G: continue
            v[te] = m().fit(a[G], wins(a.c)).predict(x.loc[te, G])
        pr[nm] = v
        cs = []
        for q in sorted(x.p.unique()):
            z = (x.p == q).values & ~np.isnan(v); cs.append('—' if z.sum() < 25 or np.std(v[z]) < 1e-9 else f'{pd.Series(v[z]).corr(x.c[z].reset_index(drop=True), method="spearman"):+.2f}')
        if (~np.isnan(v)).sum() < 60: print(f'  {nm} 少ない'); continue
        z = ~np.isnan(v); Q = pd.qcut(pd.Series(v[z]).rank(method='first'), 5, labels=False).values; c = x.c.values[z]
        print(f'  {nm.ljust(6)} 順位の相関 {"／".join(cs)}  予測の5等分の引け', ' '.join(f'{c[Q==i].mean():+.2f}' for i in range(5)))
    ok = ~np.isnan(pr['全部'])
    if ok.sum() < 100: print('  確かめられる件数が少ない'); continue
    y = x[ok].reset_index(drop=True)
    for q in [0, 1, 2, 3, 4]: print('   ', show(f'一律+{q}%', y, np.full(len(y), q)))
    for nm in ['中身だけ', '全部', '全部・木']:
        v = pr[nm][ok]
        if np.isnan(v).any(): continue
        for t in [.2, .35, .5]:  # 一律と同じ買える割合にそろえて比べる
            lo, hi = -15, 15
            for _ in range(30):
                mid = (lo + hi) / 2; lo, hi = (mid, hi) if tbl(y, v - mid)[0].mean() > t else (lo, mid)
            l2, h2 = -15, 15
            for _ in range(30):
                mid = (l2 + h2) / 2; l2, h2 = (l2, mid) if tbl(y, np.full(len(y), mid))[0].mean() > t else (mid, h2)
            D = tbl(y, v - lo)[1] - tbl(y, np.full(len(y), l2))[1]; g = pd.Series(D).groupby(y.date).sum(); tt = g.sum() / np.sqrt((g ** 2).sum())
            print('   ', f'差のt {tt:+.1f}', f'{int(t*100)}%買う形', show(nm + f'（予測−{lo:.1f}）', y, v - lo), '｜', show(f'一律{l2:+.1f}%', y, np.full(len(y), l2)))
    # 朝の寄指：上限を予測で変える（寄りの値段は本物）
    for nm in ['全部', '全部・木']:
        v = pr[nm][ok]; r = []
        for m in [0, 1, 2]:
            f = (y.g <= v - m).values; r.append(f'予測−{m}：{f.mean()*100:.0f}% {val(y.c, y.g)[f].mean():+.2f}（{"／".join(f"{val(y.c, y.g)[f & (y.p == q).values].mean():+.2f}" for q in sorted(y.p.unique()))}）')
        print('    朝の寄指', nm, ' '.join(r))
    r = []
    for m in [1, 2, 4, 6]:
        f = (y.g <= m).values; r.append(f'+{m}%：{f.mean()*100:.0f}% {val(y.c, y.g)[f].mean():+.2f}（{"／".join(f"{val(y.c, y.g)[f & (y.p == q).values].mean():+.2f}" for q in sorted(y.p.unique()))}）')
    print('    朝の寄指 一律', ' '.join(r))
    x['v_all'] = pr['全部']; x['v_gbm'] = pr['全部・木']; x['v_ct'] = pr['中身だけ']; out.append(x)
    M = ridge(); G = [f for f in CT[base] + MK if x[f].notna().sum() >= 30 and x[f].nunique() > 1]; M.fit(x[G], wins(x.c)); co = pd.Series(M[-1].coef_[:len(G)], G); print('    効いている順', ' '.join(f'{i}{co[i]:+.2f}' for i in co.abs().sort_values(ascending=False).index[:8]))
pd.concat(out).to_json(sys.argv[1].replace('.jsonl', '_pred.jsonl'), orient='records', lines=True)
