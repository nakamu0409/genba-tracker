# 題名に「増配」が無く「増額」とある配当の開示は、翌朝の寄指（終値×1.02）→その日の引けでどうか（12/27：日本ヒューム 5262 の見落とし）
import json,re,math
W={}
for f in('wide_small','wide'):
    for c,x in json.load(open(f+'.json')).items():
        if x and x.get('d'): W[c]=x['d']
b=json.load(open('swing/bench1306.json')); b=b if isinstance(b,list) else next(v for v in b.values() if isinstance(v,list)); BX={x['date']:(x['c']/x['o']-1)*100 for x in b}
E={}
for f in('irevents','irevents_more','irevents2','irhist_all','irhist','irhist_small'):
    for c,l in json.load(open(f+'.json')).items():
        for e in (l if isinstance(l,list) else []): E.setdefault((c,e['date']),{})[e['title']]=e.get('time') or ''
G={'今の増配（増配・特別・記念）':[],'見落とし（増額だけ）':[]}
BAD=re.compile('減配|無配|下方|訂正|減額')
for (c,d),T in E.items():
    if any(re.search('決算短信|四半期決算',t) for t in T) or c not in W: continue
    for t,tm in T.items():
        if tm<'15:00' or BAD.search(t): continue
        cur=re.search('増配',t) or (re.search('特別配当|記念配当',t) and not re.search('剰余金の配当',t))
        z=not cur and re.search('配当',t) and re.search('増額',t) and not re.search('自己株式|優待',t)
        if not cur and not z: continue
        B=W[c]; i=next((k for k,x in enumerate(B) if x[0]==d),-1)
        if i<20 or i+1>=len(B): break
        tv=sum(x[4]*x[5] for x in B[i-19:i+1])/20
        if tv<5e7 or B[i][4]<80: break
        n=B[i+1]; G['今の増配（増配・特別・記念）' if cur else '見落とし（増額だけ）'].append((d,c,t,n[1]<=B[i][4]*1.02 and n[2]!=n[3],(n[4]/n[1]-1)*100,(n[1]/B[i][4]-1)*100,BX.get(n[0]))); break
def s(a):
    if len(a)<2: return f'{len(a)}回 '+(f'{a[0]:+.2f}' if a else '')
    m=sum(a)/len(a);sd=math.sqrt(sum((x-m)**2 for x in a)/(len(a)-1));return f'{len(a)}回 {m:+.2f}% 勝ち{100*sum(x>0 for x in a)/len(a):.0f}% t{m/sd*math.sqrt(len(a)):.1f}'
for k,l in G.items():
    f=[r for r in l if r[3]]; print(k,'全',len(l),'買えた',s([r[4] for r in f]),'| 全体比',s([r[4]-r[6] for r in f if r[6] is not None]))
    for nm,a,z in(('前半','0','2021-11-19'),('後半','2021-11-19','2025-11-14'),('直近','2025-11-14','9')): print('  ',nm,s([r[4] for r in f if a<=r[0]<z]))
for r in sorted(G['見落とし（増額だけ）'])[-8:]: print(r[:4],round(r[4],2),round(r[5],2))
print('--- 取引が15:30までになった 2024-11-05 から：増配の発表が 15:00〜15:29（その日の株価に入る）と 15:30 以降')
L=[r for r in G['今の増配（増配・特別・記念）'] if r[0]>='2024-11-05' and r[3]]
for nm,fn in(('15:00〜15:29',lambda t:t<'15:30'),('15:30〜',lambda t:t>='15:30')): print(nm,s([r[4] for r in L if fn(E[(r[1],r[0])][r[2]])]))
def day(r):
    B=W[r[1]]; i=next(k for k,x in enumerate(B) if x[0]==r[0]); return (B[i][4]/B[i-1][4]-1)*100
A=[r for r in G['今の増配（増配・特別・記念）'] if r[3]]
for nm,fn in(('発表の日に +2% 以上',lambda v:v>=2),('−1〜+2%',lambda v:-1<v<2),('−1% 以下',lambda v:v<=-1)): 
    l=[r for r in A if fn(day(r))]; print(nm,s([r[4] for r in l]),[s([r[4] for r in l if a<=r[0]<z]) for a,z in(('0','2021-11-19'),('2021-11-19','2025-11-14'),('2025-11-14','9'))])
k=[r for r in A if re.search('記念配当',r[2])]; print('記念配当',s([r[4] for r in k]))
