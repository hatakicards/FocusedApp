import sys, soundfile as sf
from kokoro_onnx import Kokoro
k = Kokoro(sys.argv[1]+"/kokoro-v1.0.onnx", sys.argv[1]+"/voices-v1.0.bin")
text = open(sys.argv[2]).read().strip()
for v in sys.argv[4].split(","):
    s, sr = k.create(text, voice=v, speed=float(sys.argv[3]), lang="en-us")
    sf.write(f"voice_{v}.wav", s, sr); print(v, len(s)/sr)
