"""急に上がった株の次の日：売る時間と指値の比べ（12/25）。使うものは surge_next_day.py と同じ"""
import json,glob,statistics as st
ev={}
for f in glob.glob('ev_60m_*.jsonl'):
    for l in open(f):
        e=json.loads(l)
        if e.get('p',0)>=80: ev.setdefault(str(e['c']),{}).setdefault(e['d'],e)
R=[]
for l in open('h.jsonl'):
    c=l[2:l.index('"',2)]
    if c not in ev: continue
    _,b=json.loads(l)[:2]; ds=sorted(b)
    for d,e in ev[c].items():
        if d not in b: continue
        k=ds.index(d)
        if k+1>=len(ds): continue
        n=b[ds[k+1]]
        if len(n)<4 or n[0][0]!=540: continue
        cl=b[d][-1][4]; o=n[0][1]; r=dict(d=d,back=cl<=e['base'])
        at=lambda m:next((x[1] for x in n if x[0]>=m),n[-1][4])
        r['10時']=(at(600)/o-1)*100; r['11時']=(at(660)/o-1)*100; r['13時']=(at(780)/o-1)*100; r['引け']=(n[-1][4]/o-1)*100
        for q in (2,3,5):  # 前日終値+q% の指値。届かなければ引け。始値がそれより上なら始値
            L=cl*(1+q/100); s=o if o>=L else L if max(x[2] for x in n)>=L*1.001 else n[-1][4]
            r[f'指値+{q}%→引け']=(s/o-1)*100
            m=o if o>=L else L if n[0][2]>=L*1.001 else at(600)
            r[f'指値+{q}%→10時']=(m/o-1)*100
        R.append(r)
mid=sorted(r['d'] for r in R)[len(R)//2]
for nm,A in (('全部',R),('元に戻った',[r for r in R if r['back']])):
    print(nm,len(A))
    for k in [k for k in R[0] if k not in('d','back')]:
        x=[r[k] for r in A];D={}
        for r in A:D.setdefault(r['d'],[]).append(r[k])
        m=[st.mean(v) for v in D.values()]
        print(' ',k,round(st.mean(x),2),'前/後',round(st.mean(r[k] for r in A if r['d']<mid),2),round(st.mean(r[k] for r in A if r['d']>=mid),2),'寄りより良い',round(sum(v>0 for v in x)/len(x)*100),'t',round(st.mean(m)/(st.stdev(m)/len(m)**.5),1))
