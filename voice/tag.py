"""Teaches web/js/tagger.js to tell nouns from verbs and the like, by copying a much larger tagger.

    python3 voice/tag.py <zip with the texts of NLTK's Gutenberg selection> <EPUB> [<EPUB> ...]      learns, about ten minutes
    python3 voice/tag.py --write tag.json tag-test.json                                              writes what was learned

spaCy's small English model tags some two million words of older books; an averaged perceptron then learns to do
the same from the words around each word. Clues that hardly matter are left out, and the rest goes into web/voice/tag.json.
"""
import collections, json, os, random, re, sys, time, zipfile

ROUNDS, CUT = 5, 12  # times through the texts; the smallest weight worth keeping
HERE = os.path.dirname(os.path.abspath(__file__))
SHARE = {'bible': 0.12, 'shakespeare': 0.0, 'milton': 0.0, 'blake': 0.0, 'whitman': 0.1, 'edgeworth': 0.6}  # how much of these; all of the others
SAME = {'NNPS': 'NNP', 'JJR': 'JJ', 'JJS': 'JJ', 'RBR': 'RB', 'RBS': 'RB', 'WP$': 'PRP$', 'HYPH': ':', 'NFP': '.', 'ADD': 'NN', 'AFX': 'JJ',
        'XX': 'NN', 'LS': 'CD', 'SYM': '.', "''": '"', '``': '"', '-LRB-': '(', '-RRB-': '(', '_SP': '.', 'PDT': 'DT'}


def clues(w, i, p1, p2):
    """What can be seen from word i: the words around it and the last two tags. web/js/tagger.js makes the same list."""
    lo = w[i].lower()
    a, a2 = w[i - 1].lower() if i else '^', w[i - 2].lower() if i > 1 else '^'
    b, b2 = w[i + 1].lower() if i + 1 < len(w) else '$', w[i + 2].lower() if i + 2 < len(w) else '$'
    shape = 'X' if w[i].isupper() and len(lo) > 1 else 'x' if w[i] == lo else 'X-'
    first = '' if i and a not in '.!?"\u201c\u2014' else '^'
    return ('b', 'w' + lo, '3' + lo[-3:], '2' + lo[-2:], 's' + shape + first, 'p' + p1, 'q' + p2 + p1, 'r' + p1 + ' ' + lo, 'a' + a, 'A' + a2,
            'n' + b, 'N' + b2, 'e' + b[-3:], 'f' + a[-3:], 't' + p1 + b[-2:], 'u' + lo[:2] + lo[-2:])


def best(found, weights, tags):
    total = collections.defaultdict(float)
    for q in found:
        for t, v in weights.get(q, {}).items():
            total[t] += v
    return max(tags, key=lambda t: (total[t], t))


def agrees(test, weights, sure, tags):
    right = seen = 0
    for s in test:
        w, p1, p2 = [x for x, _ in s], '^', '^'
        for i, (x, t) in enumerate(s):
            g = sure.get(x.lower()) or best(clues(w, i, p1, p2), weights, tags)
            right, seen, p2, p1 = right + (g == t), seen + 1, p1, g
    return right / seen


def paragraphs(texts, epubs):
    out, z = [], zipfile.ZipFile(texts)
    for n in z.namelist():
        share = next((v for k, v in SHARE.items() if k in n), 1.0)
        if not n.endswith('.txt') or not share:
            continue
        t = re.sub(r'^\[.*?\]\s*', '', z.read(n).decode('latin-1'))
        ps = [re.sub(r'\s+', ' ', p).strip().replace('--', '\u2014') for p in re.split(r'\n\s*\n', t)]
        ps = [p for p in ps if len(p) > 20]
        out += ps[:int(len(ps) * share)]
    for f in epubs:
        b = zipfile.ZipFile(f)
        for n in b.namelist():
            if n.endswith('html'):
                for p in re.findall(r'<p[ >].*?</p>', b.read(n).decode('utf8'), re.S):
                    p = re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', p)).strip()
                    if len(p) > 20 and '&' not in p:
                        out.append(p)
    return out


def learn(texts, epubs):
    import spacy
    random.seed(1)
    t0, ps = time.time(), paragraphs(texts, epubs)
    random.shuffle(ps)
    big = spacy.load('en_core_web_sm', disable=['parser', 'ner', 'lemmatizer'])
    data = [[(t.text, SAME.get(t.tag_, t.tag_)) for t in d if not t.is_space] for d in big.pipe(ps, batch_size=200)]
    test, train = data[:1500], data[1500:]
    print(sum(map(len, data)), 'words tagged', round(time.time() - t0), 's', flush=True)
    tags = sorted({t for s in train for _, t in s})
    count = collections.defaultdict(collections.Counter)
    for s in train:
        for w, t in s:
            count[w.lower()][t] += 1
    sure = {}  # words that are nearly always the same thing need no thought
    for w, c in count.items():
        t, k = c.most_common(1)[0]
        if sum(c.values()) >= 15 and k / sum(c.values()) >= 0.995:
            sure[w] = t
    now, total, when, n = (collections.defaultdict(lambda: collections.defaultdict(float)), collections.defaultdict(lambda: collections.defaultdict(float)),
                           collections.defaultdict(lambda: collections.defaultdict(int)), 0)
    for r in range(ROUNDS):
        random.shuffle(train)
        for s in train:
            w, p1, p2 = [x for x, _ in s], '^', '^'
            for i, (x, t) in enumerate(s):
                g = sure.get(x.lower())
                if not g:
                    found = clues(w, i, p1, p2)
                    g, n = best(found, now, tags), n + 1
                    if g != t:
                        for q in found:
                            for tt, v in ((t, 1.0), (g, -1.0)):
                                total[q][tt] += (n - when[q][tt]) * now[q][tt]
                                when[q][tt] = n
                                now[q][tt] += v
                p2, p1 = p1, g
        print(f'round {r + 1} agrees on {agrees(test, now, sure, tags):.4f}', round(time.time() - t0), 's', flush=True)
    mean = {}
    for q, r in now.items():
        o = {t: (total[q][t] + (n - when[q][t]) * v) / n for t, v in r.items()}
        o = {t: round(a * 8) for t, a in o.items() if abs(a) > 0.12 and round(a * 8)}
        if o:
            mean[q] = o
    json.dump(test, open('tag-test.json', 'w'), ensure_ascii=False)
    json.dump({'tags': tags, 'sure': sure, 'w': mean}, open('tag.json', 'w'), ensure_ascii=False, separators=(',', ':'))


def write(learned, test):
    d = json.load(open(learned))
    tags, sure, place = d['tags'], d['sure'], {t: i for i, t in enumerate(d['tags'])}
    kept = {q: {t: round(v / 2) for t, v in r.items() if abs(v) >= CUT} for q, r in d['w'].items()}
    kept = {q: r for q, r in sorted(kept.items()) if r}
    out = {'tags': tags, 'sure': sure, 'w': {q: ' '.join(f'{place[t]}{v:+d}' for t, v in r.items()) for q, r in kept.items()}}
    with open(os.path.join(HERE, '..', 'web', 'voice', 'tag.json'), 'w') as f:
        f.write(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
    print(len(kept), 'clues, agrees on %.4f' % agrees(json.load(open(test))[:700], kept, sure, tags))


if __name__ == '__main__':
    if sys.argv[1] == '--write':
        write(*sys.argv[2:4])
    else:
        learn(sys.argv[1], sys.argv[2:])
        write('tag.json', 'tag-test.json')
