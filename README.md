# Deus Book Reader

An EPUB and PDF reader for the AYN Thor, for iPhones and iPads, and for computers. Two facing pages, a real page turn, and a
voice that reads to you.

![A book open on the top screen; its cover, page, reading time and chapter on the bottom screen](docs/preview.jpg)

- Fits either screen, with two pages side by side and a page that bends and turns under your finger.
- While you read on top, the bottom screen shows the cover, title, author, page, reading time and chapter.
- Keeps your page and your reading time for each book.
- Puts your books in the order you want: drag them, or sort them by title, author or what you read last.
- Skips to chapter one, past the title page, the preface and whatever else comes first.
- Gives a book the cover you want: a photo of your own, or plain cloth with its name on it.
- Sets the pages the way you like them, down to how many words are on each one, for every book or for one.
- Reads a book aloud with an AI voice that runs on the device itself, lights up each word as it is said, and turns
  the pages. In a Bible it leaves out the verse numbers. Or plays an audiobook of your own beside the book.
- Goes on reading when you close it, open another app or turn the screen off.
- Highlights in four colors, notes, and one list of everything you marked in all your books.
- Has a free library inside: more than 77,000 books from Project Gutenberg, with an Add button on each.
- Goes online for that library only. Everything else works without internet, and nothing asks for a permission.

![A page being read aloud with one word lit up, and the choice of voices](docs/listening.jpg)

![Words chosen with a finger, and the list of annotations from every book](docs/annotations.jpg)

![A book being dragged to another place on the shelf, and the button that skips to chapter one](docs/arranging.jpg)

![The free library: shelves of books, each with an Add button](docs/free-library.jpg)

![Settings: a photo as the cover of a book, and the pages with a chosen number of words](docs/settings.jpg)

![Deus on a computer and on a phone](docs/everywhere.jpg)

## Getting it

- **AYN Thor**, or anything else with Android 8 or later: download the APK from [Releases](../../releases) and open it.
- **iPhone and iPad**, with iOS 16.4 or later: open <https://fostersky.github.io/deus-book-reader/> in Safari, tap Share, then
  Add to Home Screen, and open Deus from its icon. After that it works without internet.
- **Windows 10 or later:** download the installer from [Releases](../../releases) and open it. It isn't signed by a company
  Windows knows, so Windows may warn; choose More info, then Run anyway.
- **Mac with an Apple chip**, macOS 13 or later: download the zip from [Releases](../../releases), open it, and drag Deus into
  Applications. macOS blocks it the first time, because it isn't from a registered developer. Go to System Settings,
  Privacy & Security, scroll down and press Open Anyway.
- **Any other computer:** open the address above in Chrome, Edge or Safari.

Each device keeps its own books, places and notes. Nothing is sent anywhere.

What differs from the Thor: there is no second screen. Phones have fourteen AI voices of their own, with other names. The Thor's take
more memory than a web page may use on a phone, and these take a seventh of it. They are fetched once, about 75 MB, the first time you
press Listen. On a computer the AI voices are the same as on the Thor; one that is too slow for them gets the phones' when you open the
address above once with `?voices=light` behind it. In a browser, and so on an iPhone, a free book takes two steps,
because a web page isn't allowed to fetch it by itself.

## Where things are

| Folder | What it holds |
| --- | --- |
| `android/` | The Android side: one activity, the window on the bottom screen, the book storage, the voice, the downloads, and the class that serves files to the page. |
| `web/` | The app itself: shelf, reader, page-turn drawing, EPUB and PDF engines, listening, free library, fonts. |
| `alone/` | What takes Android's place on phones and computers: the storage, the voices, and the pages inside the books. |
| `desk/` | The program for Windows and Mac around it, and the installer for Windows. |
| `voice/` | Fetches the voice and its engine, and makes the files that say how words are pronounced. |
| `free/` | Makes the list of free books that comes with the app. |
| `guide/` | Source of the "Start Here" book that appears on first launch. |
| `art/` | Draws the app icon. |
| `dev/` | Desktop test server and test scripts. `dev/shell/` runs the Android classes without Android. |

How it fits together:

- `MainActivity.java` shows a full-screen WebView. Every request the page makes is answered from inside the
  app by `Router.java`; the page and the books in it have no way to the network.
- `Gutenberg.java` is the only class that goes online. It fetches covers and books from www.gutenberg.org, when
  somebody looks through the free library. `web/js/free.js` is that screen and `catalog.js` searches its list.
