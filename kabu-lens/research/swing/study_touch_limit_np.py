# ストップ高に「触った」株を、その値段で買って翌朝の寄りで売ると勝てるか（12/31）
# 引けでストップ高だった株は 翌寄り +4.6% だが、引けでは買えない（買い注文が余って並ぶ）。実際に買えるのは「触ったが張り付かなかった」回が多い
# w＝張り付いた回で買えた割合の仮定（1＝全部買えた、.2＝2割、0＝買えない）。始めから張り付き（高値＝安値）は買えないとして除く
# 使い方: python3 study_touch_limit_np.py <bars.npz>
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from study_theme_np import *
W = [(100, 30), (200, 50), (500, 80), (700, 100), (1000, 150), (1500, 300), (2000, 400), (3000, 500), (5000, 700), (7000, 1000), (10000, 1500), (15000, 3000), (20000, 4000), (30000, 5000), (50000, 7000), (70000, 10000), (100000, 15000), (1e12, 30000)]
pc = np.vstack([np.full((1, N), np.nan), Cl[:-1]]); w_ = np.full((T, N), np.nan)
for a, b in reversed(W): w_ = np.where(pc < a, b, w_)
lim = pc + w_; touch = (abs(H - lim) < .6) & (H > L); lock = touch & (abs(Cl - lim) < .6); fail = touch & ~lock
okk = (tv20 >= 1e8) & (pc >= 100) & np.isfinite(o1) & (abs(o1 / lim - 1) < .6)
def sh(name, m, y, cost=.1):
    m = m & okk & np.isfinite(y); a, b = m & lock, m & fail
    if a.sum() < 40 or b.sum() < 40: print(name, a.sum(), b.sum()); return
    ya, yb = y[a] * 100 - cost, y[b] * 100 - cost
    out = [f'{name}: 張り付いた{len(ya)}回 {ya.mean():+.2f} / はがれた{len(yb)}回 {yb.mean():+.2f}']
    for w in (1, .5, .2, 0): out.append(f'買えた割合{w * 100:.0f}% {(ya.sum() * w + yb.sum()) / (len(ya) * w + len(yb)):+.2f}')
    P = []
    for k, p in per:
        u, v = y[p][a[p]] * 100 - cost, y[p][b[p]] * 100 - cost; P.append(f'{k}{(u.sum() * .2 + v.sum()) / (len(u) * .2 + len(v)):+.2f}')
    print(' | '.join(out), '| 2割で', ' '.join(P))
yo = o1 / lim - 1; yc = Cl / lim - 1
sh('触ったら買い→翌寄り', touch, yo); sh('触ったら買い→その日の引け', touch, yc)
for a, b in ((-9, .2), (.2, .5), (.5, 99)): sh(f'20日の上げ(前日まで) {a}〜{b}', touch & (np.vstack([np.full((1, N), np.nan), mom[:-1]]) >= a) & (np.vstack([np.full((1, N), np.nan), mom[:-1]]) < b), yo)
g = O / pc - 1
for a, b in ((-1, .03), (.03, .1), (.1, 1)): sh(f'寄りの窓 {a}〜{b}', touch & (g >= a) & (g < b), yo)
for a, b in ((1e8, 1e9), (1e9, 1e14)): sh(f'普段の売買 {a / 1e8:.0f}億〜', touch & (tv20 >= a) & (tv20 < b), yo)
