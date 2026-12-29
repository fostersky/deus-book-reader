# Makes awkward books: the kinds of files people really end up with.
import zipfile, os, random, textwrap
from PIL import Image, ImageDraw, ImageFont, ImageFilter
out='/tmp/books/odd'; os.makedirs(out,exist_ok=True)
CON='<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="%s" media-type="application/oebps-package+xml"/></rootfiles></container>'
def book(name,files,opf='OEBPS/content.opf',extra={}):
    with zipfile.ZipFile(f'{out}/{name}','w') as z:
        z.writestr(zipfile.ZipInfo('mimetype'),'application/epub+zip',zipfile.ZIP_STORED)
        z.writestr('META-INF/container.xml',CON%opf)
        for k,v in {**files,**extra}.items(): z.writestr(k,v,zipfile.ZIP_DEFLATED)
def opf(title,author,items,spine,meta='',ver='3.0',toc=''):
    return f'''<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="{ver}" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf"><dc:identifier id="id">urn:uuid:12345678-1234-1234-1234-123456789abc</dc:identifier><dc:title>{title}</dc:title><dc:creator>{author}</dc:creator><dc:language>en-US</dc:language>{meta}</metadata><manifest>{''.join(f'<item id="{i}" href="{h}" media-type="{t}" {p}/>' for i,h,t,p in items)}</manifest><spine {toc}>{''.join(f'<itemref idref="{s}"/>' for s in spine)}</spine></package>'''
X='application/xhtml+xml'
def page(title,body,css=''): return f'<?xml version="1.0" encoding="utf-8"?><!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en"><head><title>{title}</title>{css}</head><body>{body}</body></html>'
random.seed(4)
W="the light fell from a high window and the man who had been sitting there since before dawn did not turn his head when the door opened behind him because he knew already whose step it was and what the step had come to say about the winter and the river and the long road out of the valley".split()
def para(n=70):
    s=[];
    while sum(len(x.split()) for x in s)<n:
        k=random.randint(5,19); t=' '.join(random.choice(W) for _ in range(k)); s.append(t[0].upper()+t[1:]+random.choice(['.','.','.','?',';']))
    return ' '.join(s)
# 1. a novel the way self-publishers build them: cover, front matter, drop caps, scene breaks, embedded font, about the author
def cover(path):
    im=Image.new('RGB',(1600,2560),(0,0,0)); d=ImageDraw.Draw(im)
    for i in range(900):
        a=random.random()*1100+250; b=random.random()*1100+650; r=random.randint(8,70); c=random.randint(20,120)
        d.ellipse([a-r,b-r,a+r,b+r],fill=(c,int(c*.7),int(c*.42)))
    im=im.filter(ImageFilter.GaussianBlur(26)); m=Image.new('L',im.size,0); ImageDraw.Draw(m).ellipse([230,560,1370,1900],fill=255); m=m.filter(ImageFilter.GaussianBlur(130))
    im=Image.composite(im,Image.new('RGB',im.size,(0,0,0)),m); d=ImageDraw.Draw(im)
    f=ImageFont.truetype('/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf',150); g=ImageFont.truetype('/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf',74)
    for t,y,ff,sp in (('THE WINTER',210,f,26),('ROAD',390,f,26),('A. N. AUTHOR',2280,g,20)):
        w=sum(d.textlength(c,font=ff)+sp for c in t)-sp; x=800-w/2
        for c in t: d.text((x,y),c,font=ff,fill=(236,224,198)); x+=d.textlength(c,font=ff)+sp
    im.save(path,quality=90)
