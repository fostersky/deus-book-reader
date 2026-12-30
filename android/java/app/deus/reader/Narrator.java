package app.deus.reader;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.TimeUnit;

/** Has the voice say one passage after another, and keeps what was said until the page collects it. */
public final class Narrator {

    public interface Listener {
        /** @param reason empty when it went well */
        void said(String id, String reason, long millis);
    }

    private static final int KEPT = 12;         // passages waiting to be collected
    private static final long IDLE = 90;        // seconds without work before the network leaves the memory

    private final Voice.Files files;
    private final int threads;
    private final Map<String, byte[]> done = new LinkedHashMap<String, byte[]>();
    private final ScheduledExecutorService work = Executors.newSingleThreadScheduledExecutor(new ThreadFactory() {
        @Override
        public Thread newThread(Runnable r) {
            Thread t = new Thread(r, "deus-voice");
            t.setDaemon(true);
            return t;
        }
    });
    private Voice voice;                         // only touched on that thread
    private ScheduledFuture<?> rest;
    private volatile int turn;

    public Narrator(Voice.Files files, int threads) {
        this.files = files;
        this.threads = threads;
    }

    /** Gets the voice ready before it is needed: loading the network takes a second or two. */
    public void warm() {
        work.execute(new Runnable() {
            @Override
            public void run() {
                if (voice != null) return;
                try {
                    voice = new Voice(files, threads);
                } catch (Throwable e) {
                    return; // it will say so when there is something to say
                }
                later();
            }
        });
    }

    /** The network leaves the memory again after a while without work. */
    private void later() {
        if (rest != null) rest.cancel(false);
        rest = work.schedule(new Runnable() {
            @Override
            public void run() {
                let();
            }
        }, IDLE, TimeUnit.SECONDS);
    }

    /** @param sounds numbers with spaces between them */
    public void say(final String id, final String name, final float speed, final String sounds, final Listener listener) {
        final int mine = turn;
        work.execute(new Runnable() {
            @Override
            public void run() {
                if (mine != turn) return; // the listener has moved on to another part of the book
                long start = System.nanoTime();
                String reason = "";
                try {
                    if (voice == null) voice = new Voice(files, threads);
                    String[] s = sounds.trim().split(" +");
                    long[] n = new long[s.length];
                    for (int i = 0; i < n.length; i++) n[i] = Long.parseLong(s[i]);
                    start = System.nanoTime();
                    put(id, voice.say(name, Math.max(0.5f, Math.min(2f, speed)), n));
                } catch (OutOfMemoryError e) {
                    let();
                    reason = "memory";
                } catch (Throwable e) { // a voice that fails must not take the book with it
                    reason = "failed: " + e;
                } finally {
                    later();
                }
                if (mine == turn) listener.said(id, reason, (System.nanoTime() - start) / 1000000);
            }
        });
    }

    /** Something that has been said, by this voice or another, for the page to collect. */
    public void put(String id, byte[] sound) {
        synchronized (done) {
            done.put(id, sound);
            while (done.size() > KEPT) done.remove(done.keySet().iterator().next());
        }
    }

    /** What was said, once. */
    public byte[] take(String id) {
        synchronized (done) {
            return done.remove(id);
        }
    }

    /** Nothing that is still waiting is wanted any more. */
    public void hush() {
        turn++;
        synchronized (done) {
            done.clear();
        }
    }

    private void let() {
        if (voice != null) voice.close();
        voice = null;
    }
}
