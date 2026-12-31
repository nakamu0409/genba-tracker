# 急騰した株を持ち続けたらどうなったか（12/31）。使い方: python3 study_surge_hold_np.py <bars.npz（study_theme_np.py と同じもの）>
import numpy as np,warnings;warnings.filterwarnings('ignore')
Z=np.load(__import__('sys').argv[1]);O,H,L,C,V=Z['A'];D=Z['D'];K=list(Z['C']);B=Z['B'][:,3];T,N=C.shape
tv=C*V;tv20=np.full_like(C,np.nan)
for t in range(20,T): tv20[t]=np.nanmean(tv[t-20:t],0)
def per(d): return '17-22/6' if d<'2022-07' else '22/7-25' if d<'2025-07' else '直近'
def show(name,ev):
    print('\n==',name,'件数',len(ev))
    for h in(5,20,60,120,245):
        for lab,sel in [('全部',ev)]+([(p,[e for e in ev if per(D[e[0]])==p]) for p in('17-22/6','22/7-25','直近')] if h in(20,60,120) else []):
            r=[];x=[];dd=[];mx=[]
            for t,i in sel:
                if t+1+h>=T or not np.isfinite(O[t+1,i]): continue
                c=C[t+1:t+2+h,i];ok=c[np.isfinite(c)]
                if len(ok)<h*.8: continue
                g=ok[-1]/O[t+1,i]-1;r.append(g);x.append(g-(B[t+1+h]/B[t+1]-1));dd.append(np.nanmin(ok)/O[t+1,i]-1);mx.append(np.nanmax(ok)/O[t+1,i]-1)
            if len(r)<8: print(f'{h}日 {lab} n={len(r)}');continue
            r=np.array(r);print(f'{h}日 {lab} n={len(r)} 平均{r.mean()*100:.1f} 真ん中{np.median(r)*100:.1f} 上{(r>0).mean()*100:.0f}% 市場差{np.mean(x)*100:.1f} 途中の底(真ん中){np.median(dd)*100:.0f} 途中の天井(真ん中){np.median(mx)*100:.0f} 2倍{(r>=1).mean()*100:.0f}% 半値{(r<=-.5).mean()*100:.0f}%')
def events(lo,hi,mintv=3e8,near=.0,gap=60):
    ev=[];last={}
    for t in range(41,T-1):
        g=C[t]/C[t-20]-1;hh=np.nanmax(H[max(0,t-245):t+1],0)
        for i in np.where((g>=lo)&(g<hi)&(np.nanmean(tv[t-4:t+1],0)>=mintv)&(C[t]>=near*hh))[0]:
            if t-last.get(i,-999)>=gap: ev.append((t,i));last[i]=t
    return ev
a=events(1.0,99);show('20日で2倍以上（最初の日）',a)
show('20日で+50〜100%',events(.5,1.0))
b=events(1.5,99);show('20日で+150%以上',b)
# 山からの経過：2倍になった株がその後250日で高値更新するか、底まで
ev=[e for e in a if e[0]+245<T];pk=[];
for t,i in ev:
    c=C[t:t+246,i];p=np.nanargmax(c);pk.append((p,np.nanmin(c[p:])/c[p]-1,C[t+245,i]/np.nanmax(c)-1))
pk=np.array(pk);print('\n天井までの日数 真ん中',np.nanmedian(pk[:,0]),'20日以内に天井',(pk[:,0]<=20).mean(),'天井から250日目',np.nanmedian(pk[:,2]))
# 売り方：線割れで売る（2倍になった翌朝買った/持っている前提）
def trail(ev,f,maxh=245):
    r=[]
    for t,i in ev:
        e=O[t+1,i];pk=0;x=None
        for s in range(t+1,min(T-1,t+1+maxh)):
            if not np.isfinite(C[s,i]): continue
            pk=max(pk,C[s,i])
            if f(s,i,pk): x=O[s+1,i] if np.isfinite(O[s+1,i]) else C[s,i];break
        if x is None:
            if t+1+maxh>=T: continue
            x=C[t+maxh,i]
        r.append(x/e-1)
    r=np.array(r);r=r[np.isfinite(r)];return f'n={len(r)} 平均{r.mean()*100:.1f} 真ん中{np.median(r)*100:.1f} 上{(r>0).mean()*100:.0f}% 10%以上{(r>=.1).mean()*100:.0f}% 最大{r.max()*100:.0f}'
for nm,f in [('高値(終値)から-10%で売る',lambda s,i,p:C[s,i]<=.9*p),('-15%',lambda s,i,p:C[s,i]<=.85*p),('-20%',lambda s,i,p:C[s,i]<=.8*p),('5日線割れ',lambda s,i,p:C[s,i]<np.nanmean(C[s-4:s+1,i])),('25日線割れ',lambda s,i,p:C[s,i]<np.nanmean(C[s-24:s+1,i]))]: print(nm,trail(ev,f))
# 押し目：2倍後、高値から-30%になった翌朝に買う
q=[]
for t,i in a:
    p=C[t,i]
    for s in range(t+1,min(t+120,T-1)):
        if not np.isfinite(C[s,i]):continue
        p=max(p,C[s,i])
        if C[s,i]<=.7*p: q.append((s,i));break
show('2倍になった後、高値から-30%の所で買う',q)
sec='3858 4498 4493 3692 4704 2326 4398 4417 3042 4475 3040 3836 4726'.split()
print('\n== セキュリティ株の過去の急騰（20日+50%以上）');
for t,i in events(.5,99,1e8):
    if K[i] in sec:
        o=O[t+1,i];g=lambda h:f'{(C[t+h,i]/o-1)*100:.0f}' if t+h<T else '-';print(K[i],D[t],f'+{(C[t,i]/C[t-20,i]-1)*100:.0f}% 翌寄り{o:.0f} → 20日{g(20)} 60日{g(60)} 120日{g(120)} 245日{g(245)}')