cover('/tmp/books/odd/cover.jpg')
css='''@font-face{font-family:"Body Serif";src:url(fonts/LiberationSerif-Regular.ttf)} @font-face{font-family:"Body Serif";font-style:italic;src:url(fonts/LiberationSerif-Italic.ttf)}
body{font-family:"Body Serif",serif;margin:5%;line-height:1.45} p{margin:0;text-indent:1.4em;text-align:justify} h1{text-align:center;font-weight:normal;letter-spacing:.15em;margin:3em 0 2em;font-size:1.5em;page-break-before:always}
p.first{text-indent:0} p.first::first-letter{float:left;font-size:3.3em;line-height:.82;padding:.04em .08em 0 0} p.first::first-line{font-variant:small-caps}
p.break{text-align:center;text-indent:0;margin:1.2em 0} p.break::before{content:"\\2766"} .center{text-align:center;text-indent:0} .copy p{font-size:.8em;text-indent:0;margin-bottom:.8em;text-align:left} .ded{margin-top:30%;text-align:center;font-style:italic}
blockquote{margin:1em 2em;font-style:italic} a.note{vertical-align:super;font-size:.7em;text-decoration:none}'''
L='<link rel="stylesheet" type="text/css" href="style.css"/>'
files={'OEBPS/style.css':css,'OEBPS/cover.jpg':open('/tmp/books/odd/cover.jpg','rb').read()}
for v in ('Regular','Italic'): files[f'OEBPS/fonts/LiberationSerif-{v}.ttf']=open(f'/usr/share/fonts/truetype/liberation/LiberationSerif-{v}.ttf','rb').read()
files['OEBPS/cover.xhtml']=page('Cover','<div style="text-align:center;height:100%"><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="100%" height="100%" viewBox="0 0 1600 2560" preserveAspectRatio="xMidYMid meet"><image width="1600" height="2560" xlink:href="cover.jpg"/></svg></div>')
files['OEBPS/title.xhtml']=page('Title','<h1 style="margin-top:40%">THE WINTER ROAD</h1><p class="center">A. N. Author</p>',L)
files['OEBPS/copyright.xhtml']=page('Copyright','<div class="copy"><p>Copyright © 2027 A. N. Author</p><p>All rights reserved.</p><p>This is a work of fiction.</p></div>',L)
files['OEBPS/dedication.xhtml']=page('Dedication','<p class="ded">For the ones who kept the lamp lit.</p>',L)
names=['The Door','What the River Kept','A Lamp in the Window','Ash','The Long Table','Matins','Salt','The Winter Road','Snow on the Sill','Vespers']
items=[('css','style.css','text/css',''),('cov','cover.jpg','image/jpeg','properties="cover-image"'),('f1','fonts/LiberationSerif-Regular.ttf','font/ttf',''),('f2','fonts/LiberationSerif-Italic.ttf','font/ttf',''),('cover','cover.xhtml',X,'properties="svg"'),('title','title.xhtml',X,''),('copyright','copyright.xhtml',X,''),('dedication','dedication.xhtml',X,''),('nav','nav.xhtml',X,'properties="nav"')]
spine=['cover','title','copyright','dedication']; toc=''
for i,n in enumerate(names,1):
    b=f'<h1>{n.upper()}</h1><p class="first">{para(80)}</p>'+''.join(f'<p>{para(random.randint(20,110))}</p>' if random.random()>.12 else ('<p class="break"></p>' if random.random()>.4 else f'<blockquote><p>{para(30)}</p></blockquote>') for _ in range(random.randint(14,30)))
    b=b.replace('valley.','valley.<a class="note" href="notes.xhtml#n%d" id="r%d">%d</a>'%(i,i,i),1)
    files[f'OEBPS/ch{i:02}.xhtml']=page(n,b,L); items.append((f'ch{i}',f'ch{i:02}.xhtml',X,'')); spine.append(f'ch{i}'); toc+=f'<li><a href="ch{i:02}.xhtml">{i}. {n}</a></li>'
