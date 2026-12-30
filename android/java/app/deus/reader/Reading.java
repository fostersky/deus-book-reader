package app.deus.reader;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;

/**
 * Lets a book be read on while the screen is off. Only there if the reader has asked for that in the settings:
 * otherwise listening pauses together with the screen. Also passes on the buttons of headphones.
 */
public final class Reading extends Service {

    private static final String TAG = "Deus";
    private static final String CHANNEL = "listening";
    private static final int ID = 7;

    private static boolean wanted;
    private static boolean going;
    private static String title = "";
    private static String by = "";

    private MediaSession session;

    /** Whether the book is to be read on when the app goes out of sight. */
    static boolean on() {
        return wanted;
    }

    static void show(Context c, String what, String who, boolean playing) {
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
            });
            session.setActive(true);
        }
        session.setMetadata(new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, by).build());
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE
                        | PlaybackState.ACTION_STOP | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS)
                .setState(going ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f).build());
        Intent open = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                .setClass(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        Notification n = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(getResources().getIdentifier("ic_listening", "drawable", getPackageName()))
                .setContentTitle(title).setContentText(by)
                .setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE))
                .setOngoing(going).setShowWhen(false).setVisibility(Notification.VISIBILITY_PUBLIC)
                .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()))
                .build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(ID, n);
    }

    private static void press(String what) {
        MainActivity.tell("{\"type\":\"media\",\"act\":\"" + what + "\"}");
    }

    @Override
    public void onTaskRemoved(Intent intent) { // swiped away from the list of recent apps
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
