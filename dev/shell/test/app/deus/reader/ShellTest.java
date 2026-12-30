package app.deus.reader;

import android.app.Activity;
import android.app.Presentation;
import android.content.Intent;
import android.content.res.Configuration;
import android.content.res.Resources;
import android.hardware.display.DisplayManager;
import android.os.Bundle;
import android.os.Handler;
import android.view.Display;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.webkit.WebView;
import java.nio.file.Files;
import java.util.*;

/** Takes the app's real Android code through what a Thor puts it through, on stand-ins for Android itself. */
public class ShellTest {
    static int bad, good;
    static Display top, ghost, low;

    static void is(String what, Object got, Object want) {
        boolean ok = Objects.equals(got, want);
        if (ok) good++; else bad++;
        System.out.println((ok ? "  ok   " : "  BAD  ") + what + (ok ? "" : "   got: " + got + "   wanted: " + want));
    }
    static WebView page(String part) { WebView w = null; for (WebView v : WebView.all) if (!v.dead && v.url != null && v.url.contains(part)) w = v; return w; }
    static WebView main() { return page("index.html"); }
    static WebView lower() { return page("lower.html"); }
    static String last(WebView w) { return w == null ? "no page" : w.ran.isEmpty() ? "nothing" : w.ran.get(w.ran.size() - 1); }
    static long heard(WebView w, String s) { return w.ran.stream().filter(x -> x.contains(s)).count(); }
    static MainActivity.Bridge bridge() { return (MainActivity.Bridge) main().bridges.get("DeusNative"); }
    static LowerScreen.Bridge below() { return (LowerScreen.Bridge) lower().bridges.get("DeusLower"); }
    static int windows() { int n = 0; for (Presentation p : Presentation.all) if (p.showing) n++; return n; }
    static Presentation window() { Presentation w = null; for (Presentation p : Presentation.all) if (p.showing) w = p; return w; }

    static MainActivity launch(Display on, Bundle saved) {
        Activity.startOn = on;
        MainActivity a = new MainActivity();
        a.onCreate(saved);
        a.onStart();
        a.onWindowFocusChanged(true);
        Handler.pass(50);
        return a;
    }
    /** What Android does when a running activity is carried to another display and asks to be made again. */
    static MainActivity carry(MainActivity a, Display to, Intent icon, boolean iconFirst) {
        if (icon != null && iconFirst) a.onNewIntent(icon);
        a.display = to;
        a.onConfigurationChanged(new Configuration());
        is("a new screen makes a new page", a.recreated, true);
        Bundle saved = new Bundle();
        a.carried = true;
        a.onStop(); a.onSaveInstanceState(saved); a.onDestroy();
        MainActivity b = launch(to, saved);
        if (icon != null && !iconFirst) { b.onNewIntent(icon); Handler.pass(50); }
        return b;
    }
    static void open(String scene) { bridge().ready(); bridge().lower(scene); Handler.pass(20); if (lower() != null) below().ready(); Handler.pass(20); }
    static KeyEvent down(int code) { return new KeyEvent(0, code, 0); }

    static final String SHELF = "{\"view\":\"shelf\"}", BOOK = "{\"view\":\"book\"}", ID = "0f1b2ee7e2604b21";

