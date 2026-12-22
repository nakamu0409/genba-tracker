# 自社株買いの「取得の始まりが発表から何日先か」で、翌朝の寄り→引けが変わるか（12/22 ウィルグループで気づいた案）
# 使い方: python3 -I kabu-lens/research/swing/study_bb_startlag.py kabu-lens/research
# buyback_pdfs.json（PDF の本文）の取得期間の始まりと、bb_detail.json の発表時刻（15:00以降）、wide.json の日足。寄りが終値×1.04 を超える日と値幅の無い日は買えない扱い。全体比ではない
import json,re,datetime,statistics as st,sys
R=sys.argv[1]
pdfs=json.load(open(R+'/buyback_pdfs.json'))
det=json.load(open(R+'/bb_detail.json'))
wide=json.load(open(R+'/wide.json'))
tm={}
for k,v in det.items():
  c,d,t=k.split('|'); tm[(c,d)]=t
def z(s): return s.translate(str.maketrans('０１２３４５６７８９','0123456789'))
out=[]
for k,v in pdfs.items():
  c,d=k.split('|'); t=tm.get((c,d))
  if not t or t<'15:00': continue
  tx=z(v.get('text','')); tx=re.sub(r'\s+','',tx)
  m=re.search(r'取得(?:期間|する期間)[^0-9]*?(20\d\d)年(\d{1,2})月(\d{1,2})日',tx)
  if not m: continue
  try: s=datetime.date(int(m[1]),int(m[2]),int(m[3]))
  except: continue
  lag=(s-datetime.date.fromisoformat(d)).days
  w=wide.get(c); 
  if not w: continue
  bars=[b for b in w['d'] if b[1]>0 and b[4]>0]
  idx={b[0]:i for i,b in enumerate(bars)}
  if d not in idx: continue
  i=idx[d]
  if i+1>=len(bars): continue
  pc=bars[i][4]; nb=bars[i+1]
  if nb[1]>pc*1.04 or nb[2]==nb[3]: continue
  out.append((lag,(nb[4]/nb[1]-1)*100,d))
print('n',len(out))
for lo,hi,lab in [(-99,3,'すぐ（3日以内）'),(4,14,'4〜14日後'),(15,45,'15〜45日後'),(46,999,'46日以上先')]:
  g=[r for l,r,_ in out if lo<=l<=hi]
  if g: print(lab,len(g),'平均',round(st.mean(g),2),'%','勝ち',round(sum(x>0 for x in g)/len(g)*100),'%')
print('期間', min(x[2] for x in out), max(x[2] for x in out))
