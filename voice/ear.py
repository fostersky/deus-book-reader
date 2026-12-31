"""Teaches the small network that hears which sound is being made (alone/ear.js, which works out the same numbers).

    node voice/ear.mjs sentences.json out/ear && python3 voice/ear.py out/ear alone/ear.bin

Learns from speech whose times are known, and then says how far off the beginnings of words are in speech that it has not
heard before. Needs Python with numpy and torch. What ships was taught twice: after this, sixty passages by the light
voices joined in, with the times that the first round had found in them; that made no difference that can be measured.
"""
import glob, json, sys
import numpy as np, torch, torch.nn as nn

RATE, HOP, WINDOW, SIZE, BANDS, SIDE = 24000, 240, 600, 1024, 24, 4
SOUNDS = list('_iɪɛæɑɔʊuʌɜAIOWYpbtdkɡʧʤfvθðszʃʒhmnŋlɹwj')
SAME = {'ᵻ': 'ɪ', 'ɐ': 'ʌ', 'ə': 'ʌ', 'ᵊ': 'ʌ', 'ɒ': 'ɑ', 'ɚ': 'ɜ', 'Q': 'O', 'ɾ': 'd', 'T': 'd', 'a': 'æ', 'o': 'ɔ', 'e': 'ɛ', 'r': 'ɹ', 'g': 'ɡ', 'x': 'k', 'ʔ': 't', 'ɬ': 'l'}
number = lambda s: SOUNDS.index(SAME.get(s, s)) if SAME.get(s, s) in SOUNDS else -1
LASTS = np.array([20 if s == '_' else 9 if s in 'iɑɔuɜAIOWYæ' else 6.5 if s in 'ɪɛʊʌszʃʧmnŋl' else 5.5 for s in SOUNDS]); LEAN = 0.35
torch.manual_seed(3); rng = np.random.default_rng(3)