- `Library.java` keeps each book in its own folder, named after the file's own fingerprint, so adding a book
  twice finds the first copy and its place. A cover of your own never replaces the one the book came with.
- `web/js/chapter.js` and `painter.js` let the browser lay out an EPUB chapter in columns, then paint each
  column onto paper as a page. `stage.js` bends and lights those pages when they turn.
- `web/js/reader.js` is the open book: turning, dragging, zooming, remembering the place.
- `LowerScreen.java` is the window on the bottom screen while Deus is on the top one. It shows `web/lower.html` and
  never takes the buttons away from the book. `web/js/below.js` decides what it says; `web/js/lower.js` draws it and
  sends touches back. The setting is `lower` in `web/js/settings.js`.
- `web/js/studio.js` is the Settings screen. `jacket.js` draws the covers made there, and `pagelook.js` holds the
  controls for how pages look, which the reading menu uses too. `settings.js` keeps those looks, for all books or for
  one.
- `web/js/epubbook.js` works out the size of the letters from the number of words asked for: it measures the longest
  chapter once and goes by that, so the number is close but not exact.
- `web/js/speech.js` cuts a book into passages. `say.js` turns them into sounds, with the help of a dictionary, a tagger
  that tells "a tear" from "to tear" (`tagger.js`), and a guesser for words that are in no dictionary (`guesser.js`).
  `Narrator.java` and `Voice.java` make speech of the sounds, and say when each one begins and ends.
- `web/js/teller.js` plays that speech, lights up the words and turns the pages. `tape.js` plays an audiobook instead, and
  `listen.js` is the player and everything that can be set about it. Books that aren't in English are read by
  Android's own voice (`Speaker.java`).
- `web/js/verses.js` finds the numbers of Bible verses, so that the voice leaves them out. It goes by how a book marks them,
  by whether they are raised or smaller than the words, and by whether they count up. What it isn't sure of is read.
- `web/js/begin.js` works out where chapter one is, from the contents or else from the headings, and is the button that
  skips to it.
- `web/js/arrange.js` is the order of the shelf, and moving a book about with a finger or the D-pad.
- `web/js/notes.js` is highlighting and notes: choosing words with a finger, the ink that is painted onto the pages, and
  the lists. They are kept in `notes.json` beside each book, by their place in the text, so they move with it.
- `Reading.java` keeps the voice going with the screen off, in the background, and when Deus is closed. It is the notification with the
  cover and the buttons. When the window goes while a book is being read, `MainActivity` leaves the page running without one
  (`keepPage`), and the next window takes it over (`takePage`). It ends when the book does, when it is stopped, or after half an hour
  of pause. On a computer `desk/main.mjs` does the same with its window. The setting is `goesOn` in `web/js/settings.js`.
- `alone/` lets the same `web/` run without Android. `alone.js` offers the page everything that `MainActivity.java` offers it on the Thor,
  `store.js` keeps the books in the browser's own database, and `sw.js`, a service worker, hands out what is inside them and
  makes the app open without a connection. `speech.js` runs the voices with WebAssembly, `live.js` speaks with a voice of the
  device. `around.js` adds the mouse's wheel, dropped files, and the page about the Home Screen.
- Phones, and Safari on a Mac, get the light voices (`alone/light.js`). Those are given words, not sounds, so `web/js/plain.js` writes out
  numbers and short forms first, with the help of `say.js`. They don't tell which word they are at either. `alone/ear.js` finds that out
  by listening: a small network names the sound of every hundredth of a second, and the likeliest way through them says where each word
  begins. `voice/ear.py` taught it with speech of the Thor's voices, which do know their times.
- When a sound ends on an iPhone that is locked, no other can begin. So there every passage goes on with two seconds of silence, and the
  next begins inside it (`tail` in `web/js/teller.js`).
- Nothing inside a book may run a script, in any edition. On the Thor and in Chrome the frame it is laid out in forbids it. Safari
  doesn't ask the service worker for pages in such a frame, so there the pages forbid it themselves (`answer.js`).
- `desk/main.mjs` is a window (Electron) around the same pages. It runs the voice in a process of its own (`voice.mjs`), without a
  browser in between, and falls back to WebAssembly when a computer can't do that. It lets the page fetch free books.
- `web/js/clock.js` counts reading time. The total is saved with the book's place, in its `state.json`.

## Building

Needs Linux with `javac` and the Ubuntu packages `aapt apksigner zipalign dalvik-exchange`, plus an Android 34
`android.jar`, which is part of the Android SDK. The voice and its engine are too big for this repository. Fetch them
once, about 670 MB; that takes `curl`, `unzip` and Python with `numpy` and `onnx`:

    voice/get.sh

