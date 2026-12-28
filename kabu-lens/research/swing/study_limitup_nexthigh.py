# ストップ高で終わった次の日、寄りがその日の一番高い値段か（12/27 本人の問い：ユビキタスAI 3858）
import json,statistics as st,re
E={}
L=[(100,30),(200,50),(500,80),(700,100),(1000,150),(1500,300),(2000,400),(3000,500),(5000,700),(7000,1000),(10000,1500)]
lim=lambda p:next((w for a,w in L if p<a),None)
R=[]
for f in('wide','wide_small'):
    for c,x in json.load(open(f+'.json')).items():
        B=(x or {}).get('d') or []
        for i in range(21,len(B)-1):
            p=B[i-1][4]; w=lim(p)
            if not w or p<200 or abs(B[i][4]-(p+w))>0.6 or B[i][2]!=B[i][4]: continue
            if B[i][4]*B[i][5]<1e8: continue
            n=B[i+1]; q=B[i][4]; o=n[1]
            if n[2]==n[3]: continue
            first=B[i-1][4]/B[i-2][4]-1<0.1
            R.append(dict(d=n[0],p=q,gap=(o/q-1)*100,hi=(n[2]/o-1)*100,lo=(n[3]/o-1)*100,cl=(n[4]/o-1)*100,one=B[i][2]==B[i][3],first=first,vr=B[i][5]/(sum(b[5] for b in B[i-20:i])/20 or 1)))
def s(l,nm):
    if len(l)<8: print(nm,len(l),'回だけ'); return
    m=lambda k:sum(r[k] for r in l)/len(l); P=lambda f:round(100*sum(map(f,l))/len(l))
    print(f"{nm}: {len(l)}回 寄り 前日比{m('gap'):+.1f}% | 寄り=高値 {P(lambda r:r['hi']<.05)}% 高値が寄り+1%未満 {P(lambda r:r['hi']<1)}% +3%以上 {P(lambda r:r['hi']>=3)}% +5%以上 {P(lambda r:r['hi']>=5)}% +10%以上 {P(lambda r:r['hi']>=10)}% 真ん中 {st.median(r['hi'] for r in l):+.1f}% | 安値の真ん中 {st.median(r['lo'] for r in l):+.1f}% −5%以下 {P(lambda r:r['lo']<=-5)}% | 寄→引 {m('cl'):+.2f}% 真ん中{st.median(r['cl'] for r in l):+.2f} 上げ{P(lambda r:r['cl']>0)}%")
s(R,'全部')
for a,z in(('0','2021-11-19'),('2021-11-19','2025-11-14'),('2025-11-14','9')): s([r for r in R if a<=r['d']<z],'  '+a[:4]+'〜')
s([r for r in R if 500<=r['p']<1500],'終値500〜1500円')
for a,z in((-99,-5),(-5,-1),(-1,2),(2,6),(6,99)): s([r for r in R if a<=r['gap']<z],f'寄り {a}〜{z}%')
s([r for r in R if -5<=r['gap']<-1 and r['first']],'寄り−5〜−1%・ストップ高1日目')
def ex(l,g,sl):
    # 指値 寄り+g%（だめなら引け）。逆指値 −sl%：同じ日に両方当たったら逆指値が先とみる
    v=[(-sl if r['lo']<=-sl else g if r['hi']>=g else r['cl']) for r in l]; return round(sum(v)/len(v),2)
for nm,l in(('全部',R),('寄り−5〜−1%',[r for r in R if -5<=r['gap']<-1])): print(nm,'寄りで売る=0 と比べ：',{f'+{g}%指値・−{x}%逆指値':ex(l,g,x) for g in(3,5,10) for x in(3,5)})
