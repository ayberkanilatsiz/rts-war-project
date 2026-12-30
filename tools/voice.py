"""Builds public/voice from src/data/voice-lines.json with Piper TTS plus a small robot effect chain.
Usage: python tools/voice.py <folder with piper .onnx voices>   (needs piper-tts, numpy, ffmpeg)"""
import json, os, subprocess, sys, wave, io
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from piper_tts import PiperVoice, SynthesisConfig
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); MODELS = sys.argv[1]; OUT = os.path.join(ROOT, 'public', 'voice')
# voice, pitch (resample factor), length scale before pitch, ring Hz, ring mix, comb ms, comb mix, crush bits, drive
CAST = {
    'commander': ('norman', 0.92, 0.93, 48, 0.13, 7.5, 0.22, 10, 1.6), 'announcer': ('kristin', 1.02, 1.08, 95, 0.1, 11, 0.26, 10, 1.2),
    'flea': ('mike', 1.32, 1.3, 110, 0.1, 4, 0.24, 9, 1.3), 'bolt': ('joe', 1.08, 0.95, 70, 0.3, 6, 0.38, 8, 1.6), 'sledge': ('john', 0.76, 0.86, 34, 0.18, 9, 0.26, 9, 2.0),
    'needle': ('bryce', 0.98, 1.02, 130, 0.14, 5, 0.42, 9, 1.2), 'fuse': ('mike', 1.14, 1.05, 80, 0.15, 6, 0.24, 9, 1.6), 'scorch': ('john', 0.9, 0.98, 55, 0.2, 8, 0.28, 8, 2.3),
    'spanner': ('joe', 1.2, 1.12, 90, 0.15, 5, 0.26, 9, 1.4), 'vehicle': ('bryce', 0.88, 0.92, 60, 0.18, 9, 0.28, 9, 2.0),
}
voices = {}
def voice(n):
    if n not in voices: voices[n] = PiperVoice.load(os.path.join(MODELS, n + '.onnx'))
    return voices[n]
def fx(x, sr, c):
    _, pitch, _, rh, rm, cm, cmix, bits, drive = c
    n = int(len(x) / pitch); x = np.interp(np.arange(n) * pitch, np.arange(len(x)), x)
    t = np.arange(n) / sr; x = x * (1 - rm) + x * np.sign(np.sin(2 * np.pi * rh * t)) * rm * 0.5 + x * np.sin(2 * np.pi * rh * t) * rm * 0.7
    d = max(1, int(sr * cm / 1000)); y = x.copy()
    for i in range(d, n, d): y[i:i + d] += cmix * y[i - d:i - d + min(d, n - i)]  # feedback comb, block-wise
    y = np.tanh(y / (np.abs(y).max() + 1e-9) * drive); q = 2 ** bits; y = np.round(y * q) / q
    idx = np.where(np.abs(y) > 0.02)[0]; y = y[max(0, idx[0] - 200): idx[-1] + int(sr * 0.05)] if len(idx) else y
    k = min(300, len(y) // 4); y[:k] *= np.linspace(0, 1, k); y[-k:] *= np.linspace(1, 0, k); return y
def one(job):
    who, name, text = job; c = CAST[who]; b = io.BytesIO(); v = voice(c[0])
    with wave.open(b, 'wb') as w: v.synthesize_wav(text, w, syn_config=SynthesisConfig(length_scale=c[2], noise_scale=0.75, noise_w_scale=0.85))
    b.seek(0)
    with wave.open(b) as w: sr = w.getframerate(); x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float64) / 32768
    y = (fx(x, sr, c) * 30000).astype(np.int16).tobytes(); p = os.path.join(OUT, who, name + '.mp3'); os.makedirs(os.path.dirname(p), exist_ok=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(sr), '-ac', '1', '-i', '-', '-af', 'highpass=f=110,equalizer=f=1900:t=q:w=1.1:g=4,equalizer=f=320:t=q:w=1:g=-2,loudnorm=I=-15:TP=-1.5:LRA=7', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '56k', p], input=y, check=True)
    return who, len(y) / 2 / sr
L = json.load(open(os.path.join(ROOT, 'src', 'data', 'voice-lines.json'))); jobs = []
for who in ('commander', 'announcer'): jobs += [(who, f'{k}-{i}', l[0]) for k, v in L[who].items() for i, l in enumerate(v)]
for who, cats in L['units'].items(): jobs += [(who, f'{k}-{i}', l[0]) for k, v in cats.items() for i, l in enumerate(v)]
for n in {c[0] for c in CAST.values()}: voice(n)
with ThreadPoolExecutor(4) as ex: r = list(ex.map(one, jobs))
print(len(r), 'lines,', round(sum(d for _, d in r)), 'seconds')
