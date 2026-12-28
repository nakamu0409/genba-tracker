"""急に上がった株の次の日：寄り→大引け（12/25）。使うもの：h.jsonl（60分足2年）と ev_60m_*.jsonl（surge_exit_events.py の結果）があるフォルダで動かす"""
import json,glob,sys,statistics as st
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
        if k+1>=len(ds) or not b[ds[k+1]] : continue
        n=b[ds[k+1]]; cl=b[d][-1][4]; hi=max(x[2] for x in b[d])
        o,h,lo,q=n[0][1],max(x[2] for x in n),min(x[3] for x in n),n[-1][4]
        if len(n)<4 or not o: continue
        R.append(dict(d=d,c=c,th=e.get('th'),back=cl<=e['base'],drop=cl/hi-1,gap=(o/cl-1)*100,oc=(q/o-1)*100,cc=(q/cl-1)*100,val=e.get('val')))
def show(n,a):
    if len(a)<8: print(n,len(a));return
    x=[r['oc'] for r in a]; D={}
    for r in a: D.setdefault(r['d'],[]).append(r['oc'])
    m=[st.mean(v) for v in D.values()]
    print(n,len(a),'寄→引 平均',round(st.mean(x),2),'中央',round(st.median(x),2),'勝',round(sum(v>0 for v in x)/len(x)*100),'t日',round(st.mean(m)/(st.stdev(m)/len(m)**.5),1),'寄りの窓',round(st.mean(r['gap'] for r in a),2),'上位1除く',round((sum(x)-max(x))/(len(x)-1),2))
T=sorted({r['d'] for r in R}); mid=T[len(T)//2]; print(T[0],T[-1],mid)
for n,f in (('全部',lambda r:1),('元の値段以下に戻った',lambda r:r['back']),('高値から−15%以下で引け',lambda r:r['drop']<=-.15),('戻らず',lambda r:not r['back'])):
    a=[r for r in R if f(r)]; show(n,a); show('  前半',[r for r in a if r['d']<mid]); show('  後半',[r for r in a if r['d']>=mid]); show('  2026/9〜',[r for r in a if r['d']>='2026-09-01'])