    public static void main(String[] x) {
        try { through(); } catch (Throwable e) { e.printStackTrace(); }
        System.exit(3); // threads that copy files or fetch books would keep it running
    }
    static void through() throws Exception {
        Activity.files = Files.createTempDirectory("deus").toFile();
        top = new Display(0, "Built-in Screen", 1920, 1080, 0);
        ghost = new Display(2, "Built-in Screen", 1920, 1080, 8); // the one nobody sees
        low = new Display(4, "HDMI Screen", 1240, 1080, 8);
        DisplayManager.all.addAll(Arrays.asList(top, ghost, low));

        System.out.println("Opened on the top screen");
        MainActivity a = launch(top, null);
        is("loads the shelf", main().url, "https://appassets.androidplatform.net/app/index.html");
        is("nothing below until the app says so", windows(), 0);
        is("knows it is on top, with another screen", bridge().screen(), "{\"bottom\":false,\"others\":1}");
        bridge().ready(); bridge().lower(SHELF); Handler.pass(20);
        is("one window opens", windows(), 1);
        is("on the real bottom screen, not the hidden one", window().getDisplay().id, 4);
        is("it can't take the buttons away", (window().window.flags & 8) != 0, true);
        is("says nothing before its page is ready", last(lower()), "nothing");
        below().ready(); Handler.pass(20);
        is("then shows the shelf", last(lower()), "window.lower&&lower.show(" + SHELF + ")");
        bridge().lower(BOOK); Handler.pass(20);
        is("a book opens: same window, new contents", windows() + " " + last(lower()), "1 window.lower&&lower.show(" + BOOK + ")");
        below().tell("{\"type\":\"lower\",\"act\":\"hide\"}"); Handler.pass(20);
        is("a finger below reaches the page on top", last(main()), "window.deus&&deus.on({\"type\":\"lower\",\"act\":\"hide\"})");
        bridge().keepOn(true); Handler.pass(20);
        is("both screens stay lit while reading", ((a.window.flags & 128) != 0) + " " + ((window().window.flags & 128) != 0), "true true");
        bridge().lower(""); Handler.pass(20);
        is("turned off in the settings: window gone", windows() + " " + (lower() == null), "0 true");
        bridge().lower(BOOK); Handler.pass(20); below().ready(); Handler.pass(20);
        is("and on again", windows(), 1);

        System.out.println("The bottom screen comes and goes");
        low.state = 1; DisplayManager.changed(4); DisplayManager.changed(4); Handler.pass(400);
        is("switched off: window gone", windows(), 0);
        low.state = 2; DisplayManager.changed(4); Handler.pass(400);
        is("switched on: back", windows(), 1);
        below().ready(); Handler.pass(20); is("  with the same book", last(lower()), "window.lower&&lower.show(" + BOOK + ")");
        Handler.pass(10000); window().dismiss(); Handler.pass(1000);
        is("Android takes it down: it returns", windows(), 1);
        for (int i = 0; i < 8; i++) { if (window() != null) window().dismiss(); Handler.pass(1000); }
        is("taken down again and again: it gives up", windows(), 0);
        is("  and says so once", heard(main(), "nolower"), 1L);

        System.out.println("Leaving and coming back");
        a.onStop(); a.onStart(); Handler.pass(100);
        is("coming back tries afresh", windows(), 1);
        a.onStop(); is("home button: window gone, page asleep", windows() + " " + main().paused, "0 true");
        a.onStart(); Handler.pass(50); is("back again", windows() + " " + main().paused, "1 false");
        low.refuses = true; a.onStop(); a.onStart(); int t0 = Presentation.tries; Handler.pass(20000);
        is("a screen that refuses windows is tried a few times only", windows() + " " + (Presentation.tries - t0 <= 4), "0 true");
        low.refuses = false; a.onStop(); a.onStart(); Handler.pass(50); is("fine again later", windows(), 1);

        System.out.println("Select moves Deus and the open book to the bottom");
        bridge().reading(ID); bridge().swapScreen(); Handler.pass(20);
        is("the bottom is cleared first", windows(), 0);
        is("Android is asked for display 4", Activity.startedOn, 4);
        Intent ours = Activity.started.get(Activity.started.size() - 1);
        a = carry(a, low, ours, true);
        is("the same book opens there", main().url, "https://appassets.androidplatform.net/app/index.html?open=" + ID);
        is("knows it is below now", bridge().screen(), "{\"bottom\":true,\"others\":1}");
        open(BOOK); is("nothing extra appears on either screen", windows(), 0);
        Handler.pass(3000); is("no complaint about the move", heard(main(), "noscreen"), 0L);
        is("the way back leads to the top screen", target(), 0);
        a = carry(a, top, Activity.started.get(Activity.started.size() - 1), true);
        is("back on top with the book", main().url.endsWith("?open=" + ID), true);
        open(BOOK); is("and the details are below again", windows(), 1);

        System.out.println("Opened from its icon on the bottom screen while a book is open on top");
        bridge().reading(ID);
        a = carry(a, low, new Intent(Intent.ACTION_MAIN), true);
        is("just the books (icon heard first)", main().url, "https://appassets.androidplatform.net/app/index.html");
        Handler.pass(10000); bridge().swapScreen(); Handler.pass(20);
        a = carry(a, top, Activity.started.get(Activity.started.size() - 1), true); open(BOOK); bridge().reading(ID); Handler.pass(10000);
        a = carry(a, low, new Intent(Intent.ACTION_MAIN), false); bridge().ready(); Handler.pass(20);
        is("just the books (screen change first)", heard(main(), "\"type\":\"home\""), 1L);
        bridge().reading(ID); Handler.pass(10000); a.onStop(); a.onNewIntent(new Intent(Intent.ACTION_MAIN)); a.onStart(); Handler.pass(20);
        is("icon again, already on the bottom: the books", heard(main(), "\"type\":\"home\""), 2L);

        System.out.println("A move that Android refuses");
        Handler.pass(10000); bridge().swapScreen(); Handler.pass(20); a = carry(a, top, Activity.started.get(Activity.started.size() - 1), true); open(SHELF);
        is("window up", windows(), 1);
        bridge().swapScreen(); Handler.pass(20); is("cleared for the move", windows(), 0);
        Handler.pass(2000); is("still here: it says so, and the window returns", heard(main(), "noscreen") + " " + windows(), "1 1");
        a.onNewIntent(new Intent(Intent.ACTION_MAIN)); Handler.pass(50); is("icon on the top screen keeps things as they are", heard(main(), "\"type\":\"home\""), 0L);

        System.out.println("The system closes the page views to get its memory back");
        bridge().reading(ID); WebView m = main(), l = lower();
        is("both are handled", m.client.onRenderProcessGone(m, null) + " " + l.client.onRenderProcessGone(l, null), "true true");
        Handler.pass(2000);
        is("the book comes back", main() != m && main().url.endsWith("?open=" + ID), true); is("old views are closed", m.dead + " " + l.dead, "true true");
        open(BOOK); is("and so does the bottom screen", windows(), 1);

        System.out.println("A photo for a cover");
        final java.io.File home = new java.io.File(Activity.files, "library/" + ID);
        home.mkdirs();
        Files.write(new java.io.File(home, "book.epub").toPath(), new byte[]{1});
        Files.write(new java.io.File(home, "cover.jpg").toPath(), "the cover it came with".getBytes());
        bridge().photo(ID); Handler.pass(20);
        is("asks for a picture", Arrays.toString(Activity.asked.get(Activity.asked.size() - 1)), "[android.intent.action.GET_CONTENT, image/*, 42]");
        is("a large photo arrives, made smaller", chosen(a, -1, "4032x3024", home), "jpeg 2000x1500 / ok");
        bridge().photo(ID); Handler.pass(20); is("a small one stays as it is", chosen(a, -1, "600x800", home), "jpeg 600x800 / ok");
        bridge().photo(ID); Handler.pass(20); is("a see-through one is laid on white", chosen(a, -1, "300x300-clear", home), "jpeg 300x300 / ok");
        bridge().photo(ID); Handler.pass(20); is("changing one's mind changes nothing", chosen(a, 0, null, home), "jpeg 300x300 / silence");
        bridge().photo(ID); Handler.pass(20); is("not a picture", chosen(a, -1, "broken", home), "jpeg 300x300 / damaged");
        bridge().photo(ID); Handler.pass(20); is("not allowed to read it", chosen(a, -1, "private", home), "jpeg 300x300 / denied");
        bridge().photo("nonsense"); Handler.pass(20); is("only for a real book", Activity.asked.size(), 6);
        Activity.nobody.add(Intent.ACTION_GET_CONTENT); bridge().photo(ID); Handler.pass(20);
        is("falls back on the file manager", Activity.asked.get(Activity.asked.size() - 1)[0], "android.intent.action.OPEN_DOCUMENT"); chosen(a, 0, null, home);
        Activity.nobody.add(Intent.ACTION_OPEN_DOCUMENT); main().ran.clear(); bridge().photo(ID); Handler.pass(20);
        is("says so when nothing can pick one", heard(main(), "nopicker"), 1L); Activity.nobody.clear();
        bridge().photo(ID); Handler.pass(20); Bundle kept = new Bundle(); a.onStop(); a.onSaveInstanceState(kept); a.onDestroy();
        java.lang.reflect.Field f = MainActivity.class.getDeclaredField("photoFor"); f.setAccessible(true); f.set(null, ""); // as if the app had been closed meanwhile
        a = launch(top, kept); bridge().ready(); Handler.pass(20); is("Deus closed while the picker was open: still the right book", chosen(a, -1, "900x1200", home), "jpeg 900x1200 / ok");
        is("a cover of one's own", bridge().dress(ID, "bmV3") + " " + text(home, "cover.jpg") + " / " + text(home, "own.jpg"), "true new / the cover it came with");
        is("and another", bridge().dress(ID, "bmV3ZXI=") + " " + text(home, "cover.jpg") + " / " + text(home, "own.jpg"), "true newer / the cover it came with");
        is("and the old one back", bridge().dress(ID, "") + " " + text(home, "cover.jpg") + " / " + text(home, "own.jpg"), "true the cover it came with / none");
        java.io.File worn = new java.io.File(home, "cover.jpg"); worn.setLastModified((System.currentTimeMillis() / 1000 + 5) * 1000); // as if the clock stood still, which it does on an Android that keeps whole seconds
        long[] v = new long[5]; v[0] = worn.lastModified(); bridge().dress(ID, "bmV3"); v[1] = worn.lastModified(); bridge().dress(ID, "bmV3ZXI="); v[2] = worn.lastModified(); bridge().dress(ID, ""); v[3] = worn.lastModified(); bridge().saveCover(ID, "bmV3"); v[4] = worn.lastModified();
        is("every new cover has a later time than the one before", v[0] < v[1] && v[1] < v[2] && v[2] < v[3] && v[3] < v[4], true);
        open(BOOK);

        System.out.println("The voice, out of the app package itself");
        is("no page may go online", android.webkit.WebSettings.blocked, true);
        main().ran.clear(); bridge().say("v1", "heart", 1f, "50 157 86 54 57 135 16 65 156 102 61"); String spoke = waitFor("\"id\":\"v1\"", 60);
        is("it speaks", spoke.contains("\"ok\":true"), true);
        byte[] sound = all(MainActivity.answer(new Asked("/voice/v1"))); int sounds = sound.length < 4 ? 0 : (sound[0] & 255) | (sound[1] & 255) << 8;
        is("a length for every sound, and one for the quiet at either end", sounds, 13); is("and between half a second and two of speech", sound.length > 24000 && sound.length < 100000, true);
        is("each passage can be collected once", MainActivity.answer(new Asked("/voice/v1")).getStatusCode(), 404);
        main().ran.clear(); bridge().say("v2", "nobody", 1f, "50 57"); is("a voice that isn't there: says so", waitFor("\"id\":\"v2\"", 20).contains("\"ok\":false"), true);
        main().ran.clear(); bridge().say("v3", "emma", 1f, "50 57 54"); is("and the others still speak", waitFor("\"id\":\"v3\"", 20).contains("\"ok\":true"), true);
        main().ran.clear(); for (int i = 0; i < 5; i++) bridge().say("w" + i, "heart", 1f, "50 157 86 54 57 135 16 65 156 102 61"); bridge().hush(); Thread.sleep(1500); Handler.pass(20); is("hushed: at most the one being said is heard of", heard(main(), "\"type\":\"voice\"") <= 1, true);

        System.out.println("Android's own voice");
        main().ran.clear(); bridge().speaks("s1", "es"); is("speaks Spanish", waitFor("s1", 5).contains("\"ok\":true"), true);
        main().ran.clear(); bridge().speaks("s2", "ja"); is("doesn't speak Japanese", waitFor("s2", 5).contains("\"ok\":false"), true);
        main().ran.clear(); bridge().sayPlain("p1", "es", 1.2f, "Hola mundo"); String s1 = waitFor("p1", 5);
        is("says it, and when each word begins", s1.contains("\"ok\":true") && s1.contains("\"marks\":[[0,4,0],[5,10,500]]"), true); is("in the right language and speed", android.speech.tts.TextToSpeech.asked.toString(), "[lang es, rate 1.2, say Hola mundo]");
        is("the sound is there", new String(all(MainActivity.answer(new Asked("/voice/p1")))), "RIFFHola mundo"); is("nothing is left lying about", spoken(), 0);
        main().ran.clear(); bridge().sayPlain("p2", "es", 1f, "this will fail"); is("trouble is passed on", waitFor("p2", 5).contains("\"ok\":false"), true); is("  and tidied up", spoken(), 0);
        is("one voice for all of that", android.speech.tts.TextToSpeech.made, 1); bridge().hush(); Handler.pass(20); is("hushed", android.speech.tts.TextToSpeech.stopped > 0, true);

        System.out.println("With the screen off, or another app in front");
        a.onStop(); is("normally the page sleeps", main().paused, true); a.onStart(); Handler.pass(50);
        bridge().playing("Orthodoxy", "G. K. Chesterton", true); Handler.pass(20); is("asked to keep reading", Activity.serving, 1); a.onStop(); is("the page stays awake", main().paused, false); a.onStart(); Handler.pass(50);
        bridge().playing("", "", false); Handler.pass(20); is("done", Activity.serving, 0); a.onStop(); is("sleeps again", main().paused, true); a.onStart(); Handler.pass(50); open(BOOK);

        System.out.println("Closed while a book is read aloud");
        bridge().reading(ID); reads(true); WebView r1 = main(); a = swiped(a); is("the page goes on", r1.dead + " " + r1.paused, "false false"); is("on its own, not in the window that was closed", ((android.content.MutableContextWrapper) r1.getContext()).base == Activity.app, true); is("nothing on the bottom screen", windows(), 0); is("Android lets it", Activity.serving > 0 && Reading.going(), true);
        r1.ran.clear(); bridge().say("k1", "heart", 1f, "50 157 86 54 57 135 16 65 156 102 61"); is("it still hears the voice", waitFor("\"id\":\"k1\"", 60).contains("\"ok\":true"), true); is("and writes down where it is", bridge().save(ID, "state", "{\"page\":5}"), true);
        int picks = Activity.asked.size(); bridge().pick(); bridge().keepOn(true); bridge().typing(true); bridge().swapScreen(); bridge().leave(); bridge().lower(BOOK); Handler.pass(50); is("what needs a window does nothing", Activity.asked.size() + " " + bridge().screen(), picks + " {\"bottom\":false,\"others\":0}");
        r1.ran.clear(); MainActivity.tell("{\"type\":\"media\",\"act\":\"pause\"}"); Handler.pass(20); is("the buttons in the notification reach it", heard(r1, "\"pause\""), 1L);
        a = launch(top, null); is("opened again: the same page, still reading", (main() == r1) + " " + r1.dead + " " + Reading.going(), "true false true"); is("in the new window", ((android.content.MutableContextWrapper) r1.getContext()).base == a, true); is("with the bottom screen as it was wanted", windows() + " " + (below() != null), "1 true"); r1.ran.clear(); a.dispatchKeyEvent(down(103)); is("and the buttons work", last(r1), "window.deus&&deus.key('r1',0)");
        a = swiped(a); is("closed once more", r1.dead, false); bridge().playing("", "", false); Handler.pass(3000); is("the book ends: nothing is left", r1.dead + " " + Activity.serving, "true 0");
        a = launch(top, null); open(BOOK); bridge().reading(ID); reads(true); r1 = main(); a = swiped(a); reads(false); Handler.pass(10 * 60000); is("paused from the notification: it waits", r1.dead, false); reads(true); Handler.pass(40 * 60000); is("goes on for as long as it is read", r1.dead, false); reads(false); Handler.pass(31 * 60000); is("and goes after half an hour of silence", r1.dead + " " + Activity.serving, "true 0");
        a = launch(top, null); open(BOOK); bridge().reading(ID); reads(false); r1 = main(); a = swiped(a); is("closed while paused: closed altogether", r1.dead + " " + Reading.on(), "true false");
        a = launch(top, null); open(BOOK); bridge().reading(ID); reads(true); r1 = main(); a = swiped(a); r1.client.onRenderProcessGone(r1, null); Handler.pass(50); is("Android takes the page away: nothing is left hanging", r1.dead + " " + Activity.serving, "true 0");
        a = launch(top, null); open(BOOK); bridge().reading(ID); reads(true); r1 = main(); a = swiped(a); a = launch(low, null); is("opened on the other screen: that one gets a page of its own, with the book", r1.dead + " " + (main() != r1) + " " + main().url.endsWith("?open=" + ID), "true true true"); a.onStop(); a.onDestroy();
        a = launch(top, null); open(BOOK); bridge().reading(ID); reads(true); r1 = main(); a = carry(a, low, null, false); is("carried to the other screen while reading: no page is left behind", r1.dead + " " + (main() != r1), "true true"); a.onStop(); a.onDestroy(); is("and none after closing", main() == null, true);
        a = launch(top, null); open(BOOK); bridge().reading(ID);

        if (!System.getProperty("sounds").isEmpty()) {
            System.out.println("An audiobook of one's own");
            String dir = System.getProperty("sounds"); int before = Activity.asked.size();
            bridge().pickAudio(ID); Handler.pass(20); is("asks for sound files", Arrays.toString(Activity.asked.get(before)), "[android.intent.action.OPEN_DOCUMENT, */*, 43]");
            main().ran.clear(); Intent i = new Intent(); i.clip = new android.content.ClipData(); for (String n0 : new String[]{"Chapter 2.mp3", "Chapter 1.mp3", "gone", "private"}) i.clip.uris.add(new android.net.Uri("content://files" + dir + "/" + n0));
            a.onActivityResult(43, -1, i); waitFor("\"stage\":\"end\"", 10);
            is("two are copied", MainActivity.class.getClassLoader() != null && bridge().list().contains("\"audio\":[{\"n\":0,\"name\":\"Chapter 2.mp3\",\"size\":") && bridge().list().contains("{\"n\":1,\"name\":\"Chapter 1.mp3\""), true);
            is("two are reported", heard(main(), "\"stage\":\"failed\"") + " " + heard(main(), "\"reason\":\"damaged\"") + " " + heard(main(), "\"reason\":\"denied\""), "2 1 1");
            java.io.File f1 = new java.io.File(dir, "Chapter 2.mp3"); android.webkit.WebResourceResponse w = MainActivity.answer(new Asked("/book/" + ID + "/audio/0")); is("played whole", w.getStatusCode() + " " + w.getMimeType() + " " + all(w).length, "200 audio/mpeg " + f1.length());
            w = MainActivity.answer(new Asked("/book/" + ID + "/audio/0").range("bytes=1000-")); is("or from the middle: the headers say where, and Android skips by itself", w.getStatusCode() + " " + w.getResponseHeaders().get("Content-Range") + " " + all(w).length, "206 bytes 1000-" + (f1.length() - 1) + "/" + f1.length() + " " + f1.length());
            is("beyond the end", MainActivity.answer(new Asked("/book/" + ID + "/audio/0").range("bytes=99999999-")).getStatusCode(), 416);
            bridge().removeAudio(ID, 0); is("one removed", bridge().list().contains("\"audio\":[{\"n\":1,"), true); bridge().removeAudio(ID, -1); is("all removed", bridge().list().contains("\"audio\":[]"), true); is("the book is still there", new java.io.File(home, "book.epub").exists(), true);
            bridge().pickAudio(ID); Handler.pass(20); main().ran.clear(); a.onActivityResult(43, 0, null); Handler.pass(50); is("changing one's mind", heard(main(), "audio"), 0L);
        }

        if (!System.getProperty("gutenberg").isEmpty()) {
            System.out.println("The free library");
            java.lang.reflect.Field g = MainActivity.class.getDeclaredField("gutenberg"); g.setAccessible(true); is("asks Project Gutenberg, and nobody else", Gutenberg.SITE, "https://www.gutenberg.org");
            java.lang.reflect.Field r = MainActivity.class.getDeclaredField("router"); r.setAccessible(true); java.lang.reflect.Field rg = Router.class.getDeclaredField("gutenberg"); rg.setAccessible(true);
            Gutenberg here = new Gutenberg(new java.io.File(Activity.files, "cache"), System.getProperty("gutenberg")); g.set(null, here); rg.set(r.get(null), here);
            main().ran.clear(); bridge().fetchFree(1342); String got = waitFor("\"stage\":\"added\"", 20); is("fetches a book", got.contains("\"type\":\"free\",\"id\":1342") && got.contains("\"isNew\":true"), true); is("  and says how far it is", heard(main(), "\"stage\":\"progress\"") > 2, true); is("  under its number", bridge().list().contains("pg1342.epub"), true);
            main().ran.clear(); bridge().fetchFree(1342); is("not twice", waitFor("\"stage\":\"added\"", 20).contains("\"isNew\":false"), true);
            main().ran.clear(); bridge().fetchFree(27); is("only the older kind of file", waitFor("\"id\":27,\"stage\":\"added\"", 20).contains("added"), true);
            main().ran.clear(); bridge().fetchFree(28); is("none at all", waitFor("\"id\":28,\"stage\":\"failed\"", 20).contains("\"gone\""), true);
            main().ran.clear(); bridge().fetchFree(29); is("broken off halfway", waitFor("\"id\":29,\"stage\":\"failed\"", 20).contains("\"damaged\""), true);
            main().ran.clear(); bridge().fetchFree(13); is("asked to come back later", waitFor("\"id\":13,\"stage\":\"failed\"", 20).contains("\"busy\""), true);
            is("nothing half-done is left", new java.io.File(Activity.files, "library").list((d, n1) -> n1.startsWith(".tmp")).length, 0);
            byte[] c = all(MainActivity.answer(new Asked("/free/cover/1342"))); is("a cover", c.length > 500 && (c[0] & 255) == 0xff, true); is("  kept for next time", new java.io.File(Activity.files, "cache/covers/1342.jpg").length(), (long) c.length); is("no cover: nothing comes", all(MainActivity.answer(new Asked("/free/cover/84"))).length, 0); is("  and from then on it says so at once", MainActivity.answer(new Asked("/free/cover/84")).getStatusCode(), 404);
            long asked = System.nanoTime(); android.webkit.WebResourceResponse slow = MainActivity.answer(new Asked("/free/cover/90001")); is("a slow cover holds nothing up", (System.nanoTime() - asked) / 1000000 < 200, true); is("  and still comes", all(slow).length > 500 && (System.nanoTime() - asked) / 1000000 > 2500, true);
            Gutenberg off = new Gutenberg(new java.io.File(Activity.files, "cache"), "http://127.0.0.1:9"); g.set(null, off); main().ran.clear(); bridge().fetchFree(100); is("no connection", waitFor("\"id\":100,\"stage\":\"failed\"", 20).contains("\"offline\""), true);
            is("any other address stays shut", MainActivity.answer(new Asked("https://example.com/x", true)).getStatusCode(), 404);
        }

        System.out.println("Annotations");
        is("are kept with the book", bridge().save(ID, "notes", "[1]") + " " + bridge().list().contains("\"notes\":\"[1]\""), "true true"); is("and nothing else is", bridge().save(ID, "other", "x"), false);

        System.out.println("Buttons");
        main().ran.clear();
        a.dispatchKeyEvent(down(106)); is("left stick pressed", last(main()), "window.deus&&deus.key('l3',0)"); a.dispatchKeyEvent(down(85)); is("play and pause on headphones", last(main()), "window.deus&&deus.key('play',0)");
        main().ran.clear();
        a.dispatchKeyEvent(down(103)); is("R1", last(main()), "window.deus&&deus.key('r1',0)");
        a.dispatchKeyEvent(down(102)); is("L1", last(main()), "window.deus&&deus.key('l1',0)");
        a.dispatchKeyEvent(down(109)); is("Select", last(main()), "window.deus&&deus.key('select',0)");
        a.dispatchGenericMotionEvent(new MotionEvent().set(22, 1f)); is("R2 pulled, as an axis", last(main()), "window.deus&&deus.key('r2',0)");
        int n = main().ran.size(); a.dispatchKeyEvent(down(105)); is("the same pull as a button counts once", main().ran.size(), n);
        Handler.pass(1000); a.dispatchKeyEvent(down(105)); is("R2 again", main().ran.size(), n + 1);
        a.dispatchGenericMotionEvent(new MotionEvent().set(15, 1f)); is("D-pad right, as an axis", last(main()), "window.deus&&deus.key('right',0)");
        n = main().ran.size(); Handler.pass(1000); is("held: repeats", main().ran.size() > n + 2, true);
        a.dispatchGenericMotionEvent(new MotionEvent()); n = main().ran.size(); Handler.pass(1000); is("let go: stops", main().ran.size(), n);
        a.onBackPressed(); is("back button asks the page first", last(main()), "!!(window.deus&&deus.back())");

        System.out.println("Closing");
        a.onStop(); a.onDestroy(); Handler.pass(5000);
        int alive = 0; for (WebView w : WebView.all) if (!w.dead) alive++;
        is("no window and no page view left behind", windows() + " " + alive, "0 0"); is("no display listener left", DisplayManager.listeners.size(), 0);
        System.out.println(bad == 0 ? "\nall " + good + " right" : "\n" + bad + " WRONG of " + (bad + good));
        System.exit(bad == 0 ? 0 : 1);
    }
    static void reads(boolean going) { bridge().playing("Orthodoxy", "G. K. Chesterton", going); Handler.pass(20); }
    /** Swiped away from the list of recent apps. The page is told to go on, or not, before the window goes. */
    static MainActivity swiped(MainActivity a) { new Reading().onTaskRemoved(null); a.onStop(); a.onDestroy(); Handler.pass(5000); return null; }
    static String text(java.io.File dir, String name) throws Exception { java.io.File f = new java.io.File(dir, name); return f.exists() ? new String(Files.readAllBytes(f.toPath())) : "none"; }
    /** Comes back from the picker, and says what is on disk and what the page heard. */
    static String chosen(MainActivity a, int result, String picture, java.io.File home) throws Exception {
        main().ran.clear();
        Intent i = new Intent(); if (picture != null) i.data = new android.net.Uri("content://pictures/" + picture);
        a.onActivityResult(42, result, picture == null ? null : i);
        Thread.sleep(150); Handler.pass(50); // the picture is read on a thread of its own
        String told = "silence"; for (String s : main().ran) if (s.contains("\"type\":\"photo\"")) told = s.contains("\"ok\":true") ? "ok" : s.replaceAll(".*\"reason\":\"(\\w+)\".*", "$1");
        return text(home, "photo.jpg") + " / " + told;
    }
    /** A request as Android's page view would make it. */
    static class Asked implements android.webkit.WebResourceRequest {
        final String url; final Map<String, String> head = new HashMap<>();
        Asked(String path) { this("https://" + MainActivity.HOST + path, true); }
        Asked(String url, boolean whole) { this.url = url; }
        Asked range(String r) { head.put("Range", r); return this; }
        public android.net.Uri getUrl() { return new android.net.Uri(url); }
        public boolean isForMainFrame() { return false; } public boolean isRedirect() { return false; } public boolean hasGesture() { return false; } public String getMethod() { return "GET"; } public Map<String, String> getRequestHeaders() { return head; }
    }
    static byte[] all(android.webkit.WebResourceResponse r) throws Exception { return r.getData().readAllBytes(); }
    static int spoken() { return new java.io.File(Activity.files, "cache").list((d, n) -> n.startsWith("spoken-")).length; }
    /** Waits until the page has been told something. */
    static String waitFor(String part, int seconds) throws Exception {
        for (int i = 0; i < seconds * 50; i++) { Handler.pass(1); for (String s : new ArrayList<>(main().ran)) if (s.contains(part)) return s; Thread.sleep(20); }
        return "never heard of it";
    }
    static int target() { bridge().swapScreen(); Handler.pass(20); return Activity.startedOn; }
}