files['OEBPS/notes.xhtml']=page('Notes','<h1>NOTES</h1>'+''.join(f'<p id="n{i}">{i}. {para(18)} <a href="ch{i:02}.xhtml#r{i}">Back</a></p>' for i in range(1,11)),L)
files['OEBPS/about.xhtml']=page('About','<h1>ABOUT THE AUTHOR</h1><p class="first">A. N. Author lives by a river. Write to <a href="https://example.com/author">the author’s site</a>.</p>',L)
for n in('notes','about'): items.append((n,n+'.xhtml',X,'')); spine.append(n)
files['OEBPS/nav.xhtml']=page('Contents',f'<nav epub:type="toc"><h1>Contents</h1><ol><li><a href="title.xhtml">Title page</a></li>{toc}<li><a href="notes.xhtml">Notes</a></li><li><a href="about.xhtml">About the author</a></li></ol></nav>')
files['OEBPS/content.opf']=opf('The Winter Road','A. N. Author',items,spine)
book('The Winter Road.epub',files)
# 2. broken markup, entities, odd names, no cover, EPUB 2 contents
bad='<html xmlns="http://www.w3.org/1999/xhtml"><head><title/></head><body><h1>Chapter&nbsp;One &amp; Two</h1><a id="top"/><p>Fish & chips &mdash; it&rsquo;s <b>bold <i>and</b> italic</i><br>next line<p>'+para(300)+'<p>'+para(200)+'</body></html>'
ncx='<?xml version="1.0"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><navMap><navPoint id="a" playOrder="1"><navLabel><text>Chapter One</text></navLabel><content src="Text/chapter%201%20%C3%A9.html"/><navPoint id="b"><navLabel><text>A part of it</text></navLabel><content src="Text/chapter%201%20%C3%A9.html#top"/></navPoint></navPoint><navPoint id="c"><navLabel><text>Chapter Two</text></navLabel><content src="Text/Two.HTML"/></navPoint></navMap></ncx>'
book('broken markup (old).epub',{'book.opf':opf('Broken &amp; Old','',[('c1','Text/chapter%201%20%C3%A9.html',X,''),('c2','text/two.html',X,''),('ncx','toc.ncx','application/x-dtbncx+xml',''),('gone','missing.html',X,'')],['c1','c2','gone'],ver='2.0',toc='toc="ncx"'),'toc.ncx':ncx,'Text/chapter 1 é.html':bad,'Text/Two.html':page('Two','<h2>Two</h2>'+''.join(f'<p>{para(60)}</p>' for _ in range(12)))},opf='book.opf')
# 3. a whole book in one file, as converters make them
one='<h1>All in one</h1>'+''.join((f'<h2 style="page-break-before:always">Part {i//60+1}</h2>' if i%60==0 else '')+f'<p class="MsoNormal" style="text-align:justify;margin:0in 0in 8pt;font-family:Calibri,sans-serif;font-size:11pt;line-height:107%">{para(90)}</p>' for i in range(1500))
book('One big file.epub',{'OEBPS/content.opf':opf('One Big File','Converter',[('a','a.xhtml',X,'')],['a']),'OEBPS/a.xhtml':page('x',one)})
# 4. things that must be refused, with a reason
book('locked.epub',{'OEBPS/content.opf':opf('Locked','Shop',[('a','a.xhtml',X,'')],['a']),'OEBPS/a.xhtml':os.urandom(4000)},extra={'META-INF/encryption.xml':'<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/><enc:CipherData><enc:CipherReference URI="OEBPS/a.xhtml"/></enc:CipherData></enc:EncryptedData></encryption>'})
d=open(f'{out}/The Winter Road.epub','rb').read(); open(f'{out}/cut short.epub','wb').write(d[:len(d)//2])
open(f'{out}/notes.txt.epub','w').write('just text'*300)
open(f'{out}/kindle book.mobi','wb').write(b'A'*60+b'BOOKMOBI'+b'\0'*4000)
open(f'{out}/empty.pdf','wb').close(); open(f'{out}/bad.pdf','wb').write(b'%PDF-1.7\n'+os.urandom(9000))
print(sorted((f,os.path.getsize(f'{out}/{f}')) for f in os.listdir(out)))
