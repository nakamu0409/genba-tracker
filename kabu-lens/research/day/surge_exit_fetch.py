# 使い方: 同じ場所に銘柄コードの codes.json（配列）を置き、python3 surge_exit_fetch.py 5m 60d f0.jsonl 0 1（60分足は 60m 730d）
import json,sys,time,urllib.request,concurrent.futures as cf,datetime as d,os
D=os.path.dirname(os.path.abspath(__file__)); iv,rg,out=sys.argv[1:4]
codes=json.load(open(D+'/codes.json'))[int(sys.argv[4])::int(sys.argv[5])]
def g(c):
    for k in range(4):
        try:
            u=f'https://query1.finance.yahoo.com/v8/finance/chart/{c}.T?interval={iv}&range={rg}'
            r=json.load(urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Mozilla/5.0'}),timeout=25))['chart']['result'][0]
            q=r['indicators']['quote'][0];o={}
            for i,t in enumerate(r['timestamp']):
                if q['close'][i] is None or q['open'][i] is None: continue
                x=time.gmtime(t+32400);m=x.tm_hour*60+x.tm_min
                o.setdefault(time.strftime('%Y-%m-%d',x),[]).append([m,q['open'][i],q['high'][i],q['low'][i],q['close'][i],q['volume'][i] or 0])
            return c,o
        except urllib.error.HTTPError as e:
            if e.code in(404,400): return c,None
            time.sleep(3*(k+1))
        except Exception: time.sleep(1+k)
    return c,'ERR'
n=e=0
with open(D+'/'+out,'w') as f, cf.ThreadPoolExecutor(10) as p:
    for c,o in p.map(g,codes):
        if o=='ERR': e+=1; continue
        if o: n+=1; f.write(json.dumps([c,o])+'\n')
print(out,'ok',n,'err',e,'of',len(codes))
