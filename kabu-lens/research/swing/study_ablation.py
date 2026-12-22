# 決まりを1つずつ外した試算（study_combined の ABL=…）のまとめ。使い方: python3 -I study_ablation.py <出力.json>…（1つ目の1行目が「今の決まり」）
# 効き＝今 − 外したとき（プラスなら、その決まりは役に立っている）。1年あたりの log%。幅は、月ごとの差を6か月のかたまりで引き直した90%
import json,sys,random
runs=[x for f in sys.argv[1:] for x in json.loads(open(f).read())]
b=runs[0]; print('今の決まり 年ごと',[round(v) for v in b['years']],'平均',round(sum(b['years'])/10,1),'売買',b['trades'])
random.seed(1); rows=[]
for x in runs[1:]:
  if x['name']==b['name']: continue
  ks=sorted(b['mon']); d=[b['mon'][k]-x['mon'].get(k,0) for k in ks]; n=len(d); bs=[]
  for _ in range(3000):
    a=[]
    while len(a)<n:
      i=random.randrange(n); a+=[d[(i+k)%n] for k in range(6)]
    bs.append(sum(a[:n])/10)
  bs.sort(); yd=[p-q for p,q in zip(b['years'],x['years'])]
  rows.append((sum(d)/10,bs[150],bs[2850],sum(v>0.05 for v in yd),sum(v<-0.05 for v in yd),(sum(yd)-max(yd)-min(yd))/8,x['name'],x['trades']-b['trades'],[round(v) for v in yd]))
print('名前 | 効き/年 | 90%の幅 | 良い年・悪い年 | 最大最小の年を除く平均 | 外すと増える売買 | 年ごと')
for r in sorted(rows,reverse=True): print(f"{r[6]} | {r[0]:+.1f} | {r[1]:+.1f}〜{r[2]:+.1f} | {r[3]}・{r[4]} | {r[5]:+.1f} | {r[7]:+d} | {r[8]}")
