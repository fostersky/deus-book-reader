package app.deus.reader;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.util.Log;

import java.io.File;

/**
 * Lets a book be read on while the screen is off or another app is in front, and when Deus has been closed altogether.
 * Not there if the reader has chosen in the settings to have listening pause then. Shows what is being read among
 * Android's notifications, with buttons for it, and passes on the buttons of headphones.
 */
public final class Reading extends Service {

    private static final String TAG = "Deus";
    private static final String CHANNEL = "listening";
    private static final int ID = 7;

    private static boolean wanted;
    private static boolean going;
    private static String title = "";
    private static String by = "";
    private static File cover;
    private static Bitmap picture; // that cover, no larger than a notification needs
    private static String pictured = "";

    private static final String STOP = "stop";
    private static final int COVER_SIDE = 480;

    private MediaSession session;

    /** Whether the book is to be read on when the app goes out of sight. */
    static boolean on() {
        return wanted;
    }

    /** Whether it is being read right now, and not paused. */
    static boolean going() {
        return wanted && going;
    }

    /** @param face the picture on its cover; need not be there */
    static void show(Context c, String what, String who, boolean playing, File face) {
        cover = face;
        title = what;
        by = who;
        going = playing;
        wanted = true;
        try {
            c.startService(new Intent(c, Reading.class));
        } catch (RuntimeException e) { // it goes on for as long as Android lets it
            Log.w(TAG, "could not ask to keep reading", e);
        }
    }

    static void end(Context c) {
        if (!wanted) return;
        wanted = false;
        try {
            c.stopService(new Intent(c, Reading.class));
        } catch (RuntimeException e) {
            Log.w(TAG, "could not stop", e);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && STOP.equals(intent.getAction())) press("stop"); // the notification was swiped away
        if (!wanted) {
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            hold();
        } catch (RuntimeException e) {
            Log.w(TAG, "could not stay awake for the book", e);
        }
        return START_NOT_STICKY;
    }

    private void hold() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL, "Listening", NotificationManager.IMPORTANCE_LOW));
        if (session == null) {
            session = new MediaSession(this, "Deus");
            session.setCallback(new MediaSession.Callback() {
                @Override
                public void onPlay() {
                    press("play");
                }

                @Override
                public void onPause() {
                    press("pause");
                }

                @Override
                public void onStop() {
                    press("stop");
                }

                @Override
                public void onSkipToNext() {
                    press("next");
                }

                @Override
                public void onSkipToPrevious() {
                    press("back");
                }

                @Override
                public void onCustomAction(String action, Bundle extras) {
                    if (STOP.equals(action)) press("stop");
                }
            });
            session.setActive(true);
        }
        look();
        MediaMetadata.Builder about = new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, by);
        if (picture != null) about.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, picture);
        session.setMetadata(about.build());
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                        | PlaybackState.ACTION_STOP | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS)
                .addCustomAction(STOP, "Stop", drawable("ic_stop"))
                .setState(going ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f).build());
        Intent open = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                .setClass(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        Intent stop = new Intent(this, Reading.class).setAction(STOP);
        Notification n = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(drawable("ic_listening")).setLargeIcon(picture)
                .setDeleteIntent(PendingIntent.getService(this, 1, stop, PendingIntent.FLAG_IMMUTABLE))
                .setContentTitle(title).setContentText(by)
                .setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE))
                .setOngoing(going).setShowWhen(false).setVisibility(Notification.VISIBILITY_PUBLIC)
                .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()))
                .build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(ID, n);
    }

    private int drawable(String name) {
        return getResources().getIdentifier(name, "drawable", getPackageName());
    }

    /** Fetches the cover, unless it is the same as before. */
    private static void look() {
        String which = cover == null || !cover.exists() ? "" : cover.getPath() + cover.lastModified();
        if (which.equals(pictured)) return;
        pictured = which;
        picture = null;
        if (which.isEmpty()) return;
        try {
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(cover.getPath(), o);
            o.inSampleSize = Math.max(1, Math.max(o.outWidth, o.outHeight) / COVER_SIDE);
            o.inJustDecodeBounds = false;
            picture = BitmapFactory.decodeFile(cover.getPath(), o);
        } catch (RuntimeException e) {
            Log.w(TAG, "no cover for the notification", e);
        }
    }

    private static void press(String what) {
        MainActivity.tell("{\"type\":\"media\",\"act\":\"" + what + "\"}");
    }

    @Override
    public void onTaskRemoved(Intent intent) { // swiped away from the list of recent apps: only what is being read stays
        if (going()) return;
        wanted = false;
        stopSelf();
    }

    @Override
    public void onDestroy() {
        if (session != null) session.release();
        session = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
