package io.github.saveng808cmd.onda;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;

/**
 * Mantiene la música viva con la pantalla apagada: servicio en primer plano, controles en la
 * pantalla de bloqueo y el procesador y el wifi despiertos mientras suena.
 */
public final class PlaybackService extends Service {
    private static final String CHANNEL = "musica";
    private static final int NOTIFICATION = 1;
    /** En pausa se mantiene un rato, para poder seguir desde el bloqueo o los auriculares. */
    private static final long PAUSED_MS = 10 * 60 * 1000;

    private static PlaybackService running;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable stop = this::stopSelf;
    private MediaSession session;
    private PowerManager.WakeLock cpu;
    private WifiManager.WifiLock wifi;
    private boolean listening;

    /** Al desconectar los auriculares la música se para, no sale por el altavoz. */
    private final BroadcastReceiver unplugged = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            Playback.send("pause");
        }
    };

    /** La web ha cambiado de canción o de estado. */
    static void sync(Context context) {
        if (Playback.video) {
            // YouTube solo suena con el vídeo a la vista: nada de segundo plano.
            if (running != null) running.stopSelf();
        } else if (running != null) {
            running.show();
        } else if (Playback.playing) {
            try {
                context.startForegroundService(new Intent(context, PlaybackService.class));
            } catch (IllegalStateException e) {
                Log.w("Onda", "Android no deja arrancar el servicio ahora", e);
            }
        }
    }

    static void refresh() {
        if (running != null) running.show();
    }

    static void end() {
        if (running != null) running.stopSelf();
    }

    @Override
    public void onCreate() {
        super.onCreate();
        running = this;
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Música", NotificationManager.IMPORTANCE_LOW);
        channel.setShowBadge(false);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        getSystemService(NotificationManager.class).createNotificationChannel(channel);

        cpu = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "onda:musica");
        cpu.setReferenceCounted(false);
        wifi = ((WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE)).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "onda:musica");
        wifi.setReferenceCounted(false);

        session = new MediaSession(this, "Onda");
        session.setSessionActivity(openApp());
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { Playback.send("play"); }
            @Override public void onPause() { Playback.send("pause"); }
            @Override public void onStop() { Playback.send("pause"); }
            @Override public void onSkipToNext() { Playback.send("next"); }
            @Override public void onSkipToPrevious() { Playback.send("prev"); }
            @Override public void onSeekTo(long ms) { Playback.seek(ms); }
        });
        session.setActive(true);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        show();
        if (intent != null && intent.getAction() != null) Playback.send(intent.getAction());
        return START_NOT_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        stopSelf();
    }

    @Override
    public void onDestroy() {
        running = null;
        handler.removeCallbacks(stop);
        awake(false);
        session.release();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void show() {
        boolean playing = Playback.playing;
        long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP;
        if (!Playback.live) actions |= PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SEEK_TO;
        session.setPlaybackState(new PlaybackState.Builder()
                .setActions(actions)
                .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, Playback.timeMs, playing ? 1f : 0f)
                .build());
        session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, Playback.title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, Playback.artist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, Playback.album)
                .putLong(MediaMetadata.METADATA_KEY_DURATION, Playback.durationMs > 0 ? Playback.durationMs : -1)
                .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, Playback.cover)
                .build());

        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIFICATION, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(NOTIFICATION, notification());

        awake(playing);
        handler.removeCallbacks(stop);
        if (!playing) handler.postDelayed(stop, PAUSED_MS);
    }

    private Notification notification() {
        Notification.Builder b = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_onda)
                .setLargeIcon(Playback.cover)
                .setContentTitle(Playback.title)
                .setContentText(Playback.artist)
                .setContentIntent(openApp())
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setCategory(Notification.CATEGORY_TRANSPORT)
                .setShowWhen(false)
                .setOngoing(Playback.playing);
        Notification.MediaStyle style = new Notification.MediaStyle().setMediaSession(session.getSessionToken());
        Notification.Action toggle = Playback.playing ? action("pause", R.drawable.ic_pause, "Pausa") : action("play", R.drawable.ic_play, "Reproducir");
        if (Playback.live) {
            b.addAction(toggle);
            style.setShowActionsInCompactView(0);
        } else {
            b.addAction(action("prev", R.drawable.ic_prev, "Anterior")).addAction(toggle).addAction(action("next", R.drawable.ic_next, "Siguiente"));
            style.setShowActionsInCompactView(0, 1, 2);
        }
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.setStyle(style).build();
    }

    private Notification.Action action(String command, int icon, String label) {
        PendingIntent run = PendingIntent.getService(this, 0, new Intent(this, PlaybackService.class).setAction(command), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Action.Builder(Icon.createWithResource(this, icon), label, run).build();
    }

    private PendingIntent openApp() {
        Intent open = new Intent(this, MainActivity.class).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        return PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE);
    }

    private void awake(boolean on) {
        if (on) {
            cpu.acquire();
            wifi.acquire();
        } else {
            cpu.release();
            wifi.release();
        }
        if (on == listening) return;
        listening = on;
        if (on) registerReceiver(unplugged, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
        else unregisterReceiver(unplugged);
    }
}
