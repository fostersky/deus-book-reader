# Deus Book Reader

An offline EPUB and PDF reader for the AYN Thor. Two facing pages, a real page turn, either screen.

![A book open on the top screen; its cover, page, reading time and chapter on the bottom screen](docs/preview.jpg)

- Fits either screen, with two pages side by side and a page that bends and turns under your finger.
- While you read on top, the bottom screen shows the cover, title, author, page, reading time and chapter.
- Keeps your page and your reading time for each book.
- Gives a book the cover you want: a photo of your own, or plain cloth with its name on it.
- Sets the pages the way you like them, down to how many words are on each one, for every book or for one.
- Asks for no permissions and never goes online.

![Settings: a photo as the cover of a book, and the pages with a chosen number of words](docs/settings.jpg)

To install it, download the APK from [Releases](../../releases) on the Thor and open it. It needs Android 8 or later.

## Where things are

| Folder | What it holds |
| --- | --- |
| `android/` | The Android side: one activity, the window on the bottom screen, the book storage, and the class that serves files to the page. No permissions requested. |
| `web/` | The app itself: shelf, reader, page-turn drawing, EPUB and PDF engines, fonts. |
| `guide/` | Source of the "Start Here" book that appears on first launch. |
| `art/` | Draws the app icon. |
| `dev/` | Desktop test server and test scripts. `dev/shell/` runs the Android classes without Android. |

How it fits together:

- `MainActivity.java` shows a full-screen WebView. Every request the page makes is answered from inside the
  app by `Router.java`; nothing goes to the network.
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
- `web/js/clock.js` counts reading time. The total is saved with the book's place, in its `state.json`.

## Building

Needs Linux with `javac` and the Ubuntu packages `aapt apksigner zipalign dalvik-exchange`, plus an Android 34
`android.jar`, which is part of the Android SDK.

    ANDROID_JAR=/path/to/android.jar ./build.sh

The signed app is written to `out/DeusBookReader.apk`. For an update, raise `versionCode` and `versionName` in
`android/AndroidManifest.xml` first.

The code is converted with `dx`, so the Java must stay at version 8 without lambdas.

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

    javac -d out/dev dev/DevServer.java android/java/app/deus/reader/Library.java android/java/app/deus/reader/Router.java

The test scripts in `dev/` expect that server and look for test books in `/tmp/books`. `makepdfs.mjs` and `hostile.py`
make some of them. The others are free books from Standard Ebooks, Project Gutenberg and the EPUB 3 samples, and are
not included.

For the bottom screen, open `http://127.0.0.1:<port>/app/lower.html` in a second tab of the same browser. The two
tabs talk to each other as the two screens do. `dev/two.mjs` sets this up for the test scripts.

Checked this way, at both Thor screen sizes and in Chromium 110 as well as a current one: opening, turning, jumping,
adding, removing, settings, covers, passwords, links, damaged files, the reading clock, both screens together, updating
from 1.0 and from 1.1, and random impatient button-mashing.

`dev/shell/run.sh <android.jar>` runs `MainActivity` and `LowerScreen` against stand-ins for Android's own classes:
choosing the right screen, showing and losing the bottom window, moving between screens, opening from the icon,
fetching a photo for a cover, and the buttons.

Not checked: the app running on Android itself. Stand-ins only show that the code does what was intended, not that a
real Thor behaves as expected. The pickers for books and photos have only been read, never run.

## Versions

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

The book in the pictures is G. K. Chesterton's *Orthodoxy*, in the free edition by Standard Ebooks.
