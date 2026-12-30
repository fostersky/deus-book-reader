"""Learns how English spelling is pronounced, for names and other words that are in no dictionary.

    python3 voice/guess.py <folder with misaki's us_gold.json and us_silver.json> [rounds]   learns, about an hour
    python3 voice/guess.py --write guess.pt                                                  writes what was learned

It reads a word letter by letter in both directions and says three times for every letter which sound comes next,
or none. What it learned goes into web/voice/guess.bin in 8 bits; web/js/guesser.js does the same sums in the app.
"""
import json, os, random, re, sys, time
import numpy as np
import torch
import torch.nn as nn

LETTERS = "'abcdefghijklmnopqrstuvwxyz"
SOUNDS = 'AIOWYbdfhijklmnpstuvwzæðŋɑɔəɛɜɡɪɹɾʃʊʌʒʤʧˈˌθᵊᵻ'
L, P = {c: i + 1 for i, c in enumerate(LETTERS)}, {c: i + 1 for i, c in enumerate(SOUNDS)}
V, STEPS = len(SOUNDS) + 1, 3


class Net(nn.Module):
    def __init__(self, e=96, h=192):
        super().__init__()
        self.emb, self.cap = nn.Embedding(len(LETTERS) + 1, e), nn.Embedding(2, 8)
        self.a = nn.GRU(e + 8, h, batch_first=True, bidirectional=True)
        self.b = nn.GRU(2 * h, h, batch_first=True, bidirectional=True)
        self.out, self.d = nn.Linear(2 * h, STEPS * V), nn.Dropout(0.2)

    def forward(self, x, c, n):
        def through(gru, y):
            packed = nn.utils.rnn.pack_padded_sequence(y, n, batch_first=True, enforce_sorted=False)
            return self.d(nn.utils.rnn.pad_packed_sequence(gru(packed)[0], batch_first=True, total_length=x.shape[1])[0])
        y = torch.cat([self.emb(x), self.cap(c)[:, None].expand(-1, x.shape[1], -1)], -1)
        return self.out(through(self.b, through(self.a, self.d(y)))).view(x.shape[0], -1, V).log_softmax(-1)


def words(folder):
    """(word, whether it is a name, sounds) for every plain word in the two dictionaries; the better one counts first."""
    seen = {}
    for name in ('us_gold.json', 'us_silver.json'):
        for w, p in json.load(open(os.path.join(folder, name))).items():
            p = p['DEFAULT'] if isinstance(p, dict) else p
            if not p or not re.fullmatch(r"[A-Za-z][A-Za-z']{1,22}", w) or w.isupper() or any(c not in P for c in p) or len(p) > 3 * len(w) - 1:
                continue
            seen.setdefault((w.lower(), w[0].isupper()), p)
    out = sorted((w, cap, p) for (w, cap), p in seen.items())
    random.shuffle(out)
    return out[3000:], out[:3000]


def batch(b):
    n = torch.tensor([len(w) for w, _, _ in b])
    x = torch.zeros(len(b), int(n.max()), dtype=torch.long)
    for i, (w, _, _) in enumerate(b):
        x[i, :len(w)] = torch.tensor([L[c] for c in w])
    return x, torch.tensor([int(c) for _, c, _ in b]), n, torch.tensor([P[c] for _, _, p in b for c in p]), torch.tensor([len(p) for _, _, p in b])


def right(net, test):
    """The share of unseen words said exactly as in the dictionary, and of those right but for the stress."""
    net.eval()
    exact = nearly = 0
    plain = lambda s: re.sub('[ˈˌ]', '', s).replace('ᵊ', 'ə').replace('ᵻ', 'ɪ')
    with torch.no_grad():
        for i in range(0, len(test), 500):
            x, c, n, _, _ = batch(test[i:i + 500])
            for row, k, (_, _, p) in zip(net(x, c, n).argmax(-1).tolist(), n.tolist(), test[i:i + 500]):
                got = ''.join(SOUNDS[v - 1] for u, v in zip([0] + row, row[:k * STEPS]) if v and v != u)
                exact += got == p
                nearly += plain(got) == plain(p)
    net.train()
    return exact / len(test), nearly / len(test)


def learn(folder, rounds, size=256):
    random.seed(1); torch.manual_seed(1)
    train, test = words(folder)
    print(len(train), 'words to learn from', flush=True)
    net, start = Net(), time.time()
    opt = torch.optim.AdamW(net.parameters(), lr=3e-3, weight_decay=1e-4)
    pace = torch.optim.lr_scheduler.OneCycleLR(opt, 3e-3, total_steps=rounds * (len(train) // size) + 1, pct_start=0.1)
    ctc = nn.CTCLoss(zero_infinity=True)
    for r in range(rounds):
        random.shuffle(train)
        near = sorted(train, key=lambda i: len(i[0]) + random.random() * 2)
        batches = [near[i:i + size] for i in range(0, len(near) - size + 1, size)]
        random.shuffle(batches)
        for b in batches:
            x, c, n, y, k = batch(b)
            loss = ctc(net(x, c, n).transpose(0, 1), y, n * STEPS, k)
            opt.zero_grad(); loss.backward()
            nn.utils.clip_grad_norm_(net.parameters(), 1.0)
            opt.step(); pace.step()
        print('round %d of %d: %.3f right, %.3f but for the stress, %d s' % (r + 1, rounds, *right(net, test), time.time() - start), flush=True)
        torch.save(net.state_dict(), 'guess.pt')
    return net


def write(net, path='web/voice/guess.bin'):
    s = {k: v.numpy() for k, v in net.state_dict().items()}
    tables = [('emb', s['emb.weight']), ('cap', s['cap.weight'])]
    for g in 'ab':
        for way, end in (('f', ''), ('r', '_reverse')):
            tables += [(f'{g}.{way}.ih', s[f'{g}.weight_ih_l0{end}']), (f'{g}.{way}.hh', s[f'{g}.weight_hh_l0{end}']),
                       (f'{g}.{way}.b', np.concatenate([s[f'{g}.bias_ih_l0{end}'], s[f'{g}.bias_hh_l0{end}']])[:, None])]
    tables += [('out', s['out.weight']), ('out.b', s['out.bias'][:, None])]
    with open(path, 'wb') as f:
        f.write(json.dumps([[n, *t.shape] for n, t in tables]).encode() + b'\n')
        for _, t in tables:
            scale = np.maximum(np.abs(t).max(1), 1e-8) / 127
            f.write(scale.astype('<f4').tobytes() + np.round(t / scale[:, None]).astype(np.int8).tobytes())
    print(path, os.path.getsize(path) // 1000, 'KB')


if __name__ == '__main__':
    if sys.argv[1] == '--write':
        net = Net()
        net.load_state_dict(torch.load(sys.argv[2], weights_only=True))
        write(net)
    else:
        write(learn(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 18))
