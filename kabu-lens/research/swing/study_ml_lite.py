# 12/25：本番で「点数だけ付けて答え合わせする」軽いAI（直線）。発表日までの日足と種類だけで計算できる形。毎半年、それより前だけで学んで確かめ、最後に全部で学んだ係数を出す（kabu-lens.mjs の EVAI）
# 使い方：python3 -I study_ml_lite.py <make_ml_rows の出力>。株価そのもの（lp）は、分割で後から直された値が入り先が見えるので使わない
import json,sys,numpy as np,pandas as pd
from sklearn.linear_model import RidgeCV
d=pd.read_json(sys.argv[1],lines=True,dtype={'code':str}).sort_values('buy').reset_index(drop=True);d=d[d.gap<=d.lim].reset_index(drop=True);d['buy']=d.buy.astype(str).str[:10]
good=(d.score.fillna(0)+(d.pct.fillna(0)>=2)).clip(upper=2).astype(int)
d['g']=np.where(d.kind=='buyback','buyback_s'+good.astype(str),d.kind.replace({'k_divup':'kday_divup','k_buyback':'kday_buyback'}))
rule=d.g.isin(['buyback_s2','divup','order','split','kday_divup']).values;era=np.where(d.buy<'2022-07-01',0,np.where(d.buy<'2025-11-14',1,2));y=d.ex.clip(-8,8)
LIM={'r5':(-20,20),'r20':(-40,40),'dev25':(-25,25),'vol':(0,8),'lt':(17,24)};F=list(LIM);G=sorted(d.g.unique())
X=pd.concat([d[k].astype(float).clip(*LIM[k]).rename(k) for k in F]+[(d.g==g).astype(float).rename(g) for g in G],axis=1)
def fit(tr):
  mu,sd=X[tr].mean(),X[tr].std().replace(0,1);m=RidgeCV(np.logspace(1,5,9)).fit((X[tr]-mu)/sd,y[tr]);c=m.coef_/sd.values;return c,m.intercept_-float((c*mu.values).sum())
p=np.full(len(d),np.nan);hi=np.zeros(len(d),bool);cs=[f'{a}-{m}' for a in range(2019,2027) for m in('01-01','07-01')]+['2027-01-01']
for a,b in zip(cs,cs[1:]):
  tr=(d.buy<a).values;te=((d.buy>=a)&(d.buy<b)).values
  if te.sum():
    c,i=fit(tr);p[te]=X[te].values@c+i;hi[te]=p[te]>np.median(X[tr&rule].values@c+i)
for nm,s in(('決まりで買うもの',~np.isnan(p)&rule),('全部',~np.isnan(p))):
  e=d[s];ic=pd.Series(p[s]).corr(pd.Series(e.ex.values),method='spearman');h=hi[s]
  dd=pd.DataFrame({'b':e.buy.values,'v':np.where(h,1,-1)*e.ex.values}).groupby('b').v.mean()
  print(nm,s.sum(),'順位の当たり %+.3f t %+.1f'%(ic,ic*s.sum()**.5))
  for n,m in(('高い',h),('低い',~h)): print('  ',n,m.sum(),'%+.2f%%'%e.oc.values[m].mean(),'勝ち%.0f%%'%((e.oc.values[m]>0).mean()*100),'ばらつき%.2f'%e.oc.values[m].std(),[round(float(e.oc.values[m&(era[s]==k)].mean()),2) for k in range(3)])
c,i=fit(np.ones(len(d),bool));print(json.dumps({'b':round(i,4),'mid':round(float(np.median(X[rule].values@c+i)),4),'w':{k:[round(float(v),5),*LIM[k]] for k,v in zip(F,c)},'g':{k:round(float(v),4) for k,v in zip(G,c[len(F):])}},ensure_ascii=False))
