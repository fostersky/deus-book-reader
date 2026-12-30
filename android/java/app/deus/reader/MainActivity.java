package app.deus.reader;

import android.app.Activity;
import android.app.ActivityOptions;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.MutableContextWrapper;
import android.content.res.AssetFileDescriptor;
import android.content.res.AssetManager;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ImageDecoder;
import android.graphics.Rect;
import android.graphics.drawable.ColorDrawable;
import android.hardware.display.DisplayManager;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.util.Log;
import android.view.Display;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ServiceWorkerClient;
import android.webkit.ServiceWorkerController;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.ByteArrayOutputStream;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.lang.ref.WeakReference;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The window around the reader. The pages themselves live in assets/www; this class gives them the
 * things only Android can: files, both screens, the console's buttons and a full-screen window.
 */
public final class MainActivity extends Activity {

    private static final String TAG = "Deus";
    /** Never reaches the network: every request to it is answered by {@link Router}. */
    static final String HOST = "appassets.androidplatform.net";
    private static final int PICK = 41;
    private static final int PHOTO = 42;
    private static final int AUDIO = 43;
    private static final int PHOTO_SIDE = 2000; // plenty for a cover, on either screen
    private static final String MOVE = "move"; // marks our own step to the other screen

    // Shared by every instance of the activity, since moving between screens makes a new one.
    private static Library library;
    private static Router router;
    private static Narrator narrator;
    private static Speaker speaker;
    private static Gutenberg gutenberg;
    private static final ExecutorService downloads = Executors.newFixedThreadPool(2); // free books on their way
    private static final ExecutorService files = Executors.newSingleThreadExecutor();
    private static final Handler main = new Handler(Looper.getMainLooper());
    private static final List<String> waiting = new ArrayList<String>();
    private static WeakReference<MainActivity> current = new WeakReference<MainActivity>(null);
    private static String photoFor = ""; // the book that a picture is being chosen for
    private static String audioFor = ""; // and the one that sound files are
    private static long iconUsed = -60000; // when Deus was last opened from its icon while already running
    private static Context app;

    // A page that reads aloud stays when its window is closed. The next window takes it over.
    private static final long PAUSED = 30 * 60 * 1000; // how long it is kept while nothing is being read
    private static WebView kept;
    private static volatile String keptBook = "";
    private static String keptSays = "";
    private static int keptDisplay;
    private static int keptDensity;

    private FrameLayout root;
    private WebView web;
    private boolean pageReady;
    private volatile String openBook = "";
    private volatile boolean typing;
    private int displayId;
    private int density;
    private long lastGone;        // when the page view was last closed under us
    private String heading;       // direction the stick or D-pad is held in
    private int held;             // how many times it has repeated
    private boolean leftIn;       // L2 and R2, on controllers that only say how far they are pulled
    private boolean rightIn;
    private boolean triggersAreKeys;
    private long pulled;

    private LowerScreen lower;       // the page on the bottom screen, while Deus is on the top one
    private String lowerSays = "";   // what the app wants shown there; empty to leave that screen alone
    private int lowerFailed;
    private boolean lowerTold;
    private long lowerSince;
    private boolean inFront;
    private boolean moving;
    private boolean staysOn;
    private String screensWere = "";

    // ------------------------------------------------------------------ life

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        app = getApplicationContext();
        if (library == null) {
            if (Build.VERSION.SDK_INT >= 34) Newer.allowOddZipNames();
            final AssetManager assets = getApplicationContext().getAssets();
            library = new Library(getFilesDir());
            narrator = new Narrator(new Voice.Files() {
                @Override
                public ByteBuffer model() throws IOException {
                    AssetFileDescriptor f = assets.openFd("voice/deus.onnx"); // lies in the app as it is, so it can be read in place
                    try {
                        // by way of the file itself: the stream that Android offers for this counts from another
                        // place in some versions
                        FileInputStream in = new FileInputStream(f.getFileDescriptor());
                        try {
                            return in.getChannel().map(FileChannel.MapMode.READ_ONLY, f.getStartOffset(), f.getLength());
                        } finally {
                            in.close();
                        }
                    } finally {
                        f.close();
                    }
                }

                @Override
                public InputStream open(String name) throws IOException {
                    return assets.open("voice/" + name);
                }
            }, Math.max(2, Math.min(4, Runtime.getRuntime().availableProcessors() - 2)));
            speaker = new Speaker(getApplicationContext());
            gutenberg = new Gutenberg(getCacheDir(), Gutenberg.SITE);
            router = new Router(new Router.Assets() {
                @Override
                public InputStream open(String path) throws IOException {
                    return assets.open("www/" + path);
                }
            }, library, narrator, gutenberg);
        }
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        current = new WeakReference<MainActivity>(this);
        displayId = displayNow();
        density = getResources().getConfiguration().densityDpi;

