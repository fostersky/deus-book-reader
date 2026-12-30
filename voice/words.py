"""Turns misaki's pronunciation dictionaries (Apache License 2.0) into the files the app looks words up in.

    python3 voice/words.py <folder with the unpacked misaki wheel>

Names from well-known books that are in neither dictionary, or are said another way, come from names.txt.
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(sys.argv[1], 'misaki', 'data')
OUT = os.path.join(HERE, '..', 'web', 'voice')

def line(word, said):
    if isinstance(said, dict):
        said = '|'.join(f'{k}={v or ""}' for k, v in said.items())
    return f'{word}\t{said}'

V = '[AIOQWYiuaɑɔəɛɜɪʊʌ]'
def overseas(p):
    """The same sounds as an English person would make them. web/js/guesser.js does the same."""
    p = p.replace('ᵻ', 'ɪ').replace('ɾ', 't').replace('O', 'Q').replace('æ', 'a')
    p = re.sub(f'ɜɹ(?=[ˈˌ]?{V})', 'ɜːɹ', p).replace('ɜɹ', 'ɜː')
    for a, b in (('ɔɹ', 'ɔː'), ('ɑɹ', 'ɑː'), ('ɛɹ', 'ɛː'), ('ɪɹ', 'ɪə'), ('ʊɹ', 'ʊə'), ('əɹ', 'ə')):
        p = re.sub(f'{a}(?![ˈˌ]?{V})', b, p)
    p = re.sub('ɑ(?!ː)', 'ɒ', p)
    p = re.sub('ɔ(?!ː)', 'ɔː', p)
    return re.sub('([ˈˌ])([iu])(?!ː)', r'\1\2ː', p)

with open(os.path.join(HERE, 'names.txt'), encoding='utf-8') as f:
    names = dict(l.rstrip('\n').split('\t') for l in f if l.strip())

for land in ('us', 'gb'):
    parts = []
    for kind in ('gold', 'silver'):
        with open(os.path.join(SRC, f'{land}_{kind}.json'), encoding='utf-8') as f:
            words = json.load(f)
        words = {k: v for k, v in words.items() if '\t' not in k and '\n' not in k}
        if kind == 'silver':  # said the same way in the better list: no need to have it twice
            words = {k: v for k, v in words.items() if gold.get(k) != v and gold.get(k.lower()) != v}
        else:
            words.update({k: v if land == 'us' else overseas(v) for k, v in names.items()})
            gold = words
        # in the order JavaScript compares strings, so that they can be found by halving
        parts.append('\n'.join(line(k, words[k]) for k in sorted(words, key=lambda k: k.encode('utf-16-be'))))
    with open(os.path.join(OUT, f'{land}.txt'), 'w', encoding='utf-8') as f:
        f.write('\n\n'.join(parts))
    print(land, sum(p.count('\n') + 1 for p in parts), 'words')
