# 年明け初日（大発会）に強い株・弱い株、年の最後の日に買って持ち越す形、急騰した株の持ち越し（12/31）
# 使い方: python3 study_newyear_np.py <bars.npz>（study_theme_np.py の MAKE=1 で作る）
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from study_theme_np import *
Y0 = [t for t in range(1, T) if D[t][:4] != D[t - 1][:4] and D[t][5:] >= '01-02']  # 年明けの初日
print('初日', [D[t] for t in Y0])
low = Cl / hi - 1; idx = lambda t: (bo[t] / bc[t - 1] - 1, bc[t] / bo[t] - 1)
G = {'全部(1億円以上)': lambda t: tv20[t - 1] >= 1e8, '10億円以上': lambda t: tv20[t - 1] >= 1e9, '1億円未満(3千万以上)': lambda t: (tv20[t - 1] < 1e8) & (tv20[t - 1] >= 3e7),
     '1年の高値から−30%以下': lambda t: (tv20[t - 1] >= 1e8) & (low[t - 1] < -.3), '高値から−5%以内': lambda t: (tv20[t - 1] >= 1e8) & (low[t - 1] > -.05),
     '20日で+20%以上': lambda t: (tv20[t - 1] >= 1e8) & (mom[t - 1] > .2), '20日で+50%以上': lambda t: (tv20[t - 1] >= 1e8) & (mom[t - 1] > .5),
     '最終日に+8%以上': lambda t: (tv20[t - 1] >= 1e8) & (r[t - 1] > .08), '20日で−15%以下': lambda t: (tv20[t - 1] >= 1e8) & (mom[t - 1] < -.15)}
print('TOPIX(1306) 夜 / 日中 / 5日', ' '.join(f'{D[t][:4]}:{idx(t)[0]*100:+.1f}/{idx(t)[1]*100:+.1f}/{(bc[t+4]/bc[t-1]-1)*100:+.1f}' for t in Y0))
for k, f in G.items():
    for lab, y in (('最終日の引け→初日の寄り', lambda t: O[t] / Cl[t - 1] - 1), ('初日の寄り→引け', lambda t: Cl[t] / O[t] - 1), ('初日の寄り→5日目引け', lambda t: Cl[t + 4] / O[t] - 1)):
        a = []; q = []
        for t in Y0:
            m = f(t) & np.isfinite(O[t]) & np.isfinite(Cl[t]) & (Cl[t - 1] >= 100); v = y(t)[m]; v = v[np.isfinite(v) & (abs(v) < .6)] * 100
            a.append(v.mean() if len(v) >= 3 else np.nan); q.append(len(v))
        a = np.array(a); g = a[np.isfinite(a)]
        print(f"{k} {lab}: 平均{g.mean():+.2f} 上げた年{(g > 0).sum()}/{len(g)} t{g.mean() / g.std() * len(g) ** .5:.1f} | " + ' '.join(f'{x:+.1f}' for x in a) + (f' （{min(q)}〜{max(q)}銘柄）' if 'の寄り' in lab and '最終' in lab else ''))
