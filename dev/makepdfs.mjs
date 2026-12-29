// Test PDFs: a print-ready 6x9 novel with a contents outline, a slide deck, and a "scan".
import { chromium } from 'playwright';
import fs from 'fs';
const dir = '/tmp/books/se-the-strange-case-of-dr-jekyll-and-mr-hyde/src/epub/text/';
const order = [1,2,3,4,5,6,7,8,9,10].map(n => `chapter-${n}.xhtml`);
let html = '';
for (const f of order) html += '<section>' + fs.readFileSync(dir + f, 'utf8').replace(/[\s\S]*<body[^>]*>/, '').replace(/<\/body>[\s\S]*/, '') + '</section>';
fs.mkdirSync('/tmp/books/pdf', { recursive: true });
const b = await chromium.launch();
const p = await b.newPage();
await p.setContent(`<html lang=en><head><title>The Strange Case of Dr Jekyll and Mr Hyde</title><style>
@page{size:6in 9in;margin:.85in .7in .8in .8in} body{font:11pt/1.42 "Liberation Serif",serif;text-align:justify;hyphens:auto;margin:0}
section{break-before:page} h2,h1{text-align:center;font-weight:400;font-size:17pt;margin:1.2in 0 .5in} p{margin:0;text-indent:1.4em} h2+p{text-indent:0}
.t{break-after:page;text-align:center;padding-top:2.4in} .t h1{font-size:24pt;margin:0} </style></head><body>
<div class=t><h1>The Strange Case of<br>Dr Jekyll and Mr Hyde</h1><p style="text-indent:0;margin-top:1in">Robert Louis Stevenson</p></div>${html}</body></html>`);
await p.pdf({ path: '/tmp/books/pdf/Jekyll_print_6x9.pdf', preferCSSPageSize: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="width:100%;text-align:center;font:9px serif"><span class=pageNumber></span></div>', outline: true, tagged: true });
await p.setContent(`<html><head><title>untitled</title><style>@page{size:13.333in 7.5in;margin:0}body{margin:0;font-family:sans-serif}div{width:13.333in;height:7.5in;break-after:page;display:flex;align-items:center;justify-content:center;font-size:60pt;color:#fff}</style></head><body>${['#1d3557','#457b9d','#e63946','#2a9d8f','#264653'].map((c, i) => `<div style="background:${c}">Slide ${i + 1}</div>`).join('')}</body></html>`);
await p.pdf({ path: '/tmp/books/pdf/Quarterly slides (final).pdf', preferCSSPageSize: true, printBackground: true });
await b.close();
