// Numbers in words.
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = ', , twenty thirty forty fifty sixty seventy eighty ninety'.split(/,? /);
const BIG = ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion'];
const NTH = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };

const small = n => n < 20 ? ONES[n] : n < 100 ? TENS[Math.floor(n / 10)] + (n % 10 ? ` ${ONES[n % 10]}` : '') : `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` ${small(n % 100)}` : ''}`;

/** @param written the number as it stands on the page, so that 2.50 keeps its nought */
export function cardinal(n, written) {
  if (n < 0) return `minus ${cardinal(-n)}`;
  const part = written && written.includes('.') ? written.split('.')[1] : '';
  if (part) return `${cardinal(Math.floor(n))} point ${[...part].map(d => ONES[+d]).join(' ')}`;
  n = Math.floor(n);
  if (n < 1000) return small(n);
  const out = [];
  for (let k = 0; n > 0 && k < BIG.length; k++, n = Math.floor(n / 1000)) if (n % 1000) out.unshift(`${small(n % 1000)}${k ? ` ${BIG[k]}` : ''}`);
  return out.join(' ');
}

export function ordinal(n) {
  const w = cardinal(n).split(' '), last = w.pop();
  return [...w, NTH[last] || (last.endsWith('y') ? `${last.slice(0, -1)}ieth` : `${last}th`)].join(' ');
}

/** 1887 is "eighteen eighty-seven", 1905 "nineteen oh five", 1900 "nineteen hundred". */
export function year(n) {
  const a = Math.floor(n / 100), b = n % 100;
  if (n < 1000 || n > 2999 || a % 10 === 0) return cardinal(n);
  return `${small(a)} ${b === 0 ? 'hundred' : b < 10 ? `oh ${ONES[b]}` : small(b)}`;
}

/** The value of a well-formed Roman number, or 0. */
export function roman(s) {
  if (!/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,4})(IX|IV|V?I{0,4})$/.test(s) || !s) return 0;
  const v = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  return [...s].reduce((n, c, i, all) => n + (v[all[i + 1]] > v[c] ? -v[c] : v[c]), 0);
}