mel = lambda f: 1127 * np.log1p(f / 700)
edges, at = np.linspace(mel(80), mel(7600), BANDS + 2), mel(np.arange(SIZE // 2 + 1) * RATE / SIZE)
BANK = np.stack([np.clip(np.minimum((at - a) / (b - a), (c - at) / (c - b)), 0, None) for a, b, c in zip(edges, edges[1:], edges[2:])]); SHAPE = np.hanning(WINDOW + 1)[:WINDOW]


def hear(pcm):
    n = max(1, len(pcm) // HOP); x = np.pad(pcm, (WINDOW // 2, WINDOW)); p = np.abs(np.fft.rfft(np.stack([x[i * HOP:i * HOP + WINDOW] * SHAPE for i in range(n)]), SIZE)) ** 2
    e, loud = np.log(p @ BANK.T + 1e-6), np.log(p[:, 3:].sum(1) + 1e-6); top = np.sort(loud)[int(n * 0.95)] if n > 3 else loud.max(); on = loud > top - 6
    return np.concatenate([(e - (e[on] if on.sum() > 5 else e).mean(0)) / 3, ((loud - top) / 3)[:, None]], 1).astype(np.float32)


def wide(f): p = np.pad(f, ((SIDE, SIDE), (0, 0)), 'edge'); return np.concatenate([p[k:k + len(f)] for k in range(2 * SIDE + 1)], 1)


def owners(signs): return [k + 1 if s in 'ˈˌ' and k + 1 < len(signs) else k - 1 if s == 'ː' else k for k, s in enumerate(signs)]  # stress goes with the sound after it, length with the one before


def load(file):
    j = json.load(open(file)); f = hear(np.fromfile(file[:-4] + 'pcm', np.int16).astype(np.float32) / 32768); y = np.full(len(f), -1); own = owners(j['signs']); t, begins = 0.0, []
    for k, d in enumerate(j['times']):
        a, b = round(t * 100), round((t + d / 40) * 100); begins.append(t); t += d / 40
        c = number(j['signs'][own[k - 1]]) if 1 <= k <= len(own) else -1
        if c > 0: y[a:b] = c
        else: q = np.arange(a, min(b, len(f))); y[q[f[q, -1] < -1.7]] = 0
    return j, f, y, begins


def align(f, words, pause, net, usual):
    """The likeliest way through the sounds of all the words: the step at which each word begins."""
    with torch.no_grad(): lp = torch.log_softmax(net(torch.tensor(wide(f))), 1).numpy() - 0.6 * np.log(usual + 1e-4)
    lp = np.maximum(lp, lp.max(1, keepdims=True) - 9); q = f[:, -1]; lp[:, 0] += np.where(q < -1.9, 1.5, np.where(q > -1.1, -4, 0)); s, own, cost = [0], [-1], [0.0]
    for w, sounds in enumerate(words): s += sounds + [0]; own += [w] * len(sounds) + [-1]; cost += [0.0] * len(sounds) + [0.0 if w + 1 == len(words) or pause[w + 1] else -5.0]
    s, own, cost = np.array(s), np.array(own), np.array(cost); n, T = len(s), len(f); stay, go = np.log(1 - 1 / LASTS[s]) * LEAN * 3, np.log(1 / LASTS[s]) * LEAN; v = np.full(n, -1e9); back = np.zeros((T, n), int); v[0], v[1] = lp[0, 0], lp[0, s[1]] - 1
    for t in range(1, T):
        b, c = np.full(n, -1e9), np.full(n, -1e9); b[1:] = v[:-1] + go[:-1] + cost[1:]; c[2:] = np.where(s[1:-1] == 0, v[:-2] + go[:-2], -1e9); m = np.stack([v + stay, b, c]); back[t] = m.argmax(0); v = m.max(0) + lp[t, s]
    k, first = n - 1 if v[-1] >= v[-2] else n - 2, {}
    for t in range(T - 1, -1, -1): first[own[k]] = t; k -= back[t, k]
    return [first[w] for w in range(len(words))]


files = sorted(glob.glob(f'{sys.argv[1]}/*.json')); test = files[::7]; X, Y = [], []
for file in files:
    if file in test: continue
    _, f, y, _ = load(file)
    for n in range(3):  # other voices, other rooms: another balance of high and low, and a mouth of another size
        g = f.copy()
        if n: g[:, :BANDS] += np.linspace(-1, 1, BANDS) * rng.uniform(-.25, .25) + rng.normal(0, .06, BANDS) + rng.normal(0, .05, g[:, :BANDS].shape)
        if n == 2: s = rng.uniform(-1, 1); g[:, :BANDS] = np.stack([np.interp(np.arange(BANDS) + s, np.arange(BANDS), r) for r in g[:, :BANDS]])
        X.append(wide(g.astype(np.float32))[y >= 0]); Y.append(y[y >= 0])
X, Y = torch.tensor(np.concatenate(X)), torch.tensor(np.concatenate(Y)); usual = np.bincount(Y.numpy(), minlength=len(SOUNDS)) / len(Y)
net = nn.Sequential(nn.Linear(X.shape[1], 96), nn.ReLU(), nn.Dropout(.1), nn.Linear(96, 64), nn.ReLU(), nn.Linear(64, len(SOUNDS))); go, miss, ROUNDS = torch.optim.AdamW(net.parameters(), 2e-3, weight_decay=1e-3), nn.CrossEntropyLoss(label_smoothing=.05), 14
for e in range(ROUNDS):
    for g in go.param_groups: g['lr'] = 2e-3 * (1 - e / ROUNDS) + 1e-5
    order = torch.randperm(len(X))
    for k in range(0, len(X), 512): q = order[k:k + 512]; l = miss(net(X[q]), Y[q]); go.zero_grad(); l.backward(); go.step()
net.eval(); off = []
for file in test:
    j, f, _, begins = load(file); own = owners(j['signs']); W = [(w, [c for c in (number(j['signs'][k]) for k in range(w[2], w[3]) if own[k] == k) if c > 0]) for w in j['words']]; W = [(w, c) for w, c in W if c]
    pause = [i == 0 or any(c in ',.;:!?—–…()"“”' for c in j['text'][W[i - 1][0][1]:w[0]]) for i, (w, _) in enumerate(W)]
    off += [s / 100 - begins[w[2] + 1] for (w, _), s in zip(W, align(f, [c for _, c in W], pause, net, usual))]
off = np.abs(off); print(f'{len(off)} words it has not heard before: half of them begin within {np.median(off) * 1000:.0f} ms of where it says, nine out of ten within {np.percentile(off, 90) * 1000:.0f} ms')
np.concatenate([usual.astype(np.float16)] + [p.detach().numpy().astype(np.float16).reshape(-1) for p in net.parameters()]).tofile(sys.argv[2])
