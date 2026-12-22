"""Mix the six stems, print the stereo master and encode an offline game loop."""
from pathlib import Path
import sys, subprocess
import numpy as np
import soundfile as sf
from scipy import signal as sig,ndimage as nd
import imageio_ffmpeg
from score import BPM, CHORDS, EVOLUTION

D=Path(sys.argv[1])
sr=44100
N=round(len(CHORDS)*360/BPM*sr)
R=np.random.default_rng(9193)
def rms(a):return np.sqrt(np.mean(a*a))
def db(a):return (20*np.log10(np.maximum(1.e-9,a))).round(2)
def cut(x, freq, kind='low', order=2):
    # Run filters with the previous bar as pre-roll to preserve the loop.
    sos=sig.butter(order,freq,btype=kind,fs=sr,output='sos').astype('f')
    pre=min(len(x),sr)
    return sig.sosfilt(sos,np.concatenate((x[-pre:],x)),axis=0)[pre:]
def load(name,high,low,spread=1):
    x,rate=sf.read(D/(name+'.wav'),dtype='float32')
    assert rate==sr and len(x)==N
    x=cut(cut(x,high,'high'),low)
    return x*spread+x.mean(axis=1,keepdims=True)*(1-spread)
expression=np.interp(np.arange(N,dtype='f')/(sr*3.75),np.arange(48)+.36,EVOLUTION,period=48).astype('f')[:,None]
p=load('piano',80,8000,1.22)*1.04
p+=cut(p,1150,'high')*.71
front=load('front',190,9200,1.04)*1.34
p+=front
o=load('organ',52,5100,1.08)*(.42+.55*expression)
s=load('strings',104,7600,1.2)*(.86+.33*expression)
a=load('air',440,6800)*2.7
bass=load('foundation',27,440,.4)*(.51+.73*expression)
# Reflections of a tall nave followed by diffuse tails. Higher frequencies
# die away first. Fold the reverberation from the last bar into the first.
def ir():
    n=int(sr*6.4)
    t=np.arange(n)/sr
    a=np.minimum(1,np.maximum(0,(t-.048)/.095))
    f=np.zeros(n)
    for lo,hi,rt,w in [(80,550,6.85,.50),(550,2050,5.84,.68),(2050,9900,3.52,.84)]:
        g=cut(R.standard_normal(n,dtype='f'),[lo,hi],'band')
        f+=g*a*np.exp(-6.91*t/rt)*w
    f/=np.sqrt(np.sum(f*f))
    for i,d in enumerate([.028,.043,.053,.067,.079,.12,.155,.19,.247]):
        f[int(sr*(d+R.uniform(-.003,.003)))]+=(-1)**i*.32/(1+.29*i)
    return f.astype('f')
def space(x):
    v=np.zeros_like(x)
    for i in range(2):
        y=sig.oaconvolve(x[:,i]*.74+x[:,1-i]*.34,ir())
        v[:,i]=y[:N]
        v[:len(y)-N,i]+=y[N:]
    return v
feed=cut(p*.52+o*.70+s*.67+a*.46,140,'high')
wet=space(feed)
print('p/o/s/b/verb',*[db(rms(x)) for x in [p,o,s,bass,wet]])
main=p+o+s+bass+a+wet
# Linked stereo bus compression. 5 ms look-ahead controls peaks and leaves
# the piano's hammer transient intact even during the full-organ passage.
r=np.sqrt(np.mean(main.reshape(-1,441,2)**2,axis=(1,2)))
g=nd.gaussian_filter1d(r,21,mode='wrap')
target=.115
gain=target/(np.maximum(.82,g)**.54)
peak=np.max(np.abs(main.reshape(-1,441,2)),axis=(1,2))*gain
gain/=nd.gaussian_filter1d(np.maximum(1,nd.maximum_filter1d(peak,9,mode='wrap')/.86),1.4,mode='wrap')
env=np.interp(np.arange(N,dtype='f')/441,np.arange(len(gain))+.5,gain,period=len(gain)).astype('f')
main*=env[:,None]
main=np.tanh(main*1.08)*.95
print('mix RMS',db(rms(main)),'peak',db(np.max(abs(main))),'seam',abs(main[0]-main[-1]),'stereo',np.corrcoef(main.T)[0,1])
print('10 second means',db(np.sqrt(np.mean(main.reshape(-1,sr*10,2)**2,axis=(1,2)))))
sf.write(D/'afterlight.wav',main,sr,subtype='PCM_24')
# A short overlap on both sides keeps MP3 frame padding outside loop points.
guard=sr//4
sf.write(D/'loop.wav',np.vstack((main[-guard:],main,main[:guard])),sr,subtype='PCM_24')
for tag in ['afterlight','loop']:
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(),'-loglevel','error','-y','-i',str(D/(tag+'.wav')),'-c:a','libmp3lame','-b:a','192k','-metadata','title=余晖 · Afterlight','-metadata','album=视界之外',str(D/(tag+'.mp3'))],check=True)
