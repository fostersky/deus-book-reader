# The short book that is on the shelf the first time the app opens. Doubles as the manual. There is one for the Thor,
# one for phones and one for computers.
import zipfile, os
here = os.path.dirname(os.path.abspath(__file__))
sections = [
 ('turning', 'Turning pages', '''
<p class="first">Take hold of this page near its edge and draw it across. It bends as it comes, and it goes back if you let go too soon. A quick flick turns it, and so does a tap near the left or right side of the screen.</p>
<p>On the Thor’s controls, use R1 and L1, or right and left on the D-pad or the stick. R2 goes to the next chapter. L2 goes back to where this one began, and then to the one before.</p>
<p>A book you have just opened offers to skip to chapter one, past the title page, the preface and whatever else comes first. The button is on the bottom screen. If that screen is off, or you read on it, the button shows on the page for a few seconds, and again whenever you open the menu.</p>'''),
 ('adding', 'Adding your books', '''
<p class="first">On the shelf, choose Add books, or press X. Pick EPUB and PDF files from this device, an SD card or Google Drive. You can pick several at once.</p>
<p>From a file manager or a browser you can also open or share a book straight to Deus. It keeps its own copy, so moving or deleting the original later does no harm.</p>'''),
 ('order', 'Arranging your shelf', '''
<p class="first">Choose All books on the shelf to see them side by side. Hold a finger on a book until it comes loose, drag it where you want it, and let go. The shelf and the bottom screen follow your order, and it stays that way. A new book goes in front.</p>
<p>You can also have them by title, by author, or with the ones you read last in front. My order brings your own back.</p>
<p>With the buttons, press Y on a book and choose Move it on the shelf. The D-pad moves it, A puts it down, and B puts everything back.</p>'''),
 ('free', 'The free library', '''
<p class="first">Choose Free library on the shelf. It has more than 77,000 free books from Project Gutenberg, nearly all of them out of copyright. Go through its shelves, or type a title or an author, and press Add. The book comes over the internet and lands on your own shelf.</p>
<p>Nothing else in Deus goes online. Your own books never leave this device.</p>'''),
 ('listen', 'Listening', '''
<p class="first">Tap the middle of the page and choose Listen, or press the stick in. A voice reads to you from this page on. It lights up each word as it says it, and turns the pages. To start at a certain word, hold a finger on it and choose Listen.</p>
<p>The buttons for it are on the bottom screen. If you keep that screen for something else, they show on the top one for a few seconds instead. Pause, and they stay.</p>
<p>While it reads, A pauses it, and B stops it. Left and right go a sentence back or on. Up and down change the speed.</p>
<p>It goes on when you close Deus, open another app or turn the screen off. To pause it then, or to stop it, pull down the notifications at the top of the screen. When you open Deus again, it is on the page that is being read.</p>
<p>Tap the voice’s name to choose another voice, or to add an audiobook of your own, in one sound file or many. With your own files the words don’t light up, because a file doesn’t say which word is being read.</p>
<p>In a Bible the voice leaves out the little verse numbers. They stay on the page. Other numbers are read as usual.</p>
<p>The voices are made on the device and speak English. For a book in another language Deus uses the voice from Android’s settings, if it has one.</p>'''),
 ('notes', 'Highlights and notes', '''
<p class="first">Hold a finger on a word, and drag to the last one you want. Pick a color to highlight the words, or choose Note to write something about them. The two dots move the ends.</p>
<p>Tap a highlight to change its color, write or edit its note, or delete it. A dot at its end means that there is a note.</p>
<p>Annotations in the menu lists what you marked in this book. Annotations on the shelf lists all your books that have any, with everything you marked. Tap one to go to its page.</p>'''),
 ('screens', 'Top screen, bottom screen', '''
<p class="first">Read on the top screen, and the bottom one shows the book’s cover, with your page, your reading time and the chapter beside it, and buttons for listening. While no book is open it shows your shelf. Tap a book there and it opens on the top screen.</p>
<p>To keep the bottom screen for something else, choose Bottom screen on the shelf or in the menu, and leave it free.</p>
<p>To read on the other screen, press Select. The book opens there at the same place, set afresh for its size. Each screen remembers how many words you want on a page, and whether you like one page or two.</p>'''),
 ('time', 'Your place and your time', '''
<p class="first">Deus keeps your place in every book, and counts the time you spend with it. Both are on the shelf, under the title. The clock runs only while the book is open, and it stops when nothing has been touched for five minutes.</p>'''),
 ('books', 'How books look', '''
<p class="first">Choose Settings on the shelf to change the cover of a book. You can use a photo of your own: drag it into place, pinch to enlarge it, darken it, and print the title over it. Or give the book plain cloth. You can also pick the color of its binding, and change its title and author.</p>
<p>Deus keeps the cover the book came with, so you can always go back to it.</p>'''),
 ('look', 'How pages look', '''
<p class="first">While you read, press Y, or tap the middle of the page and choose Pages. Set how many words you want on a page, and the letters grow or shrink to fit. There are also papers and typefaces to choose from, and settings for spacing, margins and paragraphs. The same choices are in Settings on the shelf.</p>
<p>A look can be for all your books, or for one book only. Up and down on the D-pad change the number of words without opening anything.</p>
<p>Night and Black suit a dark room, and Black is the easiest on the battery.</p>'''),
 ('pdf', 'About PDFs', '''
<p class="first">A PDF keeps the exact page its maker drew, so its words can’t be reset to fit. Deus trims the white margins to make them as large as it can.</p>
<p>To read close up, press Up or double-tap a page. Down then walks you through it, across to the facing page and over the leaf. B steps back again. You can also pinch, and drag to move about.</p>
<p>If the pages pair up wrongly, open the menu, choose Pages, and switch the side the first page sits on. An EPUB of the same book will always read better on a small screen.</p>'''),
 ('buttons', 'The buttons', '''
<table>
<tr><td>R1, L1</td><td>Next page, previous page</td></tr>
<tr><td>R2, L2</td><td>Next chapter, back a chapter</td></tr>
<tr><td>Up, down</td><td>Fewer or more words on a page. In a PDF: closer, then on</td></tr>
<tr><td>A</td><td>Menu</td></tr>
<tr><td>B</td><td>Back</td></tr>
<tr><td>X</td><td>Contents</td></tr>
<tr><td>Y</td><td>How pages look</td></tr>
<tr><td>Stick, pressed in</td><td>Listen, or pause</td></tr>
<tr><td>Select</td><td>Other screen</td></tr>
</table>'''),
]
TIME = ('time', 'Your place and your time', '''
<p class="first">Deus keeps your place in every book, and counts the time you spend with it. Both are on the shelf, under the title. The clock runs only while the book is open, and it stops when nothing has been touched for five minutes.</p>''')
LOOKS = '''
<p class="first">Choose Settings on the shelf to change the cover of a book. You can use a photo of your own: drag it into place, enlarge it, darken it, and print the title over it. Or give the book plain cloth. You can also pick the color of its binding, and change its title and author.</p>
<p>Deus keeps the cover the book came with, so you can always go back to it.</p>'''
FREE = 'It has more than 77,000 free books from Project Gutenberg, nearly all of them out of copyright. Go through its shelves, or type a title or an author, and press Add.'

