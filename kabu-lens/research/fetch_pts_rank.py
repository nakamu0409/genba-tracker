# 株探の毎日の記事「[PTS]ナイトタイムセッション17時30分時点」から、夜の PTS の値上がり・値下がり上位10銘柄（全市場）を集める（12/30）。
# 使い方: python3 fetch_pts_rank.py <開始 YYYY-MM-DD> <終わり> [出力 pts_rank.json]。集めたものは pts_rank.json（公開しない・.gitignore）。途中から続けられる
# 古い記事（約1か月より前）は株探プレミアムの会員だけが読める（一覧にリンクが無い）ので集めない。毎月、古くなる前に集め足す
import json, os, re, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
here = os.path.dirname(os.path.abspath(__file__))
frm, to = sys.argv[1], sys.argv[2]
out = sys.argv[3] if len(sys.argv) > 3 else os.path.join(here, 'pts_rank.json')
days = [b['date'] for b in json.load(open(os.path.join(here, 'swing/bench1306.json'))) if frm <= b['date'] <= to]
db = json.load(open(out)) if os.path.exists(out) else {}
U = 'https://kabutan.jp/news/marketnews/'
def get(u):
    for k in range(3):
        b = subprocess.run(['curl', '-sL', '-m', '15', '-A', 'Mozilla/5.0', u], capture_output=True).stdout.decode('utf8', 'ignore')
        if len(b) > 5000: return b
        time.sleep(2 * (k + 1))
    return ''
def page(d, p):
    t = get(f'{U}?date={d.replace("-", "")}&page={p}')
    m = re.search(r'b=(n\d+)[^>]*>[^<]*ナイトタイムセッション17時30分', ''.join(x for x in re.split(r'(?=<tr)', t) if f'datetime="{d}' in x))
    tm = re.findall(rf'datetime="{d}T(\d\d:\d\d)', t)
    return (m.group(1) if m else None), (tm[0], tm[-1]) if tm else None
def day(d):
    lo, hi, p, tried = 1, 40, 5, set()
    for _ in range(9):
        if p in tried: break
        tried.add(p)
        b, tm = page(d, p)
        if b: break
        if not tm: hi = p - 1; p = max(1, (lo + hi) // 2); continue
        if tm[1] > '17:34': lo = p + 1; p = min(hi, p + (1 if tm[1] < '18:00' else 2))
        elif tm[0] <= '17:33': hi = p - 1; p = max(lo, p - (1 if tm[0] > '16:45' else 3))
        else: p += 1
    else: b = None
    if not b: return d, None
    t = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', get(f'{U}?b={b}'))).replace('&lt;', '<').replace('&gt;', '>')
    r = {'b': b}
    for k, a, z in (('up', '△PTS値上がり率ランキング', '▼PTS値下がり率'), ('dn', '▼PTS値下がり率ランキング', '△PTS [日経')):
        i, j = t.find(a), t.find(z)
        r[k] = [[c, n.strip(), float(v.replace(',', '')), float(x)] for c, n, v, x in re.findall(r'位 < ?(\w{4}) ?> (.+?) ([\d,.]+) [+-]?[\d,.]+（ ?([+-]?[\d.]+)%', t[i:j])] if i >= 0 else []
    return d, r
todo = [d for d in days if d not in db]
print('集める日', len(todo), flush=True)
with ThreadPoolExecutor(3) as e:
    for n, (d, r) in enumerate(e.map(day, todo)):
        if r: db[d] = r
        if n % 10 == 9: json.dump(db, open(out, 'w'), ensure_ascii=False); print(n + 1, d, r and len(r['up']), flush=True)
json.dump(db, open(out, 'w'), ensure_ascii=False)
print('できた', len(db), '取れない日', [d for d in todo if d not in db][:20])