        Window w = getWindow();
        w.setBackgroundDrawable(new ColorDrawable(Color.BLACK));
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = w.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            w.setAttributes(lp);
        }
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        root.addOnLayoutChangeListener(new View.OnLayoutChangeListener() {
            @Override
            public void onLayoutChange(View v, int l, int t, int r, int b, int ol, int ot, int or, int ob) {
                claimEdges();
            }
        });
        setContentView(root);
        hideBars();

        if (saved != null && photoFor.isEmpty()) photoFor = saved.getString("photo", "");
        if (saved != null && audioFor.isEmpty()) audioFor = saved.getString("audio", "");
        String reopen = saved == null ? "" : saved.getString("book", "");
        boolean fits = kept != null && keptDisplay == displayId && keptDensity == density;
        if (kept != null && !fits) { // it was made for the other screen
            reopen = keptBook;
            letGo();
        }
        // opened onto the bottom screen, Deus shows the books there, whatever was open on the top one
        if (SystemClock.elapsedRealtime() - iconUsed < 3000 && isLower(otherDisplay())) reopen = "";
        if (fits) {
            takePage();
        } else {
            openBook = Library.isId(reopen) ? reopen : ""; // known from the start, in case of another move at once
            showPage(reopen);
        }
        if (saved == null) take(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (Intent.ACTION_MAIN.equals(intent.getAction()) && !intent.getBooleanExtra(MOVE, false)) {
            // Android may report the new screen before or after this; onCreate deals with the other order
            iconUsed = SystemClock.elapsedRealtime();
            if (isLower(otherDisplay())) tell("{\"type\":\"home\"}");
        }
        take(intent);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putString("book", openBook);
        out.putString("photo", photoFor); // the app may be closed while the picker is open
        out.putString("audio", audioFor);
    }

    @Override
    protected void onStart() {
        super.onStart();
        inFront = true;
        lowerFailed = 0;
        if (web != null) web.onResume();
        DisplayManager dm = (DisplayManager) getSystemService(DISPLAY_SERVICE);
        if (dm != null) dm.registerDisplayListener(screens, main);
        syncLower();
    }

    @Override
    protected void onStop() {
        super.onStop();
        inFront = false;
        DisplayManager dm = (DisplayManager) getSystemService(DISPLAY_SERVICE);
        if (dm != null) dm.unregisterDisplayListener(screens);
        main.removeCallbacks(screensSettled);
        syncLower();
        if (web != null && !Reading.on()) web.onPause();
    }

    @Override
    protected void onDestroy() {
        main.removeCallbacks(repeat);
        if (current.get() == this) {
            current = new WeakReference<MainActivity>(null);
            if (Reading.going() && pageReady && !isChangingConfigurations()) keepPage();
            else Reading.end(this); // with the page goes the voice
        }
        dropPage();
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean has) {
        super.onWindowFocusChanged(has);
        if (has) {
            hideBars();
            if (web != null) web.requestFocus();
        } else {
            heading = null;
            main.removeCallbacks(repeat);
        }
    }

    /** Moving to the other screen changes size and sharpness at once; a new page view gets both right. */
    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        if (displayNow() != displayId || c.densityDpi != density) recreate();
        else hideBars();
    }

    private void hideBars() {
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            w.setDecorFitsSystemWindows(false);
            WindowInsetsController c = w.getDecorView().getWindowInsetsController();
            if (c != null) {
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                c.hide(WindowInsets.Type.systemBars());
            }
        } else {
            w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    /** While a book is open, a swipe from the very edge of the screen takes hold of a page. */
    private void claimEdges() {
        if (Build.VERSION.SDK_INT < 29 || root == null) return;
        List<Rect> mine = new ArrayList<Rect>();
        if (!openBook.isEmpty()) mine.add(new Rect(0, 0, root.getWidth(), root.getHeight()));
        root.setSystemGestureExclusionRects(mine);
    }

    // ------------------------------------------------------------------ the page

    private void showPage(String book) {
        dropPage();
        pageReady = false;
        ServiceWorkerController.getInstance().setServiceWorkerClient(new ServiceWorkerClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebResourceRequest r) {
                return answer(r); // requests made by the PDF engine's background worker come this way
            }
        });
        web = newPage(new MutableContextWrapper(this)); // so that it can change windows
        web.addJavascriptInterface(new Bridge(), "DeusNative");
        web.setWebViewClient(new Pages());
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        web.loadUrl("https://" + HOST + "/app/index.html"
                + (Library.isId(book) ? "?open=" + book : ""));
        web.requestFocus();
    }

    /** A page view with nothing of the browser left about it. Both screens use one. */
    static WebView newPage(Context c) {
        WebView web = new WebView(c);
        web.setBackgroundColor(Color.BLACK);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setHapticFeedbackEnabled(false);
        web.setOnLongClickListener(new View.OnLongClickListener() {
            @Override
            public boolean onLongClick(View v) {
                return true; // no text-selection handles over the pages
            }
        });
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setGeolocationEnabled(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(false);
        s.setTextZoom(100);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setSafeBrowsingEnabled(false);
        s.setBlockNetworkLoads(true); // only Gutenberg.java goes online, never a page or a book
        s.setMediaPlaybackRequiresUserGesture(false); // the voice goes on from one passage to the next by itself
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        if (Build.VERSION.SDK_INT >= 29) web.setForceDarkAllowed(false);
        if (Build.VERSION.SDK_INT >= 33) s.setAlgorithmicDarkeningAllowed(false);
        else if (Build.VERSION.SDK_INT >= 29) s.setForceDark(WebSettings.FORCE_DARK_OFF);
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                Log.i(TAG, m.message() + " (" + m.sourceId() + ":" + m.lineNumber() + ")");
                return true;
            }
        });
        return web;
    }

    private void dropPage() {
        lowerSays = ""; // whatever it said belonged to the page that is going
        syncLower();
        if (web == null) return;
        WebView old = web;
        web = null;
        pageReady = false;
        root.removeView(old);
        close(old);
    }

    private static void close(WebView old) {
        old.removeJavascriptInterface("DeusNative");
        old.destroy();
    }

    /** The window closes while a book is being read aloud: the page goes on without one, as {@link Reading} lets it. */
    private void keepPage() {
        letGo();
        root.removeView(web);
        kept = web;
        keptBook = openBook;
        keptSays = lowerSays;
        keptDisplay = displayId;
        keptDensity = density;
        web = null;
        pageReady = false;
        ((MutableContextWrapper) kept.getContext()).setBaseContext(app); // or it would hold on to this window
        Log.i(TAG, "closed, and reading on");
    }

    /** Opened again: the page that has been reading comes back, just as it is now. */
    private void takePage() {
        main.removeCallbacks(tired);
        web = kept;
        kept = null;
        openBook = keptBook;
        lowerSays = keptSays;
        pageReady = true;
        ((MutableContextWrapper) web.getContext()).setBaseContext(this);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        web.requestFocus();
    }

    /** Ends a page that has no window. */
    private static void letGo() {
        main.removeCallbacks(tired);
        if (kept == null) return;
        WebView old = kept;
        kept = null;
        Reading.end(app);
        close(old);
    }

    private static final Runnable tired = new Runnable() {
        @Override
        public void run() {
            if (!Reading.going()) letGo();
        }
    };

    static WebResourceResponse answer(WebResourceRequest r) {
        Uri u = r.getUrl();
        String scheme = u.getScheme();
        if ("data".equals(scheme) || "blob".equals(scheme)) return null;
        Router.Reply a;
        try {
            a = HOST.equals(u.getHost())
                    ? router.handle(u.getEncodedPath(), u.getEncodedQuery(), range(r.getRequestHeaders())) : Router.missing();
        } catch (OutOfMemoryError e) {
            Log.w(TAG, "too big to load: " + u.getPath());
            a = Router.missing();
        }
        return new WebResourceResponse(a.mime, a.charset, a.status, a.reason, a.headers, a.body);
    }

    private static String range(Map<String, String> headers) {
        if (headers != null) {
            for (Map.Entry<String, String> h : headers.entrySet()) if ("range".equalsIgnoreCase(h.getKey())) return h.getValue();
        }
        return null;
    }

    private static final class Pages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            return answer(r);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            return !HOST.equals(r.getUrl().getHost()); // books can't lead the app away from itself
        }

        @Override
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            // Usually the system wanting its memory back. Reopen the book, unless the book is the trouble.
            Log.w(TAG, "page view was closed by the system");
            final WebView gone = v;
            main.post(new Runnable() { // after the bottom screen's page has had the same news
                @Override
                public void run() {
                    MainActivity a = current.get();
                    if (gone == kept) letGo();
                    else if (a != null && gone == a.web) a.pageGone();
                }
            });
            return true;
        }
    }

    private void pageGone() {
        long now = SystemClock.elapsedRealtime();
        boolean again = now - lastGone < 30000;
        lastGone = now;
        showPage(again ? "" : openBook);
    }

    static void onMain(Runnable r) {
        main.post(r);
    }

    /** Hands an event to the page, or keeps it until the page is there to hear it. */
    static void tell(final String json) {
        main.post(new Runnable() {
            @Override
            public void run() {
                MainActivity a = current.get();
                if (a != null && a.pageReady && a.web != null) call(a.web, "deus.on(" + json + ")");
                else if (a == null && kept != null) call(kept, "deus.on(" + json + ")");
                else waiting.add(json);
            }
        });
    }

    private static void call(WebView web, String js) {
        web.evaluateJavascript("window.deus&&" + js, null);
    }

    private interface Ask {
        void of(MainActivity a);
    }

    /** Has the window that is there now do something. There is none while a book is read on after Deus was closed. */
    private static void ask(final Ask what) {
        main.post(new Runnable() {
            @Override
            public void run() {
                MainActivity a = current.get();
                if (a != null) what.of(a);
            }
        });
    }

    // ------------------------------------------------------------------ what the page may ask for

    /** Belongs to the page, not to a window, for the page may change windows; see keepPage. */
    public static final class Bridge {
        @JavascriptInterface
        public String list() {
            return library.list();
        }

        @JavascriptInterface
        public void pick() {
            ask(new Ask() {
                @Override
                public void of(MainActivity a) {
                    a.choose();
                }
            });
        }

        @JavascriptInterface
        public void remove(String id) {
            library.remove(id);
        }

        @JavascriptInterface
        public boolean save(String id, String name, String text) {
            return library.saveNote(id, name, text);
        }

        @JavascriptInterface
        public boolean saveCover(String id, String base64) {
            try {
                return library.saveCover(id, Base64.decode(base64, Base64.DEFAULT));
            } catch (IllegalArgumentException e) {
                return false;
            }
        }

        /** A cover of the reader's own making; an empty string brings the book's own cover back. */
        @JavascriptInterface
        public boolean dress(String id, String base64) {
            try {
                return library.dress(id, Base64.decode(base64, Base64.DEFAULT));
            } catch (IllegalArgumentException e) {
                return false;
            }
        }

        /** Lets a picture be chosen for a book's cover. The page hears about it in a "photo" event. */
        @JavascriptInterface
        public void photo(final String id) {
            if (!Library.isId(id)) return;
            ask(new Ask() {
                @Override
                public void of(MainActivity a) {
                    a.choosePhoto(id);
                }
            });
        }

        /** Has Deus's own voice say something. The page hears about it in a "voice" event. */
        @JavascriptInterface
        public void say(String id, String voice, float speed, String sounds) {
            narrator.say(id, voice, speed, sounds, new Narrator.Listener() {
                @Override
                public void said(String id, String reason, long millis) {
                    if (!reason.isEmpty()) Log.w(TAG, "the voice didn't work: " + reason);
                    tellVoice(id, reason, "[]", millis);
                }
            });
        }

        /** The same with the voice Android has for a language. */
        @JavascriptInterface
        public void sayPlain(String id, String lang, float speed, String text) {
            speaker.say(id, lang, speed, text, new Speaker.Listener() {
                @Override
                public void said(String id, String reason, byte[] sound, String marks, long millis) {
                    if (sound != null) narrator.put(id, sound);
                    tellVoice(id, reason, marks, millis);
                }
            });
        }

        @JavascriptInterface
        public void speaks(final String id, String lang) {
            speaker.speaks(lang, new Speaker.Answer() {
                @Override
                public void speaks(boolean yes) {
                    tellVoice(id, yes ? "" : "no", "[]", 0);
                }
            });
        }

        /** Asks Android to let a book be read on with the screen off, for as long as its title isn't empty. */
        @JavascriptInterface
        public void playing(final String title, final String by, final boolean going) {
            main.post(new Runnable() {
                @Override
                public void run() {
                    MainActivity a = current.get();
                    if (title.isEmpty()) Reading.end(app);
                    else Reading.show(app, title, by, going, library.cover(a == null ? keptBook : a.openBook));
                    main.removeCallbacks(tired);
                    // without a window it ends a moment after the book does, when the page has written down where that was
                    if (kept != null && !going) main.postDelayed(tired, title.isEmpty() ? 1500 : PAUSED);
                }
            });
        }

        @JavascriptInterface
        public void hush() {
            narrator.hush();
            speaker.hush();
        }

        @JavascriptInterface
        public void warm() {
            narrator.warm();
        }

        /** Lets sound files be chosen as a book's audiobook. The page hears about it in "audio" events. */
        @JavascriptInterface
        public void pickAudio(final String id) {
            if (!Library.isId(id)) return;
            ask(new Ask() {
                @Override
                public void of(MainActivity a) {
                    a.chooseAudio(id);
                }
            });
        }

        /** Fetches a free book from Project Gutenberg. The page hears about it in "free" events. */
        @JavascriptInterface
        public void fetchFree(final int id) {
            downloads.execute(new Runnable() {
                @Override
                public void run() {
                    bringFree(id);
                }
            });
        }

        /** @param n the number of the file, or -1 for all of them */
        @JavascriptInterface
        public void removeAudio(String id, int n) {
            library.removeAudio(id, n);
        }

        @JavascriptInterface
        public String loadShared(String name) {
            return library.loadShared(name);
        }

        @JavascriptInterface
        public boolean saveShared(String name, String text) {
            return library.saveShared(name, text);
        }

        /** Adds a book that ships inside the app. */
        @JavascriptInterface
        public String addBundled(String name) {
            if (!name.matches("[a-z]+\\.epub")) return "";
            try {
                InputStream in = app.getAssets().open("www/" + name);
                try {
                    return library.add(in, name, null).id;
                } finally {
                    in.close();
                }
            } catch (IOException e) {
                return "";
            }
        }

        @JavascriptInterface
        public String screen() {
            MainActivity a = current.get();
            Display other = a == null ? null : a.otherDisplay();
            return "{\"bottom\":" + (a != null && a.isLower(other)) + ",\"others\":" + (other == null ? 0 : 1) + "}";
        }

        @JavascriptInterface
        public void swapScreen() {
            ask(new Ask() {
                @Override
                public void of(MainActivity a) {
                    a.moveToOtherScreen();
                }
            });
        }

        @JavascriptInterface
        public void keepOn(final boolean on) {
            ask(new Ask() {
                @Override
                public void of(MainActivity a) {
                    if (on == a.staysOn) return;
                    a.staysOn = on;
                    if (on) a.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    else a.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    if (a.lower != null) a.lower.keepOn(on);
                }
            });
        }

        /** What the bottom screen should show, or an empty string to leave it to other apps. */
        @JavascriptInterface
        public void lower(final String json) {
            main.post(new Runnable() {
                @Override
                public void run() {
                    MainActivity a = current.get();
                    String says = json == null ? "" : json;
                    if (a == null) keptSays = says;
                    else a.lowerSays = says;
                    if (a != null) a.syncLower();
                }
            });
        }

        @JavascriptInterface
        public void reading(String id) {
            MainActivity now = current.get();
            if (now == null) keptBook = Library.isId(id) ? id : "";
            else now.openBook = Library.isId(id) ? id : "";
            ask(new Ask() {
                @Override
                public void of(MainActivity a) {
                    a.claimEdges();
                }
            });
        }

        @JavascriptInterface
        public void typing(boolean on) {
            MainActivity a = current.get();
            if (a != null) a.typing = on;
        }

        @JavascriptInterface
        public void openUrl(final String url) {
            ask(new Ask() {
                @Override
                public void of(MainActivity a) {
                    Uri u = Uri.parse(url);
                    String s = u.getScheme();
                    if (!"https".equals(s) && !"http".equals(s) && !"mailto".equals(s)) return;
                    try {
                        a.startActivity(new Intent(Intent.ACTION_VIEW, u).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                    } catch (ActivityNotFoundException e) {
                        Log.w(TAG, "nothing can open links here");
                    }
                }
            });
        }

        @JavascriptInterface
        public void leave() {
            ask(new Ask() {
                @Override
                public void of(MainActivity a) {
                    a.moveTaskToBack(true);
                }
            });
        }

        @JavascriptInterface
        public void ready() {
            ask(new Ask() {
                @Override
                public void of(MainActivity a) {
                    if (a.web == null) return;
                    a.pageReady = true;
                    List<String> now = new ArrayList<String>(waiting);
                    waiting.clear();
                    for (String json : now) call(a.web, "deus.on(" + json + ")");
                }
            });
        }
    }

    // ------------------------------------------------------------------ adding books

    private void choose() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/epub+zip", "application/pdf",
            "application/x-pdf", "application/octet-stream"});
        i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        try {
            startActivityForResult(i, PICK);
        } catch (ActivityNotFoundException e) {
            Intent g = new Intent(Intent.ACTION_GET_CONTENT);
            g.addCategory(Intent.CATEGORY_OPENABLE);
            g.setType("*/*");
            g.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            try {
                startActivityForResult(g, PICK);
            } catch (ActivityNotFoundException none) {
                Log.w(TAG, "no file picker on this device");
            }
        }
    }

    /** Any app that has pictures may answer: the gallery, the file manager, a cloud drive. */
    private void choosePhoto(String id) {
        photoFor = id;
        for (String how : new String[]{Intent.ACTION_GET_CONTENT, Intent.ACTION_OPEN_DOCUMENT}) {
            Intent i = new Intent(how);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("image/*");
            try {
                startActivityForResult(i, PHOTO);
                return;
            } catch (ActivityNotFoundException e) {
                Log.w(TAG, "nothing answers to " + how);
            }
        }
        photoFor = "";
        tellPhoto(id, "nopicker");
    }

    private static void tellPhoto(String id, String reason) {
        tell("{\"type\":\"photo\",\"id\":\"" + id + "\",\"ok\":" + reason.isEmpty() + ",\"reason\":\"" + reason + "\"}");
    }

    private static void tellVoice(String id, String reason, String marks, long millis) {
        tell("{\"type\":\"voice\",\"id\":" + Library.quote(id) + ",\"ok\":" + reason.isEmpty() + ",\"reason\":"
                + Library.quote(reason) + ",\"marks\":" + marks + ",\"ms\":" + millis + "}");
    }

    private void chooseAudio(String id) {
        audioFor = id;
        for (String how : new String[]{Intent.ACTION_OPEN_DOCUMENT, Intent.ACTION_GET_CONTENT}) {
            Intent i = new Intent(how);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("*/*");
            i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"audio/*", "application/ogg", "video/mp4",
                "application/octet-stream"}); // file managers know .m4b by any of these
            i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            try {
                startActivityForResult(i, AUDIO);
                return;
            } catch (ActivityNotFoundException e) {
                Log.w(TAG, "nothing answers to " + how);
            }
        }
        audioFor = "";
    }

    private void bringAudio(final String id, final List<Uri> uris) {
        if (uris.isEmpty() || !Library.isId(id)) return;
        final Context here = this; // holds the permission to read what was picked
        tellAudio(id, "start", "\"total\":" + uris.size());
        files.execute(new Runnable() {
            @Override
            public void run() {
                for (int n = 0; n < uris.size(); n++) {
                    final int index = n;
                    final String[] name = {"Audiobook"};
                    String reason = copy(here, uris.get(n), name, new Copy() {
                        @Override
                        public void take(InputStream in, String called, final long total) throws IOException {
                            library.addAudio(id, in, called, new Part(new long[]{total}) {
                                @Override
                                void at(double part) {
                                    tellAudio(id, "progress", "\"index\":" + index + ",\"part\":" + part);
                                }
                            });
                        }
                    });
                    if (!reason.isEmpty()) {
                        tellAudio(id, "failed", "\"index\":" + n + ",\"name\":" + Library.quote(name[0]) + ",\"reason\":\"" + reason + "\"");
                    }
                }
                tellAudio(id, "end", "\"total\":" + uris.size());
            }
        });
    }

    private static void tellAudio(String id, String stage, String more) {
        tell("{\"type\":\"audio\",\"id\":\"" + id + "\",\"stage\":\"" + stage + "\"," + more + "}");
    }

    private static void bringFree(final int id) {
        final long[] size = {0};
        String reason;
        try {
            Library.Added a = gutenberg.book(id, library, new Part(size) {
                @Override
                void at(double part) {
                    tellFree(id, "progress", "\"part\":" + part);
                }
            }, size);
            tellFree(id, "added", "\"book\":\"" + a.id + "\",\"isNew\":" + a.isNew);
            return;
        } catch (Library.BadBook e) {
            reason = e.reason;
        } catch (IOException e) {
            Log.w(TAG, "the free book didn't arrive", e);
            reason = "damaged";
        } catch (RuntimeException e) {
            Log.w(TAG, "the free book didn't arrive", e);
            reason = "damaged";
        }
        tellFree(id, "failed", "\"reason\":\"" + reason + "\"");
    }

    private static void tellFree(int id, String stage, String more) {
        tell("{\"type\":\"free\",\"id\":" + id + ",\"stage\":\"" + stage + "\"," + more + "}");
    }

    private void bringPhoto(final String id, final Uri uri) {
        final Context here = this; // holds the permission to read what was picked
        files.execute(new Runnable() {
            @Override
            public void run() {
                String reason;
                try {
                    reason = library.savePhoto(id, readPhoto(here, uri)) ? "" : "nospace";
                } catch (SecurityException e) {
                    reason = "denied";
                } catch (IOException e) {
                    Log.w(TAG, "could not read the picture", e);
                    reason = "damaged";
                } catch (RuntimeException e) {
                    Log.w(TAG, "could not read the picture", e);
                    reason = "damaged";
                } catch (OutOfMemoryError e) {
                    reason = "big";
                }
                tellPhoto(id, reason);
            }
        });
    }

    /** A picture as a JPEG of sensible size. Android's decoder also knows formats that web pages don't, such as HEIC. */
    private static byte[] readPhoto(Context c, Uri uri) throws IOException {
        Bitmap b = Build.VERSION.SDK_INT >= 28 ? Pictures.decode(c, uri) : decodeOlder(c, uri);
        if (b == null) throw new IOException("not a picture");
        if (b.hasAlpha()) { // see-through parts would come out black
            Bitmap flat = Bitmap.createBitmap(b.getWidth(), b.getHeight(), Bitmap.Config.ARGB_8888);
            Canvas on = new Canvas(flat);
            on.drawColor(Color.WHITE);
            on.drawBitmap(b, 0, 0, null);
            b = flat;
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        if (!b.compress(Bitmap.CompressFormat.JPEG, 92, out)) throw new IOException("could not be saved");
        return out.toByteArray();
    }

    private static Bitmap decodeOlder(Context c, Uri uri) throws IOException {
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        for (int pass = 0; pass < 2; pass++) {
            InputStream in = c.getContentResolver().openInputStream(uri);
            if (in == null) throw new IOException("no stream");
            try {
                Bitmap b = BitmapFactory.decodeStream(in, null, o);
                if (pass == 1) return b;
            } finally {
                in.close();
            }
            o.inSampleSize = Math.max(1, Math.max(o.outWidth, o.outHeight) / PHOTO_SIDE);
            o.inJustDecodeBounds = false;
        }
        return null;
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == PHOTO) {
            String id = photoFor;
            photoFor = "";
            Uri u = data == null || result != RESULT_OK ? null : data.getData();
            if (u == null && data != null && result == RESULT_OK && data.getClipData() != null
                    && data.getClipData().getItemCount() > 0) u = data.getClipData().getItemAt(0).getUri();
            if (u != null && Library.isId(id)) bringPhoto(id, u);
            return;
        }
        if (request == AUDIO) {
            String id = audioFor;
            audioFor = "";
            if (result == RESULT_OK && data != null) bringAudio(id, picked(data));
            return;
        }
        if (request != PICK || result != RESULT_OK || data == null) return;
        bring(picked(data), false);
    }

    private static List<Uri> picked(Intent data) {
        List<Uri> uris = new ArrayList<Uri>();
        ClipData many = data.getClipData();
        if (many != null) {
            for (int i = 0; i < many.getItemCount(); i++) {
                if (many.getItemAt(i).getUri() != null) uris.add(many.getItemAt(i).getUri());
            }
        } else if (data.getData() != null) uris.add(data.getData());
        return uris;
    }

    /** "Open with" and "Share" from a file manager, browser or mail. */
    private void take(Intent i) {
        if (i == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        List<Uri> uris = new ArrayList<Uri>();
        String a = i.getAction();
        if (Intent.ACTION_VIEW.equals(a) && i.getData() != null) uris.add(i.getData());
        else if (Intent.ACTION_SEND.equals(a)) {
            Object one = i.getParcelableExtra(Intent.EXTRA_STREAM);
            if (one instanceof Uri) uris.add((Uri) one);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(a)) {
            ArrayList<?> all = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (all != null) for (Object o : all) if (o instanceof Uri) uris.add((Uri) o);
        }
        if (!uris.isEmpty()) bring(uris, uris.size() == 1);
    }

    private void bring(final List<Uri> uris, final boolean openIt) {
        if (uris.isEmpty()) return;
        final Context app = getApplicationContext();
        final Context here = this; // holds the permission to read what was picked
        tell("{\"type\":\"import\",\"stage\":\"start\",\"total\":" + uris.size() + ",\"open\":" + openIt + "}");
        files.execute(new Runnable() {
            @Override
            public void run() {
                for (int n = 0; n < uris.size(); n++) bringOne(here, uris.get(n), n);
                tell("{\"type\":\"import\",\"stage\":\"end\"}");
                Log.i(TAG, "added " + uris.size() + " file(s) for " + app.getPackageName());
            }
        });
    }

    private static void bringOne(Context c, Uri uri, final int index) {
        final String[] name = {"Book"};
        String reason = copy(c, uri, name, new Copy() {
            @Override
            public void take(InputStream in, String called, final long total) throws IOException {
                Library.Added a = library.add(in, called, new Part(new long[]{total}) {
                    @Override
                    void at(double part) {
                        tell("{\"type\":\"import\",\"stage\":\"progress\",\"index\":" + index + ",\"part\":" + part + "}");
                    }
                });
                tell("{\"type\":\"import\",\"stage\":\"added\",\"index\":" + index + ",\"id\":\"" + a.id
                        + "\",\"isNew\":" + a.isNew + "}");
            }
        });
        if (!reason.isEmpty()) {
            tell("{\"type\":\"import\",\"stage\":\"failed\",\"index\":" + index + ",\"name\":" + Library.quote(name[0])
                    + ",\"reason\":\"" + reason + "\"}");
        }
    }

    /** Turns bytes into shares of the whole, a few dozen of them at most. */
    private abstract static class Part implements Library.Progress {
        private final long[] total; // may only be known once the copy is under way
        private long told;

        Part(long[] total) {
            this.total = total;
        }

        abstract void at(double part);

        @Override
        public void onBytes(long done) {
            if (total[0] <= 0 || done - told < total[0] / 40) return;
            told = done;
            at(Math.min(1.0, (double) done / total[0]));
        }
    }

    private interface Copy {
        void take(InputStream in, String name, long size) throws IOException;
    }

    /**
     * Opens something another app has handed over.
     *
     * @param name where its name goes
     * @return why it didn't work, or an empty string when it did
     */
    private static String copy(Context c, Uri uri, String[] name, Copy to) {
        String called = null;
        long size = 0;
        try {
            Cursor q = c.getContentResolver().query(uri,
                    new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE}, null, null, null);
            if (q != null) {
                try {
                    if (q.moveToFirst()) {
                        called = q.getString(0);
                        size = q.isNull(1) ? 0 : q.getLong(1);
                    }
                } finally {
                    q.close();
                }
            }
        } catch (RuntimeException ignored) {
            // some providers answer no questions; the copy below still works
        }
        if (called == null) called = uri.getLastPathSegment();
        if (called != null) name[0] = called.substring(called.lastIndexOf('/') + 1);
        InputStream in = null;
        try {
            in = c.getContentResolver().openInputStream(uri);
            if (in == null) throw new IOException("no stream");
            to.take(in, name[0], size);
            return "";
        } catch (Library.BadBook e) {
            return e.reason;
        } catch (SecurityException e) {
            return "denied";
        } catch (IOException e) {
            Log.w(TAG, "could not copy " + name[0], e);
            return "damaged";
        } catch (RuntimeException e) {
            Log.w(TAG, "could not copy " + name[0], e);
            return "damaged";
        } finally {
            if (in != null) {
                try {
                    in.close();
                } catch (IOException ignored) {
                    // already have what we need
                }
            }
        }
    }

    // ------------------------------------------------------------------ the two screens

    @SuppressWarnings("deprecation")
    private int displayNow() {
        Display d = Build.VERSION.SDK_INT >= 30 ? getDisplay() : getWindowManager().getDefaultDisplay();
        return d == null ? Display.DEFAULT_DISPLAY : d.getDisplayId();
    }

    /**
     * The console's other screen. AYN's consoles can also keep a display that nobody sees, and it passes
     * for a built-in one; the real screen is told apart by its shape, its name and being lit.
     */
    private Display otherDisplay() {
        DisplayManager dm = (DisplayManager) getSystemService(DISPLAY_SERVICE);
        if (dm == null) return null;
        Display here = dm.getDisplay(displayId);
        Display best = null;
        int most = -1;
        for (Display d : dm.getDisplays()) {
            if (d.getDisplayId() == displayId || !d.isValid() || (d.getFlags() & Display.FLAG_PRIVATE) != 0) continue;
            Display.Mode m = d.getMode();
            if (Math.min(m.getPhysicalWidth(), m.getPhysicalHeight()) < 320) continue;
            int score = 0;
            if (d.getDisplayId() == Display.DEFAULT_DISPLAY) score += 8;
            if (here != null && Math.abs(shape(here) - shape(d)) > 0.3f) score += 4;
            if (here != null && !String.valueOf(here.getName()).equals(d.getName())) score += 2;
            if (d.getState() == Display.STATE_ON) score += 2;
            if ((d.getFlags() & Display.FLAG_PRESENTATION) != 0) score += 1;
            if (score > most) {
                most = score;
                best = d;
            }
        }
        return best;
    }

    /** The Thor's lower screen is the squarer one, whichever of the two Android counts as the main display. */
    private boolean isLower(Display other) {
        DisplayManager dm = (DisplayManager) getSystemService(DISPLAY_SERVICE);
        Display here = dm == null ? null : dm.getDisplay(displayId);
        if (here != null && other != null && Math.abs(shape(here) - shape(other)) > 0.3f) {
            return shape(here) < shape(other);
        }
        return displayId != Display.DEFAULT_DISPLAY;
    }

    private static float shape(Display d) {
        Display.Mode m = d.getMode();
        float a = m.getPhysicalWidth();
        float b = m.getPhysicalHeight();
        return a <= 0 || b <= 0 ? 1 : Math.max(a, b) / Math.min(a, b);
    }

    /** Starts this same activity on the other screen; Android moves the running one across. */
    private void moveToOtherScreen() {
        Display to = otherDisplay();
        if (to == null) {
            tell("{\"type\":\"noscreen\"}");
            return;
        }
        final int from = displayId;
        moving = true;
        syncLower(); // clear the bottom screen before moving onto it
        Intent i = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                .setClass(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra(MOVE, true);
        ActivityOptions o = ActivityOptions.makeBasic();
        o.setLaunchDisplayId(to.getDisplayId());
        try {
            startActivity(i, o.toBundle());
        } catch (RuntimeException e) {
            Log.w(TAG, "could not change screens", e);
        }
        main.postDelayed(new Runnable() {
            @Override
            public void run() {
                MainActivity a = current.get();
                if (a == null || a.displayNow() != from) return;
                a.moving = false;
                a.syncLower();
                tell("{\"type\":\"noscreen\"}");
            }
        }, 1500);
    }

    // ------------------------------------------------------------------ the bottom screen's own page

    /** The screen below this one, when Deus is on the top screen and the other is lit. */
    private Display lowerDisplay() {
        Display other = moving ? null : otherDisplay();
        return other == null || isLower(other) || other.getState() == Display.STATE_OFF ? null : other;
    }

    /** Shows, refreshes or puts away the page on the bottom screen, as things stand now. */
    private void syncLower() {
        lowerNow();
        if (lowerTold == (lower != null)) return;
        lowerTold = lower != null; // the buttons for listening are on that screen while it is there, and otherwise on this one
        tell("{\"type\":\"lowered\",\"on\":" + lowerTold + "}");
    }

    private void lowerNow() {
        Display on = inFront && !lowerSays.isEmpty() ? lowerDisplay() : null;
        if (lower != null && (on == null || lower.getDisplay().getDisplayId() != on.getDisplayId())) {
            LowerScreen old = lower;
            lower = null;
            old.close();
        }
        if (on == null || lowerFailed > 3) return;
        if (lower == null) {
            LowerScreen l = null;
            try {
                l = new LowerScreen(this, on);
                l.show();
            } catch (RuntimeException e) { // the display was just waking up, or takes no windows from apps
                Log.w(TAG, "could not use the bottom screen", e);
                if (l != null) l.close();
                if (++lowerFailed > 3) tell("{\"type\":\"nolower\"}");
                else main.postDelayed(screensSettled, 500);
                return;
            }
            final LowerScreen shown = l;
            l.setOnDismissListener(new DialogInterface.OnDismissListener() {
                @Override
                public void onDismiss(DialogInterface d) {
                    lowerGone(shown); // Android takes it down itself when that screen changes or goes dark
                }
            });
            l.keepOn(staysOn);
            lower = l;
            lowerSince = SystemClock.elapsedRealtime();
        }
        lower.say(lowerSays);
    }

    /** The bottom screen's page was closed from outside; it comes back if the screen is still there. */
    void lowerGone(final LowerScreen which) {
        main.post(new Runnable() {
            @Override
            public void run() {
                if (lower == which) lower = null;
                which.close();
                // one that never stays up isn't worth trying for ever
                lowerFailed = SystemClock.elapsedRealtime() - lowerSince < 3000 ? lowerFailed + 1 : 0;
                if (lowerFailed == 4) tell("{\"type\":\"nolower\"}");
                main.removeCallbacks(screensSettled);
                main.postDelayed(screensSettled, 500);
            }
        });
    }

    private final DisplayManager.DisplayListener screens = new DisplayManager.DisplayListener() {
        @Override
        public void onDisplayAdded(int id) {
            soon();
        }

        @Override
        public void onDisplayRemoved(int id) {
            soon();
        }

        @Override
        public void onDisplayChanged(int id) {
            soon();
        }

        private void soon() { // a screen that is waking up reports itself several times over
            main.removeCallbacks(screensSettled);
            main.postDelayed(screensSettled, 250);
        }
    };

    private final Runnable screensSettled = new Runnable() {
        @Override
        public void run() {
            if (!inFront) return;
            syncLower();
            Display other = otherDisplay();
            String now = isLower(other) + "/" + (other == null ? -1 : other.getDisplayId());
            if (now.equals(screensWere)) return;
            screensWere = now;
            tell("{\"type\":\"screens\"}");
        }
    };

    // ------------------------------------------------------------------ the console's buttons

    private static String button(int code) {
        switch (code) {
            case KeyEvent.KEYCODE_DPAD_LEFT: return "left";
            case KeyEvent.KEYCODE_DPAD_RIGHT: return "right";
            case KeyEvent.KEYCODE_DPAD_UP: return "up";
            case KeyEvent.KEYCODE_DPAD_DOWN: return "down";
            case KeyEvent.KEYCODE_BUTTON_A:
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER: return "ok";
            case KeyEvent.KEYCODE_BUTTON_B:
            case KeyEvent.KEYCODE_ESCAPE: return "back";
            case KeyEvent.KEYCODE_BUTTON_X: return "x";
            case KeyEvent.KEYCODE_BUTTON_Y: return "y";
            case KeyEvent.KEYCODE_BUTTON_L1:
            case KeyEvent.KEYCODE_PAGE_UP: return "l1";
            case KeyEvent.KEYCODE_BUTTON_R1:
            case KeyEvent.KEYCODE_PAGE_DOWN: return "r1";
            case KeyEvent.KEYCODE_BUTTON_L2: return "l2";
            case KeyEvent.KEYCODE_BUTTON_R2: return "r2";
            case KeyEvent.KEYCODE_BUTTON_START:
            case KeyEvent.KEYCODE_MENU: return "menu";
            case KeyEvent.KEYCODE_BUTTON_SELECT: return "select";
            case KeyEvent.KEYCODE_BUTTON_THUMBL: return "l3";
            case KeyEvent.KEYCODE_BUTTON_THUMBR: return "r3";
            case KeyEvent.KEYCODE_HEADSETHOOK:
            case KeyEvent.KEYCODE_MEDIA_PLAY:
            case KeyEvent.KEYCODE_MEDIA_PAUSE:
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: return "play";
            default: return null;
        }
    }

    private void press(String name, int repeat) {
        if (pageReady && web != null) call(web, "deus.key('" + name + "'," + repeat + ")");
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        String b = button(e.getKeyCode());
        if (b == null || (typing && !b.equals("back"))) return super.dispatchKeyEvent(e);
        if (e.getAction() == KeyEvent.ACTION_DOWN) {
            int n = e.getRepeatCount();
            boolean counted = false;
            if (b.equals("l2") || b.equals("r2")) {
                counted = !triggersAreKeys && SystemClock.uptimeMillis() - pulled < 400;
                triggersAreKeys = true;
            }
            if (!counted && n % 2 == 0) press(b, n); // held buttons repeat, but not faster than pages can turn
        }
        return true;
    }

    /** Many controllers report the D-pad as an axis, and the left stick always is one. */
    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent e) {
        if ((e.getSource() & InputDevice.SOURCE_CLASS_JOYSTICK) == 0 || e.getAction() != MotionEvent.ACTION_MOVE) {
            return super.dispatchGenericMotionEvent(e);
        }
        if (!triggersAreKeys) {
            leftIn = trigger("l2", leftIn, Math.max(e.getAxisValue(MotionEvent.AXIS_LTRIGGER),
                    e.getAxisValue(MotionEvent.AXIS_BRAKE)));
            rightIn = trigger("r2", rightIn, Math.max(e.getAxisValue(MotionEvent.AXIS_RTRIGGER),
                    e.getAxisValue(MotionEvent.AXIS_GAS)));
        }
        float x = e.getAxisValue(MotionEvent.AXIS_HAT_X);
        float y = e.getAxisValue(MotionEvent.AXIS_HAT_Y);
        if (Math.abs(x) < 0.5f && Math.abs(y) < 0.5f) {
            float edge = heading == null ? 0.65f : 0.4f; // a little give, so it doesn't chatter
            x = e.getAxisValue(MotionEvent.AXIS_X);
            y = e.getAxisValue(MotionEvent.AXIS_Y);
            if (Math.abs(x) < edge) x = 0;
            if (Math.abs(y) < edge) y = 0;
        }
        String now = x == 0 && y == 0 ? null
                : Math.abs(x) >= Math.abs(y) ? (x < 0 ? "left" : "right") : (y < 0 ? "up" : "down");
        if (now == null ? heading != null : !now.equals(heading)) {
            main.removeCallbacks(repeat);
            heading = now;
            held = 0;
            if (now != null) {
                press(now, 0);
                main.postDelayed(repeat, 430);
            }
        }
        return true;
    }

    /** Counts one press each time a trigger is pulled past halfway. */
    private boolean trigger(String name, boolean in, float pull) {
        if (in) return pull > 0.3f;
        if (pull < 0.6f) return false;
        pulled = SystemClock.uptimeMillis();
        press(name, 0);
        return true;
    }

    private final Runnable repeat = new Runnable() {
        @Override
        public void run() {
            if (heading == null) return;
            press(heading, ++held);
            main.postDelayed(this, 150);
        }
    };

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (web == null || !pageReady) {
            moveTaskToBack(true);
            return;
        }
        web.evaluateJavascript("!!(window.deus&&deus.back())", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String handled) {
                if (!"true".equals(handled)) moveTaskToBack(true);
            }
        });
    }

    /** Reads pictures the right way up and no larger than needed. Needs Android 9. */
    private static final class Pictures {
        static Bitmap decode(Context c, Uri uri) throws IOException {
            return ImageDecoder.decodeBitmap(ImageDecoder.createSource(c.getContentResolver(), uri),
                    new ImageDecoder.OnHeaderDecodedListener() {
                        @Override
                        public void onHeaderDecoded(ImageDecoder d, ImageDecoder.ImageInfo info, ImageDecoder.Source s) {
                            d.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE); // it has to be read back to be saved
                            int w = info.getSize().getWidth();
                            int h = info.getSize().getHeight();
                            float k = Math.min(1f, (float) PHOTO_SIDE / Math.max(w, h));
                            if (k < 1f) d.setTargetSize(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
                        }
                    });
        }
    }

    /** Kept apart so that older Android versions never have to look these classes up. */
    private static final class Newer {
        static void allowOddZipNames() {
            // Books are read in place and never unpacked to disk, so an odd path inside one can do no harm.
            dalvik.system.ZipPathValidator.clearCallback();
        }
    }
}
