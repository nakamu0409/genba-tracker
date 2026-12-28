# 12/25：企業の行動をAI（機械学習）で点数づけし、今の決まりより良く選べるか。毎年、その年より前だけで学ぶ（先は見ない）
# 使い方：python3 -I study_ml_events.py <make_ml_rows の出力> [予想を書き出す先]
import os,sys,json,numpy as np,pandas as pd
from sklearn.linear_model import RidgeCV
from sklearn.ensemble import HistGradientBoostingRegressor,ExtraTreesRegressor
from sklearn.pipeline import make_pipeline
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler
d=pd.read_json(sys.argv[1],lines=True,dtype={'code':str}).sort_values('buy').reset_index(drop=True); d=d[d.gap<=d.lim].reset_index(drop=True)
d['buy']=d.buy.astype(str).str[:10]
F=['score','pct','days','up','r1','r5','r20','r60','dev25','fromHi','vol','lt','vr','clv','lp','hhmm','dow','gapDays','m1','m5','m20','n','multi']
K=pd.get_dummies(d.kind).astype(float); X=pd.concat([d[F].astype(float),K],axis=1); y=d.ex.clip(-8,8)
# SHUF=<数>：答えを同じ半年の中でまぜる（でたらめでも当たるなら、先を見ている）。NOF=pct,days：その特徴を使わない
if os.environ.get('SHUF'): y=y.groupby(d.buy.str[:7]).transform(lambda v:v.sample(frac=1,random_state=int(os.environ['SHUF'])).values)
if os.environ.get('NOF'): X=X.drop(columns=os.environ['NOF'].split(','))
d['good']=d.score.fillna(0)+(d.pct.fillna(0)>=2)
d['rule']=((d.kind=='buyback')&(d.good>=2))|d.kind.isin(['divup','order','split','k_divup'])
g=d.kind.where(d.kind!='buyback','bb'+(d.good.clip(upper=2)).astype(int).astype(str)); M={'今の決まり':[], '直線':[], '木':[], '木の森':[]}
P={k:np.full(len(d),np.nan) for k in M}
cuts=[f'{y}-{m}' for y in range(2019,2027) for m in ('01-01','07-01')]+['2027-01-01']
for a,b in zip(cuts,cuts[1:]):
  tr=(d.buy<a).values; te=((d.buy>=a)&(d.buy<b)).values
  if te.sum()==0: continue
  mu=y[tr].groupby(g[tr]).mean(); P['今の決まり'][te]=g[te].map(mu).fillna(0)
  P['直線'][te]=make_pipeline(SimpleImputer(add_indicator=True),StandardScaler(),RidgeCV(np.logspace(1,5,9))).fit(X[tr],y[tr]).predict(X[te])
  P['木'][te]=np.mean([HistGradientBoostingRegressor(max_depth=3,learning_rate=.03,max_iter=120,min_samples_leaf=60,l2_regularization=20,random_state=s,max_features=.4).fit(X[tr],y[tr]).predict(X[te]) for s in range(4)],0)
  P['木の森'][te]=ExtraTreesRegressor(200,min_samples_leaf=25,max_features=.4,n_jobs=1,random_state=0).fit(X[tr].fillna(-99),y[tr]).predict(X[te].fillna(-99))
P['3つの平均']=sum(P[k] for k in('直線','木','木の森'))/3
def t(v,days):
  s=pd.Series(v).groupby(days).mean(); return s.mean()/s.std()*len(s)**.5
ok=~np.isnan(P['直線']); era=np.where(d.buy<'2022-07-01',0,np.where(d.buy<'2025-11-14',1,2))
for nm,sel in (('決まりで買うもの',ok&d.rule.values),('自社株買い2つ以上だけ',ok&((d.kind=='buyback')&(d.good>=2)).values),('全部（見送り・決算の日の自社株買いも）',ok)):
  e=d[sel]; print(f'■ {nm} {len(e)}回 平均 {e.oc.mean():+.2f}% 1306比 {e.ex.mean():+.2f}%')
  for k,p in P.items():
    p=p[sel]; r=pd.Series(p).rank(pct=True,method='first').values; ic=pd.Series(p).corr(pd.Series(e.ex.values),method='spearman'); hi=r>2/3; lo=r<=1/3
    z=np.r_[e.ex.values[hi],-e.ex.values[lo]]; 
    print(f"  {k:8s} 順位の当たり {ic:+.3f}(t {ic*len(e)**.5:+.1f}) 上1/3 {e.oc.values[hi].mean():+.2f} 真ん中 {e.oc.values[~hi&~lo].mean():+.2f} 下1/3 {e.oc.values[lo].mean():+.2f}  差(1306比) "+'／'.join(f"{e.ex.values[hi&(era[sel]==q)].mean()-e.ex.values[lo&(era[sel]==q)].mean():+.2f}" for q in(0,1,2)))
# 書き出し：それより前の、決まりで買うもの600回の予想の中で何番目か（0〜1）。その日までに分かる数だけ
if len(sys.argv)>2:
  o={};past=[];v=P['3つの平均']
  for dt,ix in d[ok].groupby('buy').groups.items():
    if len(past)>=100:
      q=np.array(past[-600:])
      for i in ix: o[f"{d.code[i]}|{str(d.date[i])[:10]}|{d.kind[i]}"]=round(float((q<v[i]).mean()),3)
    past+=[v[i] for i in ix if d.rule[i]]
  json.dump(o,open(sys.argv[2],'w'))
  k=[o.get(f"{c}|{str(a)[:10]}|{b}") for c,a,b in zip(d.code,d.date,d.kind)]; e=d.assign(q=pd.Series(k,dtype=float))[d.rule]; e=e[e.q.notna()]
  print('■ その日までの順位で分ける（決まりで買うもの）')
  for a,b in((0,.2),(.2,.4),(.4,.6),(.6,.8),(.8,1.01)):
    z=e[(e.q>=a)&(e.q<b)]; print(f"  {a:.1f}〜 {len(z)}回 {z.oc.mean():+.2f}% 勝ち{(z.oc>0).mean()*100:.0f}% t(日ごと) {t(z.oc.values,z.buy.values):+.1f}  年ごと "+' '.join(f"{v:+.1f}" for v in z.groupby(z.buy.str[:4]).oc.mean()))
