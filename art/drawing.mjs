// The mark of Deus: an open book under a shaft of light, cream on black.
// drawn on the 108-unit adaptive grid; launchers crop to the middle 66 or so
const page = (dir, lift, tone) => { // one leaf from the spine outwards
  const x = v => 54 + dir * v, y0 = 67.5, top = 45;
  return `<path d="M${x(0)} ${top + 2.2 - lift} C${x(6)} ${top - 2.6 - lift} ${x(15)} ${top - 3.4 - lift} ${x(23.5)} ${top - 0.6 - lift} L${x(23.5)} ${y0 - 0.6 - lift} C${x(15)} ${y0 - 3.4 - lift} ${x(6)} ${y0 - 2.6 - lift} ${x(0)} ${y0 + 2.2 - lift} Z" fill="${tone}"/>`;
};
const book = (mono) => `
  ${mono ? '' : `<path d="M28 46.6 L28 70.4 C38 67.4 48 68 54 72.4 C60 68 70 67.4 80 70.4 L80 46.6 Z" fill="#6d4a24"/>`}
  ${page(-1, 0, mono ? '#fff' : 'url(#pl)')}${page(1, 0, mono ? '#fff' : 'url(#pr)')}
  <path d="M54 47 V69.6" stroke="${mono ? '#000' : '#7a5a36'}" stroke-width="${mono ? 1.6 : 0.9}"/>
  ${[0, 1, 2, 3].map(i => { const y = 49.6 + i * 4.1, e = i === 3 ? 12.5 : 19; return [-1, 1].map(d => `<path d="M${54 + d * 4} ${y} C${54 + d * (4 + (e - 4) * 0.33)} ${y - (e > 15 ? 2.6 : 1.8)} ${54 + d * (4 + (e - 4) * 0.67)} ${y - (e > 15 ? 3 : 2.5)} ${54 + d * e} ${y - (e > 15 ? 2.4 : 2.7)}" fill="none" stroke="${mono ? '#000' : '#b79d74'}" stroke-width=".85" stroke-linecap="round"/>`).join(''); }).join('')}`;
const defs = `<defs>
  <linearGradient id="pl" x1="0" x2="1"><stop offset="0" stop-color="#e2d3b0"/><stop offset=".8" stop-color="#f6ecd2"/><stop offset="1" stop-color="#cdb88e"/></linearGradient>
  <linearGradient id="pr" x1="0" x2="1"><stop offset="0" stop-color="#cdb88e"/><stop offset=".2" stop-color="#fbf3dd"/><stop offset="1" stop-color="#e2d3b0"/></linearGradient>
  <linearGradient id="ray" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7d998" stop-opacity=".95"/><stop offset=".62" stop-color="#eec27a" stop-opacity=".42"/><stop offset="1" stop-color="#e6b566" stop-opacity="0"/></linearGradient>
  <radialGradient id="glow" cx=".5" cy=".52" r=".5"><stop offset="0" stop-color="#4b3214"/><stop offset=".55" stop-color="#1a110a"/><stop offset="1" stop-color="#000"/></radialGradient>
  <filter id="soft" x="-30%" y="-10%" width="160%" height="120%"><feGaussianBlur stdDeviation="1.1"/></filter></defs>`;
const light = `<g filter="url(#soft)"><path d="M50.6 14 H57.4 L74 58 H34 Z" fill="url(#ray)"/></g>`;
export const svg = inner => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108">${defs}${inner}</svg>`;
export const front = svg(light + book(false)), back = svg('<rect width="108" height="108" fill="url(#glow)"/>'), mono = svg(book(true));
export const whole = svg('<rect width="108" height="108" fill="url(#glow)"/>' + light + book(false));
