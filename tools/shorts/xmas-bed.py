# Offline render of the Christmas Village music theme (game/src/audio/themes.ts `christmas`) as a
# music bed for Shorts: same notes, tempo and layers as the in-game step sequencer (toy-piano
# triangle lead, springy sine bass, kick/snare/hat, sleigh-bell jingles, music-box bell, chord
# accents). The game plays it live through Web Audio; screenshots carry no sound, so the edit
# needs a file.
#   python3 tools/shorts/xmas-bed.py out.wav [seconds]
import sys
import numpy as np
import soundfile as sf

SR = 48000
out = sys.argv[1]
secs = float(sys.argv[2]) if len(sys.argv) > 2 else 40.0
n = None
BPM, STEPS, ROOT = 132, 32, 293.66
LEAD = [12, n, 9, 7, 9, n, 12, n, 14, n, 12, 9, 7, n, n, n, 5, n, 4, 5, 7, n, 9, n, 7, n, 4, 2, 0, n, n, n]
BASS = [-12, n, n, n, -5, n, n, n, -15, n, n, n, -8, n, n, n, -19, n, n, n, -12, n, n, n, -17, n, n, n, -10, n, -8, n]
KICK, SNARE, HAT = [0, 8, 16, 24], [4, 12, 20, 28], [6, 14, 22, 30]
JINGLE = list(range(0, 32, 2))
BELL = [n, n, n, n, n, n, 24, n, n, n, n, n, n, n, 21, n, n, n, n, n, n, n, 19, n, n, n, n, n, n, n, 24, n]
ACCENT = ([0, 16], [0, 4, 7])

step = 60 / BPM / 4
total = int(secs * SR)
mix = np.zeros(total + SR * 2)
rng = np.random.default_rng(7)
hz = lambda semi: ROOT * 2 ** (semi / 12)


def add(at, sig):
    i = int(at * SR)
    mix[i:i + len(sig)] += sig[: max(0, len(mix) - i)]


def env(dur, decay, attack=0.004):
    t = np.arange(int(dur * SR)) / SR
    return np.minimum(1, t / attack) * np.exp(-t / decay), t


def tri(f, t):
    return 2 * np.abs(2 * ((t * f) % 1) - 1) - 1


def lead(f):
    e, t = env(0.9, 0.3)
    return 0.15 * e * (tri(f, t) + 0.25 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.08))


def bass(f):
    e, t = env(0.45, 0.22)
    bend = f * (1 + 0.06 * np.exp(-t / 0.05))  # springy "boing": starts a touch sharp
    return 0.3 * e * np.sin(2 * np.pi * np.cumsum(bend) / SR)


def kick():
    e, t = env(0.3, 0.09, 0.001)
    f = 50 + 90 * np.exp(-t / 0.03)
    return 0.5 * e * np.sin(2 * np.pi * np.cumsum(f) / SR)


def noise(dur, decay, lvl, hp=0.0):
    e, t = env(dur, decay, 0.001)
    x = rng.standard_normal(len(t))
    if hp:
        x = x - np.convolve(x, np.ones(int(hp)) / hp, mode='same')
    return lvl * e * x


def jingle():
    # A shake: three tiny metallic bells a few ms apart (inharmonic partials, fast decay).
    sig = np.zeros(int(0.25 * SR))
    for k in range(3):
        e, t = env(0.18, 0.045, 0.001)
        f0 = 3200 + rng.uniform(-300, 600)
        b = sum(np.sin(2 * np.pi * f0 * r * t) / (j + 1) for j, r in enumerate([1, 1.47, 2.09, 2.56]))
        b += 0.6 * rng.standard_normal(len(t)) * np.exp(-t / 0.012)
        o = int(k * 0.011 * SR)
        sig[o:o + len(b)] += 0.03 * e * b
    return sig


def bell(f):
    e, t = env(1.4, 0.6, 0.002)
    return 0.07 * e * (np.sin(2 * np.pi * f * t) + 0.4 * np.sin(2 * np.pi * 2.76 * f * t) * np.exp(-t / 0.2))


def accent(chord):
    e, t = env(0.9, 0.5, 0.01)
    saw = lambda f: 2 * ((t * f) % 1) - 1
    return 0.03 * e * sum(saw(hz(c)) for c in chord)


i = 0
while i * step < secs:
    s = i % STEPS
    at = i * step
    if LEAD[s] is not None:
        add(at, lead(hz(LEAD[s])))
    if BASS[s] is not None:
        add(at, bass(hz(BASS[s])))
    if s in KICK:
        add(at, kick())
    if s in SNARE:
        add(at, noise(0.2, 0.06, 0.06, hp=3))
    if s in HAT:
        add(at, noise(0.06, 0.015, 0.03, hp=2))
    if s in JINGLE:
        add(at + rng.uniform(0, 0.008), jingle())
    if BELL[s] is not None:
        add(at, bell(hz(BELL[s])))
    if s in ACCENT[0]:
        add(at, accent(ACCENT[1]))
    i += 1
y = mix[:total]
fade = int(1.0 * SR)
y[-fade:] *= np.linspace(1, 0, fade)
y = y / (np.max(np.abs(y)) + 1e-9) * 0.8
sf.write(out, np.stack([y, y], 1), SR)
print('wrote', out, f'{secs:.1f}s')
