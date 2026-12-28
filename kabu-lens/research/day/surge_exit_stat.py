# 急に上がった株の残りをどう売るか（surge_exit_events.py の結果を集計。80円未満は1円の動きがノイズになるので外す）
import json,glob,os,statistics as st,sys
D=os.path.dirname(os.path.abspath(__file__))
from collections import defaultdict
def load(m):
    r=[]
    for f in sorted(glob.glob(f'{D}/ev_{m}_*.jsonl')): r+=[json.loads(l) for l in open(f)]
    return r
def ct(rows,a,b):
    g=defaultdict(float)
    for x in rows: g[x['d']]+=x['r'][a]-x['r'][b]
    n=len(rows); s=sum(g.values()); m=s/n; k=len(g)
    v=0
    cn=defaultdict(int)
    for x in rows: cn[x['d']]+=1
    v=sum((g[d]-m*cn[d])**2 for d in g)**.5/n
    return m,(m/v if v else 0)
K=['hold','d10','d30','d60','t2','t3','t5','t8','t10','t12','t15','t20','t25','base','base+t10','base+t15','g33','g50']
def show(t,rows,cuts):
    ps=[]; prev=''
    for c in cuts+['9999']: ps.append([x for x in rows if prev<=x['d']<c]); prev=c
    print('\n##',t,'件',len(rows),[len(p) for p in ps],'日',len({x['d'] for x in rows}))
    for k in K:
        v=sorted(x['r'][k] for x in rows); m,tt=ct(rows,k,'hold') if k!='hold' else (0,0)
        n5=max(1,len(v)//10)
        print(f"{k:9s} 平均{st.mean(v):+.2f} 中央{st.median(v):+.2f} 勝{100*sum(z>0 for z in v)/len(v):.0f}% 悪い1割{st.mean(v[:n5]):+.1f} 良い1割{st.mean(v[-n5:]):+.1f} 期間 "+' '.join(f"{st.mean(x['r'][k] for x in p):+.2f}" if p else '-' for p in ps)+f" | hold比{m:+.2f} t{tt:.1f}  その場比 t{ct(rows,k,'now')[1]:.1f}")

import random
for m,c in(('5m',['2026-10-15','2026-11-20']),('60m',['2025-01-01','2026-01-01'])):
    R=[x for x in load(m) if x['val']>=3e7 and x['p']>=80]
    for th in(8,12,16): show(f'{m} +{th}%',[x for x in R if x['th']==th],c)
    show(f'{m} +12% 80-500円',[x for x in R if x['th']==12 and x['p']<500],c)
    show(f'{m} +12% 昼から',[x for x in R if x['th']==12 and x['m']>=720],c)