phone = [
 ('turning', 'Turning pages', '''
<p class="first">Take hold of this page near its edge and draw it across. It bends as it comes, and it goes back if you let go too soon. A quick flick turns it, and so does a tap near the left or right side of the screen. A tap in the middle opens the menu.</p>
<p>Turn the phone on its side to see two pages at once.</p>
<p>A book you have just opened offers to skip to chapter one, past the title page, the preface and whatever else comes first. The button shows for a few seconds, and again whenever you open the menu.</p>'''),
 ('adding', 'Adding your books', '''
<p class="first">On the shelf, tap Add books, and pick EPUB and PDF files from the phone. You can pick several at once. Deus keeps its own copy, so moving or deleting the original later does no harm.</p>
<p>If a book is on another device, send it to your phone first, by email or AirDrop for example, and save it to Files. Then you can pick it here.</p>'''),
 ('order', 'Arranging your shelf', '''
<p class="first">Choose All books on the shelf to see them side by side. Hold a finger on a book until it comes loose, drag it where you want it, and let go. It stays that way. A new book goes in front.</p>
<p>You can also have them by title, by author, or with the ones you read last in front. My order brings your own back.</p>'''),
 ('free', 'The free library', f'''
<p class="first">Choose Free library on the shelf. {FREE}</p>
<p>A web app isn’t allowed to fetch the book itself, so it takes two steps: your browser downloads it, and then you pick it from your downloads. Deus leads you through it.</p>'''),
 ('listen', 'Listening', '''
<p class="first">Tap the middle of the page and choose Listen. A voice reads to you from this page on. It lights up each word as it says it, and turns the pages. To start at a certain word, hold a finger on it and choose Listen.</p>
<p>The first time, Deus asks to fetch its voices. That is one download of about 75 MB, so do it on Wi-Fi. After that they are made on the phone itself and need no internet.</p>
<p>Tap the voice’s name to choose another one, or to add an audiobook of your own, in one sound file or many. With your own files the words don’t light up, because a file doesn’t say which word is being read.</p>
<p>In a Bible the voice leaves out the little verse numbers. They stay on the page.</p>
<p>The reading goes on when you leave Deus or lock the phone. To have it pause instead, tap the voice’s name and choose that further down. If you hear nothing, turn the volume up.</p>
<p>The voices speak English. For a book in another language Deus uses a voice that came with your phone, if there is one. That one pauses when you leave Deus.</p>'''),
 ('notes', 'Highlights and notes', '''
<p class="first">Hold a finger on a word, and drag to the last one you want. Pick a color to highlight the words, or choose Note to write something about them. The two dots move the ends.</p>
<p>Tap a highlight to change its color, write or edit its note, or delete it. A dot at its end means that there is a note.</p>
<p>Annotations in the menu lists what you marked in this book. Annotations on the shelf lists all your books that have any, with everything you marked. Tap one to go to its page.</p>'''),
 TIME,
 ('books', 'How books look', LOOKS),
 ('look', 'How pages look', '''
<p class="first">While you read, tap the middle of the page and choose Pages. Set how many words you want on a page, and the letters grow or shrink to fit. There are also papers and typefaces to choose from, and settings for spacing, margins and paragraphs. The same choices are in Settings on the shelf.</p>
<p>A look can be for all your books, or for one book only. Night and Black suit a dark room, and Black is the easiest on the battery.</p>'''),
 ('pdf', 'About PDFs', '''
<p class="first">A PDF keeps the exact page its maker drew, so its words can’t be reset to fit. Deus trims the white margins to make them as large as it can.</p>
<p>To read close up, double-tap a page or spread two fingers, and drag to move about. An EPUB of the same book will always read better on a small screen.</p>'''),
 ('where', 'Where your books are', '''
<p class="first">Your books, your notes and your places are kept on this phone and nowhere else. Deus sends nothing to anyone, and works without internet once it has been opened.</p>
<p>It also means that they aren’t on your other devices, and that deleting the Deus icon deletes them too. Keep the original files.</p>'''),
]

