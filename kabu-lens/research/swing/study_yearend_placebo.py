# 12/28：その年の税の最終日（受け取りが年内になる最後の日）と、その翌日の値動き。python3 -I で動かす
import json,statistics as st,random
import os
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','')
S={}
for f in('wide.json','wide_small.json'):
    for c,v in json.load(open(R+f)).items():
        if v and v.get('d'):
            D=v['d']; S[c]=(D,{str(b[0]).replace('-',''):i for i,b in enumerate(D)})
from collections import Counter
cnt=Counter(d for s in S.values() for d in s[1]); cal=sorted(d for d,n in cnt.items() if n>1000)
def cell(T,price=0):
    k=cal.index(T); n=cal[k+1]; A=[];B=[]
    for c,(D,ix) in S.items():
        if T not in ix or n not in ix: continue
        i=ix[T]
        if i<61 or ix[n]!=i+1: continue
        a,b=D[i],D[i+1]
        if not(a[4] and b[1]) or a[4]<price: continue
        tv=sum(D[j][5]*D[j][4] for j in range(i-20,i))/20
        if tv<3e7 or tv>=1e9: continue
        r=((b[4]/a[4]-1)*100,(b[4]/b[1]-1)*100,(a[4]/a[1]-1)*100 if a[1] else 0,c); A.append(r)
        if a[4]/max(D[j][2] for j in range(max(0,i-240),i))<=.7: B.append(r)
    return A,B
TT=['20171226','20181225','20191226','20201228','20211228','20221228','20231227','20241226','20251226']
for price in(0,300):
  for nm,z in(('小さめ全部',0),('高値から-30%',1)):
    X=[cell(T,price)[z] for T in TT]
    print(f'株価{price}円以上 {nm} 引け→翌引け 中央値',[round(st.median(r[0] for r in x),1) for x in X],'上げた株%',[round(100*sum(r[0]>0 for r in x)/len(x)) for x in X],'翌寄り→引け中央値',[round(st.median(r[1] for r in x),1) for x in X],'n',[len(x) for x in X])
P=[r for T in TT for r in cell(T,300)[1]]; s=sorted(r[0] for r in P); print('1銘柄ごと(-30%組) 引け→翌引け: 下から10%',round(s[len(s)//10],1),'真ん中',round(st.median(s),1),'上から10%',round(s[-len(s)//10],1),'-5%以下の割合',round(100*sum(x<=-5 for x in s)/len(s),1))
for lo,hi in((-99,-2),(-2,2),(2,99)):
    v=[[r[0] for r in cell(T,300)[0] if lo<=r[2]<hi] for T in TT]; print('最終日の寄り→引けが',lo,hi,'だった株の翌引けまで',[round(st.mean(x),1) for x in v if len(x)>5])
random.seed(1); C=[d for d in cal[70:-2] if d not in TT]; q=random.sample(C,90)
v=[cell(d,0) for d in q]; a=[st.mean(r[0] for r in x[0]) for x in v if len(x[0])>50]; b=[st.mean(r[0] for r in x[1]) for x in v if len(x[1])>20]
print('ふつうの日90日(無作為) 小さめ全部 平均%.2f 上げた日%d%% / -30%%組 平均%.2f 上げた日%d%% sd%.2f'%(st.mean(a),100*sum(x>0 for x in a)/len(a),st.mean(b),100*sum(x>0 for x in b)/len(b),st.stdev(b)))
