import soundfile as sf, numpy as np, json
a, sr = sf.read("voice_am_michael.wav")
# speech segments (start,end) from silencedetect at -35dB
segs=[(0,1.151),(1.590,2.8445),(3.402,6.965),(7.517,9.337),(9.485,11.396),(12.048,15.119),(15.760,16.696),(16.856,17.743),(18.304,20.767)]
gaps=[0.60,0.45,0.62,0.15,0.50,0.45,0.17,0.32]  # total silence between segments
pad_in, pad_out = 0.03, 0.06
out=[np.zeros(int(0.15*sr))]; t=0.15; times=[]
for i,(s,e) in enumerate(segs):
    s2=max(0,s-pad_in); e2=min(len(a)/sr,e+pad_out)
    chunk=a[int(s2*sr):int(e2*sr)]
    times.append((round(t+(s-s2),3), round(t+(s-s2)+(e-s),3)))
    out.append(chunk); t+=len(chunk)/sr
    if i<len(gaps):
        g=max(0,gaps[i]-pad_in-pad_out); out.append(np.zeros(int(g*sr))); t+=g
out.append(np.zeros(int(1.0*sr)))
y=np.concatenate(out); sf.write("voice_raw.wav",y,sr)
json.dump(times,open("times.json","w")); print(times, len(y)/sr)