desk = [
 ('turning', 'Turning pages', '''
<p class="first">Take hold of this page near its edge with the mouse and draw it across. It bends as it comes, and it goes back if you let go too soon. A click near the left or right side turns it as well, and so do the wheel, the arrow keys and the space bar. A click in the middle opens the menu.</p>
<p>A book you have just opened offers to skip to chapter one, past the title page, the preface and whatever else comes first. The button shows for a few seconds, and again whenever you open the menu.</p>'''),
 ('adding', 'Adding your books', '''
<p class="first">Drag EPUB and PDF files onto the window, or press Add books on the shelf and pick them. You can add several at once. Deus keeps its own copy, so moving or deleting the original later does no harm.</p>
<p>Once Deus is installed, you can also right-click a book in its folder and open it with Deus Book Reader.</p>'''),
 ('order', 'Arranging your shelf', '''
<p class="first">Press the four squares on the shelf to see all your books side by side, and drag them where you want them. They stay that way. A new book goes in front.</p>
<p>You can also have them by title, by author, or with the ones you read last in front. My order brings your own back.</p>'''),
 ('free', 'The free library', f'''
<p class="first">Choose Free library on the shelf. {FREE} The book comes over the internet and lands on your own shelf.</p>
<p>In a browser it takes one step more, because a web page isn’t allowed to fetch the book itself. Deus leads you through it.</p>'''),
 ('listen', 'Listening', '''
<p class="first">Click the middle of the page and choose Listen, or press P. A voice reads to you from this page on. It lights up each word as it says it, and turns the pages. To start at a certain word, right-click it and choose Listen.</p>
<p>While it reads, Enter pauses it, and Escape stops it. Left and right go a sentence back or on. Up and down change the speed. It goes on when you use another window, and even when you close this one. Open Deus again to see it or to stop it.</p>
<p>Click the voice’s name to choose another voice, or to add an audiobook of your own, in one sound file or many. With your own files the words don’t light up, because a file doesn’t say which word is being read.</p>
<p>In a Bible the voice leaves out the little verse numbers. They stay on the page.</p>
<p>The voices are made on this computer and speak English. For a book in another language Deus uses a voice of the computer’s own, if it has one.</p>'''),
 ('notes', 'Highlights and notes', '''
<p class="first">Hold the mouse button down on a word until it is marked, and drag to the last one you want. Or right-click the word, and move the two dots. Pick a color to highlight the words, or choose Note to write something about them.</p>
<p>Click a highlight to change its color, write or edit its note, or delete it. A dot at its end means that there is a note.</p>
<p>Annotations in the menu lists what you marked in this book. Annotations on the shelf lists all your books that have any, with everything you marked. Click one to go to its page.</p>'''),
 TIME,
 ('books', 'How books look', LOOKS),
 ('look', 'How pages look', '''
<p class="first">While you read, press T, or click the middle of the page and choose Pages. Set how many words you want on a page, and the letters grow or shrink to fit. There are also papers and typefaces to choose from, and settings for spacing, margins and paragraphs. The same choices are in Settings on the shelf.</p>
<p>A look can be for all your books, or for one book only. In a narrow window Deus shows one page instead of two.</p>'''),
 ('pdf', 'About PDFs', '''
<p class="first">A PDF keeps the exact page its maker drew, so its words can’t be reset to fit. Deus trims the white margins to make them as large as it can.</p>
<p>To read close up, double-click a page, or hold Ctrl and turn the wheel. Then the wheel moves you about, and Escape leads back out.</p>
<p>If the pages pair up wrongly, open the menu, choose Pages, and switch the side the first page sits on.</p>'''),
 ('where', 'Where your books are', '''
<p class="first">Your books, your notes and your places are kept on this computer and nowhere else. Deus sends nothing to anyone, and only the free library needs the internet. It also means that they aren’t on your other devices.</p>'''),
 ('keys', 'The keys', '''
<table>
<tr><td>Right, left</td><td>Next page, previous page</td></tr>
<tr><td>[ and ]</td><td>Back a chapter, next chapter</td></tr>
<tr><td>Up, down</td><td>Fewer or more words on a page</td></tr>
<tr><td>Home, End</td><td>The cover, the last page</td></tr>
<tr><td>M</td><td>Menu</td></tr>
<tr><td>C</td><td>Contents</td></tr>
<tr><td>T</td><td>How pages look</td></tr>
<tr><td>P</td><td>Listen, or pause</td></tr>
<tr><td>F11</td><td>The whole screen</td></tr>
<tr><td>Escape</td><td>Back</td></tr>
</table>'''),
]
css = '''body{line-height:1.45}
h1{font-weight:400;font-size:1.9em;text-align:center;letter-spacing:.12em;margin:32% 0 .8em}
.sub{text-align:center;font-style:italic;text-indent:0}
h2{font-weight:400;font-size:1.42em;margin:1.5em 0 .5em;break-after:avoid}
h2:first-child{margin-top:0}
p{margin:0;text-indent:1.4em}
p.first{text-indent:0}
#turning + p.first::first-letter{float:left;font-size:3.25em;line-height:.8;padding:.06em .07em 0 0}
table{border-collapse:collapse;margin:.3em 0 1em;width:100%}
td{padding:.19em 0;vertical-align:top;border-bottom:1px solid #b9a888}
td:first-child{white-space:nowrap;padding-right:1.2em;font-style:italic}
'''
page = lambda t, b: f'''<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en"><head><title>{t}</title><link rel="stylesheet" href="s.css"/></head><body>{b}</body></html>'''
X = 'application/xhtml+xml'
def files(sections, name): return {
 'OEBPS/s.css': css,
 'OEBPS/title.xhtml': page('Start Here', '<h1>START HERE</h1><p class="sub">How Deus works, in a few pages</p>'),
 'OEBPS/guide.xhtml': page('Start Here', ''.join(f'<h2 id="{i}">{t}</h2>{b}' for i, t, b in sections)),
 'OEBPS/nav.xhtml': page('Contents', '<nav epub:type="toc"><ol>' + ''.join(f'<li><a href="guide.xhtml#{i}">{t}</a></li>' for i, t, _ in sections) + '</ol></nav>'),
 'OEBPS/book.opf': f'''<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">{name}</dc:identifier><dc:title>Start Here</dc:title><dc:creator>Deus Book Reader</dc:creator><dc:language>en</dc:language><meta property="dcterms:modified">2026-12-30T00:00:00Z</meta></metadata>
<manifest><item id="css" href="s.css" media-type="text/css"/><item id="t" href="title.xhtml" media-type="{X}"/><item id="g" href="guide.xhtml" media-type="{X}"/><item id="nav" href="nav.xhtml" media-type="{X}" properties="nav"/></manifest>
<spine><itemref idref="t"/><itemref idref="g"/></spine></package>''',
}
stamp = (2026, 12, 30, 0, 0, 0)
for to, sections, name in (('web/guide.epub', sections, 'deus-start-here'), ('alone/guide-phone.epub', phone, 'deus-start-here-phone'), ('alone/guide.epub', desk, 'deus-start-here-computer')):
    with zipfile.ZipFile(os.path.join(here, '..', to), 'w') as z:
        def put(name, data, how):
            i = zipfile.ZipInfo(name, stamp); i.compress_type = how; z.writestr(i, data)
        put('mimetype', 'application/epub+zip', zipfile.ZIP_STORED)
        put('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>', zipfile.ZIP_DEFLATED)
        for k, v in files(sections, name).items(): put(k, v, zipfile.ZIP_DEFLATED)