Then build:

    ANDROID_JAR=/path/to/android.jar ./build.sh

The signed app is written to `out/DeusBookReader.apk`. For an update, raise `versionCode` and `versionName` in
`android/AndroidManifest.xml` first.

The code is converted with `dx`, so the Java must stay at version 8 without lambdas.

### Phones and computers

    npm install
    node dev/site.mjs                 # the website, into out/site
    node dev/desk.mjs win mac         # the programs, into out/desk

The website is plain files and can lie in any folder of any web server that offers https. The voices are put in when `voice/get.sh` has
fetched the Thor's and `voice/light.sh` the phones'; the second needs Python with `numpy`, `coremltools` and `gguf`. For the programs you need `makensis` (the package `nsis`) and, for the Mac,
[rcodesign](https://github.com/indygreg/apple-platform-rs), all on Linux. `python3 guide/build.py` writes the three guides, and
`node art/alone.mjs` draws the icons.

### The signing key

Android only installs an update over the app when both were signed with the same key. That key is not in this
repository, and `.gitignore` keeps it out. To build an update, put `deus-release.keystore` and a file named
`keystore.pass`, holding its password, in `android/`.

Without them `build.sh` makes a new key. An app signed with that one only installs after the old app is removed, and
removing it deletes the books on its shelf.

## Testing

The scripts need Node 21.2 or later and Playwright:

    npm install && npx playwright install chromium

`dev/serve.sh <port> <books...>` runs the app in a desktop browser at `http://127.0.0.1:<port>/app/index.html`,
using the same storage and file-serving classes as the app on the Thor. Compile the server first:

    voice/get.sh && dev/engine.sh
    javac -d out/dev -cp out/engine/classes dev/DevServer.java android/java/app/deus/reader/{Library,Router,Voice,Narrator,Gutenberg}.java

`dev/engine.sh` makes the voice speak on a desktop, on 64-bit Linux only. With `DEUS=-Ddeus.quick=true` in front of
`dev/serve.sh` the voice is silent and takes no time, which is what most of the listening tests want. With
`DEUS=-Ddeus.gutenberg=http://127.0.0.1:8300` free books come from `dev/gutenberg.mjs`, a stand-in for the real site.

The test scripts in `dev/` expect that server and look for test books in `/tmp/books`. `makepdfs.mjs` and `hostile.py`
make some of them. The others are free books from Standard Ebooks, Project Gutenberg and the EPUB 3 samples, and are
not included.

For the bottom screen, open `http://127.0.0.1:<port>/app/lower.html` in a second tab of the same browser. The two
tabs talk to each other as the two screens do. `dev/two.mjs` sets this up for the test scripts.

Checked this way, at both Thor screen sizes and in Chromium 110 as well as a current one: opening, turning, jumping,
adding, removing, settings, covers, passwords, links, damaged files, the reading clock, both screens together, the player,
audiobooks, the free library, highlights and notes, arranging the shelf, verse numbers, finding chapter one, updating from
every earlier version, and random impatient button-mashing.

The voice was checked by letting a speech recognizer write down nine minutes of it, in all twelve voices: 0.7% of the words
came out differently, all of them names or other spellings of the same word. Nine words out of ten lit up between 0.08
seconds before and 0.16 seconds after they were said.

The fourteen voices for phones were checked with a smaller recognizer, all with the same eight sentences: 1.7 to 3.5% of the words came
out differently, most of them the same rare words for every voice. Half of the words light up within 0.03 seconds of where the recognizer
heard them, nine out of ten within 0.08. UTMOS, a program that rates how natural speech sounds, gives these voices 4.1 to 4.5 out of 5,
and those of the Thor 4.3. In a browser on a slow computer they took 0.6 seconds of work for every second of speech, on one core, and
190 MB of memory.

`dev/shell/run.sh <android.jar> <app.apk> <address of the stand-in site> <folder with audio>` runs the app's Android classes
against stand-ins for Android's own: choosing the right screen, showing and losing the bottom window, moving between
screens, opening from the icon, fetching a photo for a cover, the buttons, the voice as packed in the finished app,
audiobook files, free downloads, and the screen going off. `dev/tape.mjs` says what has to be in the folder.

Not checked: the app running on Android itself. Stand-ins only show that the code does what was intended, not that a
real Thor behaves as expected. The pickers for books, photos and audio have only been read, never run. The app has not
yet fetched a book from the real Project Gutenberg, only from the stand-in; books made with its own tool, ebookmaker, open
and are read out as they should. How fast the voice is on a Thor is an estimate: about half a second of work for every
second of speech.

For phones and computers, build the website, start `node dev/web.mjs`, and run `dev/shelf.mjs` (what stays, offline, audiobooks,
photos, free books, an audiobook that goes on out of sight), `dev/light.mjs` (the voices for phones: fetching them, reading, no gap between
two passages, out of sight, offline), `dev/live.mjs` (a device's own voice, played by a stand-in), `dev/mouse.mjs` (mouse and keys) and
`dev/renew.mjs` and `dev/after.mjs` (a new version takes over). `dev/window.mjs` opens the program itself. They were run in Chromium, at the size of a
phone and of a computer; the pages were also looked at in WebKitGTK, which shares Safari's engine. The program was run on Linux only.
Not checked: a real iPhone, a real Mac, Windows, and with them the installer and the voices those devices bring along.

## Versions

- **1.7 for iPhone and iPad** Fourteen AI voices that sound like people, in place of the phone's own. They light up the words, need no
  internet once they are there, and go on reading when you leave Deus or lock the phone.
- **1.6** Goes on reading when Deus is closed, when another app is in front, and with the screen off. On the Thor the notification
  shows the cover, and buttons to pause, skip and stop. On a computer an icon beside the clock does. On an iPhone this works for
  audiobooks of your own. To have it pause instead, choose that in the settings for listening.
- **1.5 for iPhone, iPad, Windows and Mac** The same app without Android: as a web app for the Home Screen, and as a program for
  computers.
- **1.5** Books can be put in any order by dragging them, or sorted by title, author or what was read last. A button
  skips to chapter one of a book that has just been opened. The voice no longer reads the numbers of Bible verses.
- **1.4** Highlights and notes, for EPUB and PDF, with a list of all of them on the main page. While a book is read aloud,
  the player stays on the bottom screen and leaves the page alone.
- **1.3** Listening: an AI voice reads any book in English aloud, with twelve voices to choose from, and lights up each word
  as it is said; other languages are read by Android's own voice; or add an audiobook of your own. A free library with
  more than 77,000 books from Project Gutenberg. The app grew from 4 MB to 108 MB, nearly all of it the voice.
- **1.2** A Settings screen. Each book can wear a photo or plain cloth, with the binding, title and author of your
  choice. Pages can be set by the number of words on them, with more papers and typefaces, spacing, margins,
  alignment and paragraph styles, for all books or for one. Fixed: the place in a book slipped back a little each time
  the size of the text changed; books made of bare pictures were shown small in a corner.
- **1.1** The bottom screen shows the open book's cover, title, author, page, reading time and chapter, or the shelf.
  Reading time is kept for each book. Fixed: the chapter buttons stuck where a chapter began on a right-hand page;
  the wrong chapter was named on the first page of a file holding several; tables running over a page were
  shrunk; wrapped lines of verse were stretched.
- **1.0** First version.

## Other people's work inside

pdf.js (Apache 2.0), Hyphen (MIT), and the typefaces IM Fell Double Pica, EB Garamond, Alegreya, Alegreya Sans,
Literata and Atkinson Hyperlegible. Their licenses sit beside them in `web/vendor` and `web/fonts`. `npm run vendor`
copies them there again from the packages in `package.json`.

The programs for computers are built with Electron (MIT), which brings Chromium along; the licenses are in the program's folder.

The voice of the Thor and of computers is Kokoro-82M (Apache 2.0) and runs on ONNX Runtime (MIT). The voices of phones are Phonon 31m by
Gradium (Apache 2.0) in its own runtime for browsers (MIT or Apache 2.0); it builds on Pocket TTS and Mimi by Kyutai. `voice/light.py`
says what was changed. Pronunciations come from the dictionaries of misaki
(Apache 2.0), and the tagger learned from spaCy's English model (MIT). `web/voice` holds their licenses and a list of what was
changed.

The free books are Project Gutenberg's. The list of them is made from its catalog, which is in the public domain, in the
copy that DataHub keeps. Nearly all of those books are out of copyright in the United States, and the rest may be given
away there; elsewhere, check the law where you are.
Deus is not connected with Project Gutenberg.

The book in the pictures is G. K. Chesterton's *Orthodoxy*, in the free edition by Standard Ebooks. The covers on the shelf
are from their editions too.
