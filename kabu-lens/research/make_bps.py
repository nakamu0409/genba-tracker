# 会社ごとの1株純資産（bps.json。study_combined の VAL=1 が使う）を fin5.json から作る（12/28）
#   分割は、株価と同じ「今の株数」にそろえる。fin5 はほとんどの会社ですでにそろっている（確かめた101社のうち97社）。
#   年度どうしで株数が急に変わる会社は分割の倍で直し、最後の年度より後に分割した会社は株探の今の PBR と比べて決める。合わない会社は入れない
# 使い方: python3 kabu-lens/research/make_bps.py
import json,re
import os,subprocess
from concurrent.futures import ThreadPoolExecutor
R=os.path.dirname(os.path.abspath(__file__))+'/'
fin=json.load(open(R+'fin5.json'));sd=json.load(open(R+'split_detail.json'))
sp={}
for f in ['irevents.json','irevents2.json']:
    for c,l in json.load(open(R+f)).items():
        for r in l or []:
            if '株式分割' in r['title'] and not re.search('結果|延期|中止|訂正',r['title']):
                sp.setdefault(c,{});v=(sd.get(f"{c}|{r['date']}|{r['time']}") or {}).get('ratio')
                if sp[c].get(r['date']) is None: sp[c][r['date']]=v
KN=[1.1,1.2,1.5,2,2.5,3,4,5,6,8,10,20,25,30,50,100]
amb=[];out={};jump=0;odd=[]
for c,o in fin.items():
    ys=[y for y in sorted(o) if (o[y].get('BPS') or 0)>0 and (o[y].get('株主資本') or 0)>0]
    if not ys: continue
    f=1.0;B={ys[-1]:o[ys[-1]]['BPS']}
    sh=lambda y:o[y]['株主資本']/o[y]['BPS']
    for a,b in zip(ys[-2::-1],ys[:0:-1]):
        r=sh(b)/sh(a)
        if r>1.4 or r<1/1.4:
            q=min(KN[2:],key=lambda k:abs((r if r>1 else 1/r)/k-1));z=(r if r>1 else 1/r)/q
            known=[d for d in sp.get(c,{}) if f"{int(a[:4])-1}"<=d[:4]<=str(int(b[:4])+1)]
            if .85<z<1.18 and known and r>1: f*=q;jump+=1
            else: odd.append((c,a,b,round(r,2),known[:2]))
        B[a]=o[a]['BPS']/f
    out[c]={y:round(v,4) for y,v in B.items()}
    last=ys[-1]
    late=[d for d in sp.get(c,{}) if d>=f"{int(last[:4])-(int(last[5:])<=3)}-{(int(last[5:])-3-1)%12+1:02d}"]
    if late: amb.append((c,last,late))
print('会社',len(out),'分割で直した所',jump,'増資などで変わった所',len(odd),odd[:12]);print('最後の年度より後の分割で、確かめる会社',len(amb),amb[:8])
A=[a[0] for a in amb];B=out
def g(c):
    h=subprocess.run(['curl','-s','-m','20','-A','Mozilla/5.0',f'https://kabutan.jp/stock/?code={c}'],capture_output=True).stdout.decode('utf8','ignore')
    p=re.search(r'class="kabuka">([\d,.]+)円',h);i=h.find('id="stockinfo_i3"');t=re.findall(r'<td>\s*([\d,.]+|－)<span',h[i:i+900])
    return c,(float(p[1].replace(',','')) if p else None),t
with ThreadPoolExecutor(3) as ex: G=list(ex.map(g,A))
ok=0;div=[];null=[]
for c,p,t in G:
    try: b=p/float(t[1].replace(',',''))
    except Exception: null.append((c,p,t));del B[c];continue
    ys=sorted(B[c]);r=B[c][ys[-1]]/b
    k=min([1,1.5,2,3,4,5,10,20],key=lambda x:abs(r/x-1))
    if not .6<r<1.5 and abs(r/k-1)>=.12: null.append((c,round(r,2)));del B[c];continue
    if k>1 and abs(r/k-1)<.12:
        for y in ys: B[c][y]/=k
        div.append((c,k,round(r,2)))
    else: ok+=1
json.dump(B,open(R+'bps.json','w'));print('そのまま',ok,'割った',len(div),div[:15],'不明で外す',len(null),null[:8])
