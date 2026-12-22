"""Render the loop offline. Usage: python render.py /path/to/samples /path/to/output
Requires numpy, scipy, soundfile and imageio-ffmpeg. The HTML build only
needs the finished MP3. Source recordings are listed in samples.json.
"""
from functools import lru_cache
from pathlib import Path
import sys, json
import numpy as np
import soundfile as sf
from scipy import signal as sig
from score import BPM, CHORDS, LEADS, EVOLUTION

root = Path(sys.argv[1])
out = Path(sys.argv[2])
out.mkdir(parents=True,exist_ok=True)
sr = 44100
u = 30/BPM
length = len(CHORDS)*12*u
N = round(length*sr)
R = np.random.default_rng(30011)
uniform = R.uniform
def rms(a): return np.sqrt(np.mean(a*a))
def db(a): return (20*np.log10(np.maximum(1.e-9,a))).round(2)
def cut(x, freq, kind='low', order=2):
    return sig.sosfilt(sig.butter(order,freq,btype=kind,fs=sr,output='sos').astype('f'),x,axis=0)
def smooth(x):
    a=np.clip(x,0,1)
    return a*a*(3-2*a)
def add(track,offset,y):
    i=round(offset*sr)%len(track)
    n=min(len(y),len(track)-i)
    track[i:i+n]+=y[:n]
    if n<len(y): track[:len(y)-n]+=y[n:]

# Keep the real instrument attacks and stereo microphone placement.
banks={}
for kind in ['piano','front','cello','violin','quiet','loud','pedal']:
    folder=kind if kind in ('piano','front') else 'strings' if kind in ('cello','violin') else 'organ'
    prefix='' if kind in ('piano','front') else kind+'_'
    banks[kind]={int(f.stem[len(prefix):]):f for f in (root/folder).glob(prefix+'*.wav') if f.stem[len(prefix):].isdigit()}
manifest=json.loads(Path(__file__).with_name('samples.json').read_text())
tuning={int(Path(k).stem):v['cents'] for k,v in manifest.items() if k.startswith('piano/')}

@lru_cache(maxsize=38)
def source(kind,key):
    x,rate=sf.read(banks[kind][key],dtype='float32',always_2d=True,frames=sr*8)
    assert rate==sr
    x=cut(x,24 if kind=='pedal' else 42,'high')
    if kind in ('piano','front'):
        x=x[:sr*5]
        x/=rms(x[:int(sr*.47)])
    else:
        x/=rms(x[sr:sr*4])
    return x

def sample(bus,kind,pitch,t,duration,level,pan=0,attack=.055,release=.24):
    if level<.001: return
    bank=banks[kind]
    key=min(sorted(bank),key=lambda k: abs(pitch-k))
    piano=kind in ('piano','front')
    cents=-.84*tuning[key]+uniform(-1.8,1.8) if piano else uniform(-2,2)
    scale=2**((pitch-key+cents*.01)/12)
    start={'cello':uniform(.55,1.25),'violin':uniform(1.4,1.95)}.get(kind,0)
    if not piano and kind not in ('violin','cello'):
        start=.035 if duration>1.05 else uniform(.24,.53)
    if piano: attack=.0015
    note=source(kind,key)
    n=min(int((duration+release)*sr),int((len(note)-start*sr-3)/scale))
    if n<1: return
    x=np.arange(n,dtype='f')*scale+start*sr
    i=x.astype('i')
    f=(x-i.astype('f'))[:,None]
    y=note[i]*(1-f)+note[i+1]*f
    a=np.arange(n,dtype='f')/sr
    env=smooth(a/attack)*smooth((n/sr-a)/release)
    if not piano:
        env*=.91+.09*np.sin(np.pi*a/(n/sr))
    y*=env[:,None]
    y*=np.array([1-pan,1+pan],dtype='f')*level
    add(bus,t,y)

def blank():return np.zeros((N,2),dtype='f')
piano,organ,ensemble,foundation,air,front=[blank() for _ in range(6)]
def key(n,t,l,dur=1.56,side=0):
    sample(piano,'piano',n,t+uniform(-.008,.009),dur,l*uniform(.94,1.05),side+np.clip((n-63)*.008,-.16,.16),release=.5)
def pipes(n,t,l,dur,side=0,reg=0):
    # Blend stopped flutes with the louder mixture as the swell box opens.
    sample(organ,'quiet',n,t-.036,dur,l,side,min(dur*.19,.16),min(.34,dur*.35))
    if reg>.015:
        sample(organ,'loud',n,t-.06,dur,l*reg,-side,min(dur*.24,.27),min(.4,dur*.35))
def strings(n,t,dur,level,side,low=False):
    sample(ensemble,'cello' if low else 'violin',n,t-.145+uniform(-.045,.04),dur+.03,level,side,min(.83,dur*.35),.72)
def pedal(n,t,k):
    sample(organ,'pedal',n,t-.026,3.59,.11+.26*k,0,.24,.56)
    # 16' foundation with the first five partials of a second wooden rank.
    a=np.arange(round(sr*4.48),dtype='f')/sr
    ph=2*np.pi*440*2**((n-69)/12)*a
    env=smooth(a/.57)*smooth((4.48-a)/.92)
    y=env*(np.sin(ph)+.34*np.sin(2*ph+.29)+.135*np.sin(3*ph+.8)+.045*np.sin(4*ph)+.017*np.sin(5*ph))
    y*=.33+.77*k
    add(foundation,t,y[:,None])

