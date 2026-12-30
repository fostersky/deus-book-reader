package app.deus.reader;

import android.content.Context;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Log;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * The voices Android itself has, for the languages Deus's own voice doesn't speak. Each passage is spoken
 * into a file, and Android says at which moment in it each word begins.
 */
final class Speaker {

    interface Listener {
        /** @param marks [[from, to, sample], ...]: where each word begins */
        void said(String id, String reason, byte[] sound, String marks, long millis);
    }

    interface Answer {
        void speaks(boolean yes);
    }

    private static final class Job {
        final long start = System.nanoTime();
        final StringBuilder marks = new StringBuilder("[");
        final File file;
        final Listener listener;

        Job(File file, Listener listener) {
            this.file = file;
            this.listener = listener;
        }
    }

    private final Context app;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final List<Runnable> waiting = new ArrayList<Runnable>(); // what was asked before Android's voice was up
    private final Map<String, Job> jobs = new HashMap<String, Job>();
    private TextToSpeech tts; // only touched on the main thread, like the two below
    private boolean ready;
    private boolean broken;

    Speaker(Context c) {
        app = c.getApplicationContext();
        for (File f : leftovers()) f.delete();
    }

    private File[] leftovers() {
        File[] all = app.getCacheDir().listFiles();
        List<File> mine = new ArrayList<File>();
        if (all != null) for (File f : all) if (f.getName().startsWith("spoken-")) mine.add(f);
        return mine.toArray(new File[0]);
    }

    /** Does something with Android's voice once that is up, or finds out that there is none. */
    private void with(final Runnable work) {
        main.post(new Runnable() {
            @Override
            public void run() {
                if (ready || broken) {
                    work.run();
                    return;
                }
                waiting.add(work);
                if (tts != null) return;
                tts = new TextToSpeech(app, new TextToSpeech.OnInitListener() {
                    @Override
                    public void onInit(final int status) {
                        main.post(new Runnable() { // Android may answer before the line above is done
                            @Override
                            public void run() {
                                up(status == TextToSpeech.SUCCESS);
                            }
                        });
                    }
                });
            }
        });
    }

    private void up(boolean ok) {
        ready = ok;
        broken = !ok;
        if (ok) tts.setOnUtteranceProgressListener(progress);
        List<Runnable> now = new ArrayList<Runnable>(waiting);
        waiting.clear();
        for (Runnable r : now) r.run();
        if (!ok) { // perhaps a voice is installed later on
            tts.shutdown();
            tts = null;
            broken = false;
        }
    }

    void speaks(final String lang, final Answer answer) {
        with(new Runnable() {
            @Override
            public void run() {
                boolean yes = false;
                try {
                    yes = ready && tts.isLanguageAvailable(Locale.forLanguageTag(lang)) >= TextToSpeech.LANG_AVAILABLE;
                } catch (RuntimeException e) {
                    Log.w("Deus", "Android's voice gave no answer", e);
                }
                answer.speaks(yes);
            }
        });
    }

    void say(final String id, final String lang, final float speed, final String text, final Listener listener) {
        with(new Runnable() {
            @Override
            public void run() {
                String reason = "none";
                Job job = new Job(new File(app.getCacheDir(), "spoken-" + id.replaceAll("[^A-Za-z0-9]", "") + ".wav"), listener);
                try {
                    if (ready) {
                        Locale want = Locale.forLanguageTag(lang);
                        // the voice the reader has chosen in Android's settings stays, if it speaks this language
                        if (tts.getVoice() == null || !tts.getVoice().getLocale().getLanguage().equals(want.getLanguage())) {
                            tts.setLanguage(want);
                        }
                        tts.setSpeechRate(speed);
                        synchronized (jobs) {
                            jobs.put(id, job);
                        }
                        if (tts.synthesizeToFile(text, new Bundle(), job.file, id) == TextToSpeech.SUCCESS) return;
                        reason = "refused";
                    }
                } catch (RuntimeException e) {
                    Log.w("Deus", "Android's voice failed", e);
                    reason = "failed";
                }
                synchronized (jobs) {
                    jobs.remove(id);
                }
                listener.said(id, reason, null, "[]", 0);
            }
        });
    }

    /** Nothing that is still waiting is wanted any more. */
    void hush() {
        main.post(new Runnable() {
            @Override
            public void run() {
                synchronized (jobs) {
                    for (Job j : jobs.values()) j.file.delete();
                    jobs.clear();
                }
                if (ready) tts.stop();
            }
        });
    }

    private void end(String id, String reason) {
        Job job;
        synchronized (jobs) {
            job = jobs.remove(id);
        }
        if (job == null) return;
        byte[] sound = null;
        if (reason.isEmpty()) {
            try {
                InputStream in = new FileInputStream(job.file);
                try {
                    sound = Library.readAll(in, job.file.length());
                } finally {
                    in.close();
                }
            } catch (IOException e) {
                reason = "failed";
            }
        }
        job.file.delete();
        job.listener.said(id, reason, sound, job.marks.append(']').toString(), (System.nanoTime() - job.start) / 1000000);
    }

    private final UtteranceProgressListener progress = new UtteranceProgressListener() {
        @Override
        public void onStart(String id) {
        }

        @Override
        public void onRangeStart(String id, int start, int end, int frame) {
            Job job;
            synchronized (jobs) {
                job = jobs.get(id);
            }
            if (job == null) return;
            if (job.marks.length() > 1) job.marks.append(',');
            job.marks.append('[').append(start).append(',').append(end).append(',').append(frame).append(']');
        }

        @Override
        public void onDone(String id) {
            end(id, "");
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onError(String id) {
            end(id, "failed");
        }

        @Override
        public void onError(String id, int code) {
            end(id, "failed: " + code);
        }
    };
}
