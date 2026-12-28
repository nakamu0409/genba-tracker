# 12/25 本人「余りがあると遊んでしまうから、寄りで銀行などを買いたい」：余った現金を寄り→大引けで置く先の比較（日足10年、調整なしの始値・終値、費用なし）
import json, urllib.request, datetime, statistics as st, concurrent.futures as cf
N = {'1615': '銀行ETF', '1306': 'TOPIX ETF', '8306': '三菱UFJ', '8316': '三井住友', '8411': 'みずほ', '7182': 'ゆうちょ銀', '8308': 'りそな', '8331': '千葉銀', '8354': 'ふくおかFG', '5830': 'いよぎん', '8334': '群馬銀', '8359': '八十二', '8368': '百五銀', '8361': '大垣共立'}
def get(c):
    u = f'https://query1.finance.yahoo.com/v8/finance/chart/{c}.T?range=10y&interval=1d'
    r = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=30))['chart']['result'][0]; q = r['indicators']['quote'][0]
    return c, [(datetime.datetime.fromtimestamp(t + 32400, datetime.timezone.utc).strftime('%Y-%m-%d'), o, h, l, x) for t, o, h, l, x in zip(r['timestamp'], q['open'], q['high'], q['low'], q['close']) if o and x and h != l]
with cf.ThreadPoolExecutor(5) as ex: D = dict(ex.map(get, N))
m = lambda a: sum(a) / len(a) if a else float('nan')
print('寄り→大引けの平均%（全部・直近1年）／勝ち／悪い1割｜大引け→翌朝の寄り')
for c, n in N.items():
    b = D[c]; v = [(x[4] / x[1] - 1) * 100 for x in b]; y = [(x[4] / x[1] - 1) * 100 for x in b if x[0] >= '2025-12-25']; o = [(b[i][1] / b[i-1][4] - 1) * 100 for i in range(1, len(b))]
    v2 = [a for a in v if abs(a) < 15]; o2 = [a for a in o if abs(a) < 15]
    print(c, n, len(v), f'{m(v2):+.3f} {m(y):+.3f} 勝ち{sum(a > 0 for a in v2)/len(v2)*100:.0f}% 悪い1割{sorted(v2)[len(v2)//10]:+.2f} ｜ {m(o2):+.3f}', b[-1])
