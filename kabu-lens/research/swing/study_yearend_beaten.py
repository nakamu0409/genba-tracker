# 12/28：その年の税の最終日（受け取りが年内になる最後の日）と、その翌日の値動き。python3 -I で動かす
import json,statistics as st,datetime as dt
import os
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','')
S={}
for f in('wide.json','wide_small.json'):
    for c,v in json.load(open(R+f)).items():
        if v and v.get('d'): D=v['d']; S[c]=(D,{str(b[0]).replace('-',''):i for i,b in enumerate(D)},v['name'])
TT=['20171226','20181225','20191226','20201228','20211228','20221228','20231227','20241226','20251226']
def feat(D,i):
    w=D[max(0,i-240):i+1]
    if any(w[j][4] and not .67<w[j+1][4]/w[j][4]<1.5 for j in range(len(w)-1) if w[j][4]): return None
    tv=sum(b[5]*b[4] for b in D[i-20:i])/20
    return dict(tv=tv,hi=(D[i][4]/max(b[2] for b in w)-1)*100,m1=(D[i][4]/D[i-20][4]-1)*100,d3=(D[i][4]/D[i-3][4]-1)*100,p=D[i][4])
rows=[]
for T in TT:
    for c,(D,ix,n) in S.items():
        i=ix.get(T)
        if i is None or i<61 or i+1>=len(D) or not D[i-20][4]: continue
        if (dt.date.fromisoformat(D[i+1][0])-dt.date.fromisoformat(D[i][0])).days>5: continue
        f=feat(D,i)
        if f and f['tv']>=1e8 and f['p']>=300: rows.append((int(T[:4]),c,f,(D[i+1][4]/D[i][4]-1)*100))
C={'全部(1億円以上)':lambda f:1,'高値-30〜-50':lambda f:-50<f['hi']<=-30,'高値-50以下':lambda f:f['hi']<=-50,'-30以下・1億〜3億':lambda f:f['hi']<=-30 and f['tv']<3e8,'-30以下・3億〜10億':lambda f:f['hi']<=-30 and 3e8<=f['tv']<1e9,'-30以下・10億以上':lambda f:f['hi']<=-30 and f['tv']>=1e9,'-30以下・1か月-10%以下':lambda f:f['hi']<=-30 and f['m1']<=-10,'-30以下・1か月プラス':lambda f:f['hi']<=-30 and f['m1']>0,'-30以下・直近3日-3%以下':lambda f:f['hi']<=-30 and f['d3']<=-3}
for n,f in C.items():
    v=[]
    for T in TT:
        g=[r[3] for r in rows if r[0]==int(T[:4]) and f(r[2])]; v.append((st.mean(g),len(g)) if len(g)>=5 else None)
    a=[x[0] for x in v[:5] if x];b=[x[0] for x in v[5:] if x]; w=a+b
    print(f'{n}: 17-21年 {st.mean(a):+.2f} / 22-25年 {st.mean(b):+.2f} 上げ{sum(x>0 for x in w)}/{len(w)} t{st.mean(w)/st.stdev(w)*len(w)**.5:.1f}',' '.join(f'{x[0]:+.1f}({x[1]})' if x else '--' for x in v))
