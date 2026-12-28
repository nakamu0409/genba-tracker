# 年末の税金の最終日（年内受渡の最後の日）・次の日（12月決算の権利落ち）・大納会に売られやすいか（12/27 本人の問い）
import json,statistics as st
S={}
for f in('wide','wide_small'):
    for c,x in json.load(open(f+'.json')).items():
        if x and x.get('d'): S.setdefault(c,{b[0]:(i,b) for i,b in enumerate(x['d'])}); S[c]['_']=x['d']
B=json.load(open('swing/bench1306.json')); B=B if isinstance(B,list) else next(v for v in B.values() if isinstance(v,list))
from collections import Counter
N=Counter(d for x in S.values() for d in x if d[4:6]=='-1' and d!='_')
D=[b['date'] for b in B if N[b['date']]>1000]; BX={b['date']:b for b in B}
m=lambda a:sum(a)/len(a) if a else float('nan')
print('年 | 日 | 1306 寄→引・前日比 | 全銘柄の真ん中 寄→引・前日比・下げた割合 | 60日で−20%以下の株 寄→引・前日比 | 60日で+20%以上 寄→引・前日比')
agg={}
for y in range(2017,2026):
    ds=[d for d in D if d[:7]==f'{y}-12']
    if ds[-1]<f'{y}-12-28': continue
    k=-3 if y>=2019 else -4   # 大納会から数えて：受渡2日後（2019/7〜）／3日後
    for nm,j in(('税の最終日',k),('その次の日',k+1),('大納会',-1)):
        d=ds[j]; p=ds[j-1]; R=[]
        for c,x in S.items():
            if d not in x or p not in x: continue
            i,b=x[d]; a=x['_']
            if i<61 or a[i-1][4]*a[i-1][5]<5e7 or not b[1]: continue
            q=a[i-1][4]; R.append(((b[4]/b[1]-1)*100,(b[4]/q-1)*100,(q/a[i-61][4]-1)*100))
        lo=[r for r in R if r[2]<=-20]; hi=[r for r in R if r[2]>=20]; bb=BX[d]; bp=BX[p]
        row=((bb['c']/bb['o']-1)*100,(bb['c']/bp['c']-1)*100,st.median(r[0] for r in R),st.median(r[1] for r in R),100*m([r[1]<0 for r in R]),m([r[0] for r in lo]),m([r[1] for r in lo]),m([r[0] for r in hi]),m([r[1] for r in hi]))
        agg.setdefault(nm,[]).append(row); print(y,nm,d,' '.join(f'{v:+.2f}' for v in row),len(R),len(lo),len(hi))
print()
for nm,l in agg.items():
    z=list(zip(*l)); print(nm,'平均',' '.join(f'{m(v):+.2f}' for v in z),'| 寄→引が下げた年 1306',sum(v<0 for v in z[0]),'真ん中',sum(v<0 for v in z[2]),'/',len(l),'前日比 1306',sum(v<0 for v in z[1]),'真ん中',sum(v<0 for v in z[3]))
