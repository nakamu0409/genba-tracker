# 急に上がった所を集め、残り半分の売り方ごとの結果（その場で売る値段に対する%）を出す
import json,sys,os
D=os.path.dirname(os.path.abspath(__file__))
mode,src,part,of=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4])
LB=30 if mode=='5m' else 60
W=[2,3,5,8,10,12,15,20,25]; SLIP=0.002
def tick(p): return 1 if p<3000 else 5 if p<5000 else 10
def run(bars,i,th,base):
    E=bars[i+1][1]; pk=max(max(b[2] for b in bars[:i+1]),E)
    last=bars[-1][4]; r={'now':0.0}
    def sim(f):
        p=pk; lv=f(p)
        if lv>=E: # もう線より下：その場で売るのと同じ
            return 0.0
        for b in bars[i+1:]:
            if b[3]<=lv:
                x=min(b[1],lv); x=x-max(tick(x) if x<3000 else 0,x*SLIP); return (x/E-1)*100
            p=max(p,b[2]); lv=max(lv,f(p))
        return (last/E-1)*100
    r['hold']=(last/E-1)*100
    for w in W: r['t%d'%w]=sim(lambda p:p*(1-w/100))
    e0=bars[i+1][0]
    for m in(10,30,60):
        q=[b for b in bars[i+1:] if b[0]>=e0+m]
        r['d%d'%m]=((q[0][1] if q else last)/E-1)*100
    r['base']=sim(lambda p:base)
    r['base+t15']=sim(lambda p:max(base,p*.85)); r['base+t10']=sim(lambda p:max(base,p*.90))
    for g in(33,50): r['g%d'%g]=sim(lambda p:p-(p-base)*g/100)
    return r
out=open(f'{D}/ev_{mode}_{sys.argv[5]}.jsonl','w')
for k,l in enumerate(open(src)):
    if k%of!=part: continue
    c,o=json.loads(l)
    for day,b in o.items():
        if len(b)<4: continue
        b=[x for x in b if x[1]>0 and x[3]>0]
        for th in(8,12,16):
            for i in range(1,len(b)-2):
                if b[i][0]>14*60+30: break
                # 30分（60分足は1本）前の終わりの値段と比べる。朝の窓は入れない
                pr=[x for x in b[:i] if x[0]>=b[i][0]-LB-(60 if b[i][0]<810 and b[i][0]>=750 else 0)]
                if not pr: continue
                base=pr[0][4]
                if b[i][4]>=base*(1+th/100):
                    val=sum(x[4]*x[5] for x in b[:i+1])
                    out.write(json.dumps(dict(c=c,d=day,m=b[i][0],th=th,p=b[i+1][1],val=val,base=base,r={a:round(v,3) for a,v in run(b,i,th,base).items()}))+'\n'); break
