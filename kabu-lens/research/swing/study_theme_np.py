# 勢いのある株に「仲間もそろって上がった日」は効くか、引けで買って翌朝の寄りで売る形は取れるか（12/31 本人が寝ている間の調べもの）
# きっかけ：本人の判断の大きな勝ち（カナモト・サイバートラスト・ユビキタスAI）は勢いのある株に乗ったもの
# 仲間＝過去120日（当日は入れない・20日ごとに作り直す）の値動き（1306との差）の相関が高い10社。値段は bars.npz（wide＋wide_small。make は下の MAKE=1）
# 使い方: MAKE=1 python3 study_theme_np.py <bars.npz> ／ python3 study_theme_np.py <bars.npz>
import os, sys, json, numpy as np
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))) + '/'
F = sys.argv[1]
if os.environ.get('MAKE'):
    B = json.load(open(R + 'swing/bench1306.json')); D = [b['date'] for b in B]; ix = {d: i for i, d in enumerate(D)}
    W = json.load(open(R + 'wide.json'))
    for c, w in json.load(open(R + 'wide_small.json')).items(): W.setdefault(c, w)
    C = sorted(c for c in W if W[c] and W[c].get('d')); A = np.full((5, len(D), len(C)), np.nan, np.float32)
    for j, c in enumerate(C):
        for x in W[c]['d']:
            if x[0] in ix and None not in x[1:6]: A[:, ix[x[0]], j] = x[1:6]
    np.savez(F, A=A, D=np.array(D), C=np.array(C), B=np.array([[b['o'], b['h'], b['l'], b['c']] for b in B], np.float32)); sys.exit()
np.seterr(all='ignore'); import warnings; warnings.filterwarnings('ignore')
Z = np.load(F); AA = Z['A']; _k = np.isfinite(AA[3]).sum(1) > 500  # 1306 にだけある休みの日を除く
O, H, L, Cl, V = AA[:, _k]; D = Z['D'][_k]; T, N = O.shape; bc = Z['B'][_k, 3].copy(); bo = Z['B'][_k, 0].copy()
r = np.full((T, N), np.nan, np.float32); r[1:] = Cl[1:] / Cl[:-1] - 1
br = np.zeros(T); br[1:] = bc[1:] / bc[:-1] - 1; br[abs(br) > .2] = 0
tv = Cl * V; csum = np.nancumsum(np.where(np.isfinite(tv), tv, 0), 0); tv20 = np.full((T, N), np.nan); tv20[20:] = (csum[19:-1] - np.vstack([np.zeros((1, N)), csum[:-20]])[:T - 20]) / 20
mom = np.full((T, N), np.nan); mom[21:] = Cl[20:-1] / Cl[:-21] - 1  # 前の日までの20日
hi = np.full((T, N), np.nan)
for t in range(250, T): hi[t] = np.nanmax(H[t - 250:t], 0)
clv = (Cl - L) / (H - L); ex = r - br[:, None]
def nx(a, k): z = np.full((T, N), np.nan, np.float32); z[:-k] = a[k:]; return z
o1, c1, h1 = nx(O, 1), nx(Cl, 1), nx(H, 1)
P1 = np.array([100, 200, 500, 700, 1000, 1500, 2000, 3000, 5000, 7000, 10000, 15000, 20000, 30000, 50000, 1e9]); P2 = np.array([30, 50, 80, 100, 150, 300, 400, 500, 700, 1000, 1500, 3000, 4000, 5000, 7000, 1e9])
pc = np.full((T, N), np.nan); pc[1:] = Cl[:-1]; w = P2[np.minimum(np.searchsorted(P1, np.nan_to_num(pc, nan=0), side='right'), 15)]
lu = Cl >= pc + w - np.maximum(1.01, pc * .002)
# 仲間の強さ
peer = np.full((T, N), np.nan, np.float32); cc = np.full((T, N), np.nan, np.float32)
for s in range(140, T, 20):
    X = np.clip(ex[s - 120:s], -.15, .15); good = (np.isfinite(X).sum(0) >= 100) & (tv20[s] >= 3e7); g = np.where(good)[0]
    Y = np.nan_to_num(X[:, g]); Y = Y - Y.mean(0); Y /= np.linalg.norm(Y, axis=0) + 1e-9
    K = Y.T @ Y; np.fill_diagonal(K, -1); top = np.argpartition(-K, 10, 1)[:, :10]; kc = np.take_along_axis(K, top, 1).mean(1)
    for t in range(s, min(T, s + 20)):
        e = np.clip(ex[t, g], -.3, .3); peer[t, g] = np.nanmean(e[top], 1); cc[t, g] = kc
ok = (tv20 >= 1e8) & (Cl >= 100) & np.isfinite(o1) & np.isfinite(c1) & (abs(o1 / Cl - 1) < .45) & np.isfinite(mom)
per = [('前', D < '2022'), ('中', (D >= '2022') & (D < '2025')), ('近', D >= '2025')]
bm = lambda a: a
def show(name, m, y, cost=.1):
    m = m & ok & np.isfinite(y); n = m.sum()
    if n < 60: print(f'  {name}: {n}回'); return
    dm = np.array([y[t][m[t]].mean() if m[t].any() else np.nan for t in range(T)]) * 100 - cost
    f = np.isfinite(dm); z = y[m] * 100 - cost; tt = dm[f].mean() / dm[f].std() * f.sum() ** .5
    out = ' '.join(f"{k}{(y[p][m[p]].mean() * 100 - cost):+.2f}" if m[p].any() else k + '—' for k, p in per)
    print(f'  {name}: {n}回 平均{z.mean():+.2f} 真ん中{np.median(z):+.2f} 勝{(z > 0).mean() * 100:.0f}% 日ごとt{tt:.1f} | {out}')
Y = {'引け→翌寄り': o1 / Cl - 1, '引け→翌引け': c1 / Cl - 1, '翌寄り→引け': c1 / o1 - 1, '翌寄り→5日後引け': nx(Cl, 5) / o1 - 1}
if __name__ == '__main__':
    volx = tv / tv20
    base = {
        '全部': np.ones((T, N), bool),
        '+5〜10%': (r >= .05) & (r < .10) & ~lu, '+10%以上(張り付きなし)': (r >= .10) & ~lu, 'ストップ高で終わり': lu,
        '+5%以上・高値引け(9割)・売買5倍': (r >= .05) & (clv >= .9) & (volx >= 5) & ~lu,
        '+5%以上・高値引け・1年の新高値': (r >= .05) & (clv >= .9) & (Cl > hi) & ~lu,
    }
    for yk, y in Y.items():
        print('■', yk)
        for k, m in base.items(): show(k, m, y)
        for k in ('+5〜10%', '+10%以上(張り付きなし)'):
            for a, b_, l in ((-9, 0, '仲間は弱い'), (0, .02, '仲間0〜2%'), (.02, .05, '仲間2〜5%'), (.05, 9, '仲間5%以上')): show(k + '・' + l, base[k] & (peer >= a) & (peer < b_), y)
        for a, b_, l in ((.02, .05, '仲間2〜5%'), (.05, 9, '仲間5%以上')): show('出遅れ(自分は±1%)・' + l, (abs(ex) < .01) & (peer >= a) & (peer < b_) & (cc > .3), y)
