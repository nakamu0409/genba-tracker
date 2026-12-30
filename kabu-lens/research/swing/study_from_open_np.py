# その日の寄りからどれだけ上（下）で買うと、引け・翌朝の寄りまでにどうなるか（12/31。本人の判断の売買は、寄りから+3%以上で買った回だけ大きく負けていた）
# 寄りの後に「寄り×(1+x)」に初めて届いた所で買えたとみる（日足なので、その後の高安の順番は使わない）。0% は寄りで買う。費用は往復0.1%
# 使い方: python3 study_from_open_np.py <bars.npz>
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from study_theme_np import *
pcl = np.vstack([np.full((1, N), np.nan), Cl[:-1]]); tvp = tv20; gap = O / pcl - 1
ok[:] = (tvp >= 3e7) & (O >= 100) & np.isfinite(o1) & np.isfinite(pcl) & (abs(gap) < .45) & np.isfinite(mom) & (abs(o1 / Cl - 1) < .45)
G = {'ふつうの株（売買1億円以上）': tvp >= 1e8, '前の20日で+20%以上': (tvp >= 1e8) & (mom > .2), '寄りの窓+3%以上': (tvp >= 1e8) & (gap >= .03), '売買の少ない株（0.3〜1億円）': tvp < 1e8}
for k, g in G.items():
    print('■', k)
    for x in (-.05, -.03, 0, .03, .05, .08):
        e = O * (1 + x); hit = (H >= e) if x > 0 else (L <= e) if x < 0 else np.ones((T, N), bool)
        show(f'寄り{x * 100:+.0f}%で買い→引け', g & hit, Cl / e - 1)
    show('寄り+3%で買い→翌寄り', g & (H >= O * 1.03), o1 / (O * 1.03) - 1); show('寄り−3%で買い→翌寄り', g & (L <= O * .97), o1 / (O * .97) - 1)