def clock(t,level,side):
    a=np.arange(round(sr*.107),dtype='f')/sr
    tone=(np.sin(2*np.pi*(1710+side*186)*a)*.77+np.sin(2*np.pi*2930*a)*.35)*np.exp(-a*125)
    y=(tone+cut(R.standard_normal(len(a),dtype='f'),[1700,6100],'band')*np.exp(-a*190))*smooth(a/.001)
    add(air,t,y[:,None]*level*np.array([1-.21*side,1+.21*side]))
for j,(ch,m,k) in enumerate(zip(CHORDS,LEADS,EVOLUTION)):
    t=j*12*u+.065
    bass,root5,inside,alto,third,pedalnote,descant=ch
    bright=max(0,(k-.30)/.7)
    pedal(bass,t,k)
    # The two halves of the piano figure share a high repeated note.
    basskey=bass+12
    key(basskey,t,.29+.21*k,2.89,-.11)
    key(inside,t+u*6,.15+.16*k,1.72,-.09)
    if k>.45: key(root5,t+.017,.14+.15*k,2.1,-.13)
    veil=j in (16,17,18,19,45,46,47)
    figure=[inside,pedalnote,alto,pedalnote,third,pedalnote,inside,pedalnote,third,pedalnote,alto,pedalnote]
    if j%4 in (1,2): figure[2],figure[8]=figure[8],figure[2]
    # A second player, close-miked and one octave higher, marks the passing
    # seconds. Even notes lean into the downbeat, the offbeats answer softly.
    upper=[inside, pedalnote, alto, pedalnote, third, pedalnote,
           alto, pedalnote, third, pedalnote, alto, pedalnote]
    if j%4 in (2,3): upper[2],upper[4]=upper[4],upper[2]
    for i,n in enumerate(upper):
        if veil and i not in (0,5,6):continue
        if j==47:continue
        level=(.100+.119*k)*[1,.88,.98,.74,.81,.85,1,.74,.92,.85,.90,.74][i]
        if any(a==i and b==n+12 for a,b in m):level*=.46
        sample(front,'front',n+12,t+u*i+uniform(.005,.016),.37 if i%2 else .53,
               level*uniform(.88,1.09),.14 if i%2 else -.23,release=.35)
    if j in (6,14,26,30,38): figure[9]=67
    for i,n in enumerate(figure):
        if (veil and i not in (1,3,7,9)) or (j==47 and i>6):continue
        l=(.136+.153*k)*[.93,.91,.89,.72,.75,.83,1,.94,.85,.69,.82,.89][i]
        if i==0 and inside==basskey: continue
        if any(when==i and pitch==n for when,pitch in m): continue
        key(n,t+i*u+.012,l,.84 if i%2 else 1.12,.07)
        if k>.54 and j<42:
            # Brighter second manual and a piano an octave up, moving in contrary motion.
            p=[alto,third,pedalnote,third,descant,pedalnote,third,alto,inside,alto,third,pedalnote][i]
            key(p+12,t+(i+.50)*u,(.032+.062*bright)*(.75 if i%2 else 1),.71,-.26)
            if i%2==0:pipes(p,t+i*u,.052+.09*bright,.39,.24,.12)
    for i in range(6):
        if not veil:clock(t+2*i*u,.083+k*.141,(-1)**i)
    # Relative registration and string order change across the six stanzas.
    pipes(root5,t,.18+.19*k,3.62,-.14,bright*.33)
    pipes(inside,t+.023,.12+.215*k,3.62,.16,bright*.5)
    pipes(third,t+.04,.105+.155*k,3.56,.09,bright*.5)
    if k>.25 and alto!=third:pipes(alto,t,.098+.133*k,3.64,-.14,bright*.4)
    if k>.50:pipes(root5+12,t,.17*bright,3.55,-.21,bright*.5)
    if j not in (0,16,47):
        strings(root5 if root5>=42 else root5+12,t,3.64,.146+.30*k,.19,True)
    if k>.23:
        strings(descant,t,3.64,.067+.22*k,-.24)
    if k>.4:
        strings(alto+12,t+.13,3.42,.16*k,.22)
    if k>.55:
        strings(inside,t,3.58,.28*k,-.21,True)
        strings(third+12,t+.24,3.39,.172*bright,-.12)
    if k>.70:
        strings(descant+12,t,3.48,.13*bright,-.29)
        pipes(pedalnote+12,t+.043,.15*bright,3.46,.26,.20)
    # Theme: piano attacks define the rhythm, the air column sustains each note.
    for q,(i,n) in enumerate(m):
        dur=((m[q+1][0] if q+1<len(m) else 12)-i)*u
        v=t+i*u+(.017 if i%6==0 else .007)
        strong=1 if i%6==0 else .84
        key(n,v,(.392+.24*k)*strong,min(2.19,dur+.56),.014)
        pipes(n,v,(.19+.334*k)*strong,dur*.93,.015,.08+bright*.51)
        if k>.4:
            pipes(n-12,v+.013,.239*k,dur*.93,.21,bright*.48)
        if k>.58 and n<77:
            key(n+12,v+.021,.198*bright*strong,dur+.34,-.15)
        if dur>.8 and k>.48: strings(n,v,dur,.20*k,.13)
        if k>.7 and dur>.65: pipes(n+12,v+.032,.118*bright,dur*.89,-.22,.15)
    if j%8==7:print('phrases',j+1,flush=True)
for name,track in [('front',front),('organ',organ),('piano',piano),('strings',ensemble),('air',air),('foundation',foundation)]:
    print(name,db(rms(track)),db(abs(track).max()))
    sf.write(out/(name+'.wav'),track,sr,subtype='FLOAT')
