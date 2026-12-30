"""Looks for fields that hide a method of the same name, which has happened once: python3 dev/names.py"""
import glob, os, re

for f in sorted(glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web', 'js', '*.js'))):
    s = open(f, encoding='utf-8').read()
    for m in re.finditer(r'class (\w+)[^{]*\{', s):
        i, depth = m.end(), 1
        while depth and i < len(s):
            depth += {'{': 1, '}': -1}.get(s[i], 0)
            i += 1
        body = s[m.end():i]
        methods = set(re.findall(r'^  (?:static |async |\*)*(\w+)\s*\(', body, re.M)) - {'constructor', 'if', 'for', 'while', 'switch'}
        both = sorted(methods & set(re.findall(r'\bthis\.(\w+)\s*=(?!=)', body)))
        if both:
            print(os.path.basename(f), m.group(1), both)
