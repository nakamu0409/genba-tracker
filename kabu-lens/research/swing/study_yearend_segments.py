# 12/28：その年の税の最終日（受け取りが年内になる最後の日）と、その翌日の値動き。python3 -I で動かす
import json,statistics as st
import os
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','')
S={}
for f in('wide.json','wide_small.json'):
    for c,v in json.load(open(R+f)).items():
        if v and v.get('d'):
            D=v['d']; S[c]=(v['name'],D,{str(b[0]).replace('-',''):i for i,b in enumerate(D)})
from collections import Counter
cnt=Counter(d for s in S.values() for d in s[2]); cal=sorted(d for d,n in cnt.items() if n>1000)
rows=[]
for y in range(2016,2026):
    L=[d for d in cal if d[:4]==str(y)]
    if len(L)<200 or L[-1][4:]<'1228': continue
    T=L[-3] if y>=2019 else L[-4]; k=cal.index(T)
    if k+2>=len(cal): continue
    d=[cal[k-1],T,cal[k+1],cal[k+2]]; first=L[0]
    for c,(n,D,ix) in S.items():
        if not all(x in ix for x in d): continue
        i=ix[T]
        if i<61: continue
        p,a,b,e=D[ix[d[0]]],D[i],D[ix[d[2]]],D[ix[d[3]]]
        tv=st.mean(D[j][5]*D[j][4] for j in range(i-20,i))
        if tv<3e7 or not(p[4] and a[1] and b[1] and a[4]): continue
        f0=D[max(0,i-240)][4]; hi=max(D[j][2] for j in range(max(0,i-240),i))
        g=lambda u,v:(v/u-1)*100
        rows.append(dict(y=y,T=T,c=c,tv=tv,ytd=g(f0,p[4]),hi=g(hi,p[4]),m1=g(D[i-21][4],p[4]),d1=g(D[i-2][4],p[4]),go=g(p[4],a[1]),oc=g(a[1],a[4]),ol=g(a[1],a[3]),cn=g(a[4],b[1]),noc=g(b[1],b[4]),cc=g(a[4],b[4]),cc2=g(a[4],e[4]),o_nc=g(a[1],b[4])))
Y=sorted({r['y'] for r in rows}); print([(y,next(r['T'] for r in rows if r['y']==y)) for y in Y])
def show(n,f):
    print('\n■',n)
    for k,l in(('go','前日引け→寄り'),('oc','寄り→引け'),('cn','引け→翌寄り'),('noc','翌 寄り→引け'),('cc','引け→翌引け')):
        v=[]
        for y in Y:
            g=[r[k] for r in rows if r['y']==y and f(r)]
            v.append(st.mean(g) if len(g)>=5 else None)
        w=[x for x in v if x is not None]; 
        print(f'  {l}: 平均{st.mean(w):+.2f} 上げた年{sum(x>0 for x in w)}/{len(w)} t{st.mean(w)/(st.stdev(w)/len(w)**.5):.1f} |',' '.join('--' if x is None else f'{x:+.1f}' for x in v))
show('1日10億円未満 全部',lambda r:r['tv']<1e9)
show('50億円以上',lambda r:r['tv']>=5e9)
show('小さめ・高値から−30%以下',lambda r:r['tv']<1e9 and r['hi']<=-30)
show('小さめ・1年で−20%以下',lambda r:r['tv']<1e9 and r['ytd']<=-20)
show('小さめ・1年で+20%以上',lambda r:r['tv']<1e9 and r['ytd']>=20)
show('小さめ・1か月+10%以上',lambda r:r['tv']<1e9 and r['m1']>=10)
show('前の日までの2日で+8%以上(材料の株)',lambda r:r['d1']>=8)
