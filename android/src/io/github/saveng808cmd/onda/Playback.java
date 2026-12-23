package io.github.saveng808cmd.onda;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Lo que suena ahora mismo, según cuenta la web. Solo se toca desde el hilo principal. */
final class Playback {
    /** Quien sabe mandarle órdenes a la web: play, pause, next, prev, seek. */
    interface Remote {
        void send(String command, double seconds);
    }

    static Remote remote;

    static String title = "";
    static String artist = "";
    static String album = "";
    static String art = "";
    static boolean live;
    static boolean video;
    static boolean playing;
    static long timeMs;
    static long durationMs;
    static Bitmap cover;

    private static final int COVER = 512;
    private static final int MAX_BYTES = 8 * 1024 * 1024;
    private static final ExecutorService NET = Executors.newSingleThreadExecutor();
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    private Playback() { }

    static void send(String command) {
        if (remote != null) remote.send(command, 0);
    }

    static void seek(long ms) {
        if (remote != null) remote.send("seek", ms / 1000.0);
    }

    static void setTrack(Context context, JSONObject m) {
        title = m.optString("title");
        artist = m.optString("artist");
        album = m.optString("album");
        live = m.optBoolean("live");
        video = m.optBoolean("video");
        String url = m.optString("art");
        if (url.equals(art) && cover != null) return;
        art = url;
        cover = ownCover(context);
        if (url.startsWith("https://")) {
            NET.execute(() -> {
                Bitmap b = download(url);
                if (b == null) return;
                MAIN.post(() -> {
                    if (!url.equals(art)) return; // ya suena otra
                    cover = b;
                    PlaybackService.refresh();
                });
            });
        }
    }

    static void setState(JSONObject m) {
        playing = m.optBoolean("playing");
        timeMs = (long) (m.optDouble("time", 0) * 1000);
        durationMs = (long) (m.optDouble("dur", 0) * 1000);
    }

    private static Bitmap ownCover(Context context) {
        Bitmap b = Bitmap.createBitmap(COVER, COVER, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(b);
        for (int id : new int[] {R.drawable.icono_fondo, R.drawable.icono_frente}) {
            Drawable d = context.getDrawable(id);
            d.setBounds(0, 0, COVER, COVER);
            d.draw(canvas);
        }
        return b;
    }

    private static Bitmap download(String address) {
        HttpURLConnection http = null;
        try {
            http = (HttpURLConnection) new URL(address).openConnection();
            http.setConnectTimeout(10000);
            http.setReadTimeout(10000);
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            try (InputStream in = http.getInputStream()) {
                byte[] buffer = new byte[16384];
                int n;
                while ((n = in.read(buffer)) > 0) {
                    bytes.write(buffer, 0, n);
                    if (bytes.size() > MAX_BYTES) return null;
                }
            }
            byte[] data = bytes.toByteArray();
            BitmapFactory.Options size = new BitmapFactory.Options();
            size.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(data, 0, data.length, size);
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = 1;
            while (Math.min(size.outWidth, size.outHeight) / (opts.inSampleSize * 2) >= COVER) opts.inSampleSize *= 2;
            return BitmapFactory.decodeByteArray(data, 0, data.length, opts);
        } catch (Exception | OutOfMemoryError e) {
            return null; // se queda la portada de Onda
        } finally {
            if (http != null) http.disconnect();
        }
    }
}
