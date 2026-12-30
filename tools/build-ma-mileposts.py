# Build 138: turns MassDOT's MILEPOSTS_PT shapefile (.dbf, EPSG:26986) into mm/MA-I.json and mm/MA-R.json.
# Run: python3 tools/build-ma-mileposts.py <unzipped folder>/MILEPOSTS_PT.dbf mm   (no packages needed)
import struct,sys,math,collections,json
# Lambert Conformal Conic 2SP inverse (Snyder), GRS80, MA Mainland (EPSG:26986)
a=6378137.0; f=1/298.257222101; e=math.sqrt(2*f-f*f)
r=math.radians; p1,p2,p0,l0=r(41.71666666666667),r(42.68333333333333),r(41.0),r(-71.5); FE,FN=200000.0,750000.0
m=lambda p: math.cos(p)/math.sqrt(1-(e*math.sin(p))**2)
t=lambda p: math.tan(math.pi/4-p/2)/((1-e*math.sin(p))/(1+e*math.sin(p)))**(e/2)
n=(math.log(m(p1))-math.log(m(p2)))/(math.log(t(p1))-math.log(t(p2))); F=m(p1)/(n*t(p1)**n); rho0=a*F*t(p0)**n
def inv(x,y):
    dx=x-FE; dy=rho0-(y-FN); rho=math.copysign(math.hypot(dx,dy),n); tt=(rho/(a*F))**(1/n); th=math.atan2(dx,dy)
    lat=math.pi/2-2*math.atan(tt)
    for _ in range(10): lat=math.pi/2-2*math.atan(tt*((1-e*math.sin(lat))/(1+e*math.sin(lat)))**(e/2))
    return math.degrees(lat), math.degrees(th/n+l0)
def rows(path):
    fh=open(path,'rb'); h=fh.read(32); N,hl,rl=struct.unpack('<IHH',h[4:12]); fields=[]
    while True:
        d=fh.read(32)
        if d[0]==0x0d: break
        fields.append((d[:11].split(b'\0')[0].decode(),d[16]))
    fh.seek(hl)
    for i in range(N):
        rr=fh.read(rl); o=1; out={}
        if rr[0:1]==b'*': continue
        for name,ln in fields: out[name]=rr[o:o+ln].decode('latin1').strip(); o+=ln
        yield out
import collections,json
src,out=sys.argv[1],sys.argv[2]
pts=collections.defaultdict(list)
for o in rows(src):
    rid,d=o['ROUTE_ID'].rsplit(' ',1); mp=round(float(o['MILE_POINT']),1)
    pts[(rid,d)].append((mp,float(o['GPS_X']),float(o['GPS_Y'])))
def label(rid):
    base=rid.split('-')[0]
    if base.startswith('I'): return 'I-'+base[1:]
    if base.startswith('US'): return 'US '+base[2:]
    return 'Route '+base[2:]
def step_ok(rid,mp):
    s=5 if rid.startswith('I') else 2   # Interstates every 0.2 mile, US and state routes every 0.5 mile
    return abs(mp*s-round(mp*s))<1e-6
res={'I':collections.defaultdict(list),'R':collections.defaultdict(list)}
kept=collections.Counter()
for rid in sorted({k[0] for k in pts}):
    dirs=[d for d in ('NB','EB','SB','WB') if (rid,d) in pts]
    lab=label(rid); bucket=res['I' if rid.startswith('I') else 'R']
    have=[]  # (mile,x,y) kept for this label
    for d in dirs:
        for mp,x,y in sorted(pts[(rid,d)]):
            if not step_ok(rid,mp): continue
            # skip if this route already has this mile point (other direction) within 1.5 km
            if any(h[0]==mp and math.hypot(h[1]-x,h[2]-y)<1500 for h in have if abs(h[0]-mp)<0.01): continue
            have.append((mp,x,y))
    for mp,x,y in sorted(have):
        la,lo=inv(x,y); bucket[lab]+= [round(la,5),round(lo,5),(int(mp) if mp==int(mp) else mp)]
        kept['I' if rid.startswith('I') else ('US' if rid.startswith('US') else 'SR')]+=1
for k,v in res.items():
    o={'src':'MassDOT MILEPOSTS_PT (Sept 2022), Massachusetts Department of Transportation','fmt':'r: {road: [lat, lng, mile, ...]}','r':dict(sorted(v.items(),key=lambda kv:(kv[0].split()[0],int(''.join(c for c in kv[0].split('-')[-1].split()[-1] if c.isdigit()) or 0),kv[0])))}
    s=json.dumps(o,separators=(',',':'))
    open(f'{out}/MA-{k}.json','w').write(s); print(k,len(s),len(v),'roads')
print(kept, sum(kept.values()))
