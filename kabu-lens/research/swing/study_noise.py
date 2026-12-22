# 2つの試算の差が、偶然の範囲かどうか（12/22 夜）。study_combined を SEEDS=60 WHATIF=… で動かした出力を比べる
# 使い方: python3 -I study_noise.py <今の出力.json> <変えた出力.json>…（出力の1つ目の設定を「今」とする）
# ① 同じ順番どうしの年率の差（順番の運）　② 月ごとの差を6か月のかたまりで引き直した年率の差の90%の幅（たまたまその売買があった運）
import json,sys,random,math,statistics as st
def load(f):
  t=open(f).read(); return json.loads(t[t.index('[\n {'):])
runs=[x for f in sys.argv[1:] for x in load(f)]
base=runs[0]; names=['10年','前半','後半','直近']
print('PER',list(base['summary']['periods']))
P=[('10年','0000','9999'),('前半','0000','2020-12'),('後半','2021-01','2024-11'),('直近','2024-12','9999')]
for x in runs[1:]:
  print('■',x['name'])
  for j,(pn) in enumerate(base['summary']['periods']):
    d=[b-a for a,b in zip(base['seeds'][j],x['seeds'][j])]
    print(f"  {pn}: 今 {st.median(base['seeds'][j]):.1f} → {st.median(x['seeds'][j]):.1f}  同じ順番の差 平均 {st.mean(d):+.1f}pt（ばらつき {st.stdev(d):.1f}）良い順番 {sum(v>0 for v in d)}/{len(d)}")
  random.seed(1)
  for pn,lo,hi in P:
    ms=[m for m in sorted(base['monthlyLog']) if lo<=m<=hi]
    df=[x['monthlyLog'][m]-base['monthlyLog'][m] for m in ms]; n=len(df)
    if n<12: continue
    bs=[]
    for _ in range(4000):
      a=[]
      while len(a)<n:
        i=random.randrange(n); a+=[df[(i+k)%n] for k in range(6)]
      bs.append(sum(a[:n])/n*12*100)
    bs.sort()
    print(f"  月の引き直し {pn}（{n}か月）: 差 年{sum(df)/n*1200:+.1f}（対数%）90%の幅 {bs[200]:+.1f}〜{bs[3800]:+.1f} 良い割合 {sum(b>0 for b in bs)/40:.0f}%")
