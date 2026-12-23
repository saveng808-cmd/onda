package io.github.saveng808cmd.onda;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.IntentSender;
import android.content.pm.ActivityInfo;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import com.google.android.gms.auth.api.identity.AuthorizationClient;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.ConnectionResult;
import com.google.android.gms.common.GoogleApiAvailability;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Scope;
import com.google.android.gms.tasks.Task;
import com.google.android.gms.tasks.Tasks;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/** Enseña la web de Onda y habla con ella por un canal privado. */
public final class MainActivity extends Activity implements Playback.Remote {
    private static final String HOST = "saveng808-cmd.github.io";
    private static final Uri ORIGIN = Uri.parse("https://" + HOST);
    private static final String HOME = ORIGIN + "/onda/";
    private static final String OFFLINE = "file:///android_asset/sin-conexion.html";
    private static final int PICK_FILES = 1;
    private static final int SAVE_FILE = 2;
    private static final int SIGN_IN = 3;
    /** Solo leer: las listas del usuario y buscar vídeos. */
    private static final Scope YOUTUBE = new Scope("https://www.googleapis.com/auth/youtube.readonly");

    private final Handler handler = new Handler(Looper.getMainLooper());
    private FrameLayout root;
    private WebView web;
    private WebMessagePort port;
    /** La web de YouTube por encima de Onda, para elegir un vídeo. */
    private LinearLayout panel;
    private WebView youtube;
    /** Se busca el canal de un artista, no un vídeo. */
    private boolean wantsChannel;
    /** Sube con cada página: descarta los intentos de conexión de la anterior. */
    private int visit;
    private boolean offline;
    private int insetTop;
    private int insetBottom;
    private ValueCallback<Uri[]> picking;
    private int signing;
    private String saving;
    /** Texto compartido desde otra app, hasta que la web esté lista para recibirlo. */
    private String shared;
    private View fullscreen;
    private WebChromeClient.CustomViewCallback fullscreenDone;

    /** Avisa a la web de si hay internet y, si no se pudo abrir, la abre al volver. */
    private final ConnectivityManager.NetworkCallback network = new ConnectivityManager.NetworkCallback() {
        @Override
        public void onCapabilitiesChanged(Network net, NetworkCapabilities can) {
            if (!can.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)) return;
            web.setNetworkAvailable(true);
            if (offline) web.loadUrl(HOME);
        }

        @Override
        public void onLost(Network net) {
            web.setNetworkAvailable(false);
        }
    };

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.fondo));
        setContentView(root);
        edgeToEdge();
        Playback.remote = this;
        if (state == null) takeShared(getIntent());
        openWeb();
        getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(network, handler);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        takeShared(intent);
        sendShared();
    }

    private void takeShared(Intent intent) {
        if (!Intent.ACTION_SEND.equals(intent.getAction())) return;
        shared = intent.getStringExtra(Intent.EXTRA_TEXT);
        closeYoutube();
    }

    private void openWeb() {
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        // Aunque no se vea, el proceso que hace sonar la música es importante.
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // para pasar solo a la siguiente canción
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Dialogs());
        root.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
        web.loadUrl(HOME);
    }

    // No se llama a web.onPause(): eso pararía la música al apagar la pantalla.
    // La web de YouTube sí se para: no puede quedarse sonando sin verse.

    @Override
    protected void onStop() {
        super.onStop();
        if (youtube != null) youtube.onPause();
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (youtube != null) youtube.onResume();
    }

    @Override
    protected void onDestroy() {
        getSystemService(ConnectivityManager.class).unregisterNetworkCallback(network);
        PlaybackService.end();
        if (Playback.remote == this) Playback.remote = null;
        handler.removeCallbacksAndMessages(null);
        closeYoutube();
        root.removeAllViews();
        web.destroy();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (fullscreen != null) leaveFullscreen();
        else if (youtube != null && youtube.canGoBack() && !atResults()) youtube.goBack();
        else if (panel != null) closeYoutube();
        else if (web.canGoBack()) web.goBack();
        else moveTaskToBack(true); // como el botón de inicio: la música sigue
    }

    // ---------- Canal con la web ----------

    /** Ofrece un canal hasta que la web responde: puede tardar un poco en estar lista. */
    private void connect(int forVisit, int tries) {
        if (forVisit != visit || port != null || tries == 0) return;
        WebMessagePort[] pair = web.createWebMessageChannel();
        pair[0].setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
            @Override
            public void onMessage(WebMessagePort from, WebMessage message) {
                if (forVisit != visit) return;
                try {
                    receive(from, new JSONObject(message.getData()));
                } catch (JSONException e) {
                    // mensaje roto: se ignora
                }
            }
        }, handler);
        web.postWebMessage(new WebMessage("onda-android", new WebMessagePort[] {pair[1]}), ORIGIN);
        handler.postDelayed(() -> connect(forVisit, tries - 1), 700);
    }

    private void receive(WebMessagePort from, JSONObject m) {
        switch (m.optString("type")) {
            case "hello":
                port = from;
                sendCaps();
                sendInsets();
                sendShared();
                break;
            case "track":
                Playback.setTrack(this, m);
                break;
            case "state":
                Playback.setState(m);
                PlaybackService.sync(this);
                keepScreenOn(Playback.video && Playback.playing);
                break;
            case "auth":
                authorize(m.optInt("id"), m.optBoolean("ask"), m.optString("old"));
                break;
            case "youtube":
                openYoutube(m.optString("q"), m.optString("hint"), "channel".equals(m.optString("kind")));
                break;
            case "save":
                save(m.optString("name", "onda.json"), m.optString("text"));
                break;
            default:
        }
    }

    @Override
    public void send(String command, double seconds) {
        try {
            post(new JSONObject().put("cmd", command).put("time", seconds));
        } catch (JSONException e) {
            // solo pasaría con un número imposible
        }
    }

    private void sendShared() {
        if (port == null || shared == null) return;
        try {
            post(new JSONObject().put("cmd", "share").put("text", shared));
        } catch (JSONException e) {
            // no puede pasar con un texto
        }
        shared = null;
    }

    private void post(JSONObject m) {
        if (port != null) port.postMessage(new WebMessage(m.toString()));
    }

    // ---------- Buscar en YouTube ----------

    /**
     * Enseña los resultados en la propia web de YouTube, sin cambiarla ni leerla. Al tocar un vídeo
     * se cierra y Onda lo pone en el reproductor oficial.
     */
    private void openYoutube(String query, String hint, boolean channel) {
        closeYoutube();
        wantsChannel = channel;
        if (Playback.video && Playback.playing) send("pause", 0); // su vídeo quedaría tapado
        int dp = Math.round(getResources().getDisplayMetrics().density);

        ImageButton back = new ImageButton(this);
        back.setImageResource(R.drawable.ic_atras);
        back.setContentDescription("Volver a Onda");
        TypedValue ripple = new TypedValue();
        getTheme().resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, ripple, true);
        back.setBackgroundResource(ripple.resourceId);
        back.setOnClickListener(v -> closeYoutube());

        TextView title = new TextView(this);
        title.setText(hint);
        title.setTextColor(Color.WHITE);
        title.setTextSize(16);
        title.setSingleLine();
        title.setEllipsize(TextUtils.TruncateAt.END);

        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(4 * dp, 0, 16 * dp, 0);
        bar.addView(back, new LinearLayout.LayoutParams(48 * dp, 48 * dp));
        bar.addView(title, new LinearLayout.LayoutParams(0, -2, 1));

        youtube = new WebView(this);
        youtube.setBackgroundColor(getColor(R.color.fondo));
        WebSettings s = youtube.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        youtube.setWebViewClient(new Youtube());

        panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setBackgroundColor(getColor(R.color.fondo));
        panel.setClickable(true); // lo que se toque aquí no llega a la web de debajo
        panel.addView(bar, new LinearLayout.LayoutParams(-1, 52 * dp));
        panel.addView(youtube, new LinearLayout.LayoutParams(-1, 0, 1));
        padPanel();
        root.addView(panel, new FrameLayout.LayoutParams(-1, -1));
        web.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        youtube.requestFocus();
        Uri page = channel
                ? Uri.parse("https://music.youtube.com/search").buildUpon().appendQueryParameter("q", query).build()
                : Uri.parse("https://m.youtube.com/results").buildUpon().appendQueryParameter("search_query", query).build();
        youtube.loadUrl(page.toString());
    }

    private void padPanel() {
        if (panel != null) panel.setPadding(0, insetTop, 0, insetBottom);
    }

    private void closeYoutube() {
        if (panel == null) return;
        root.removeView(panel);
        youtube.destroy();
        panel = null;
        youtube = null;
        web.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
        web.requestFocus();
    }

    /** En los resultados, atrás cierra: lo anterior sería su aviso de cookies, que vuelve a traer aquí. */
    private boolean atResults() {
        String path = Uri.parse(String.valueOf(youtube.getUrl())).getPath();
        return "/results".equals(path) || "/search".equals(path);
    }

    private static boolean isYoutube(Uri url) {
        String host = url.getHost();
        return "https".equals(url.getScheme()) && host != null && (host.equals("youtube.com") || host.endsWith(".youtube.com"));
    }

    /** El vídeo, o el canal, de una dirección de YouTube; null si es otra página suya. */
    private String chosen(Uri url) {
        if (!isYoutube(url)) return null;
        String path = String.valueOf(url.getPath());
        if (wantsChannel) {
            String channel = path.startsWith("/channel/") ? url.getLastPathSegment() : null;
            return channel != null && channel.matches("UC[\\w-]{22}") ? channel : null;
        }
        String id = path.equals("/watch") ? url.getQueryParameter("v") : path.startsWith("/shorts/") ? url.getLastPathSegment() : null;
        return id != null && id.matches("[\\w-]{11}") ? id : null;
    }

    private void picked(WebView from, String id) {
        if (from != youtube) return; // ya se había elegido uno
        closeYoutube();
        try {
            post(new JSONObject().put("cmd", wantsChannel ? "channel" : "video").put("id", id));
        } catch (JSONException e) {
            // no puede pasar con un texto
        }
    }

    private final class Youtube extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!request.isForMainFrame()) return false;
            String id = chosen(url);
            if (id != null) {
                handler.post(() -> picked(view, id));
                return true;
            }
            if (isYoutube(url) || "consent.google.com".equals(url.getHost())) return false;
            if ("accounts.google.com".equals(url.getHost())) toast("Aquí no hace falta entrar con tu cuenta");
            return true; // nada más se abre desde aquí, tampoco la app de YouTube
        }

        /** YouTube cambia de página sin recargar: aquí se ve a cuál. */
        @Override
        public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
            String id = chosen(Uri.parse(url));
            if (id != null) handler.post(() -> picked(view, id));
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view == youtube) closeYoutube();
            return true;
        }
    }

    // ---------- Cuenta de Google ----------

    /** Qué puede hacer esta app: si hay cuentas de Google en el móvil y qué versión es. */
    private void sendCaps() {
        boolean ok = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(this) == ConnectionResult.SUCCESS;
        try {
            post(new JSONObject().put("cmd", "caps").put("google", ok).put("youtube", true).put("version", BuildConfig.VERSION_CODE));
        } catch (JSONException e) {
            // no puede pasar con un sí o no
        }
    }

    /**
     * Pide permiso para leer YouTube. Con `ask` puede enseñar la elección de cuenta; sin él solo
     * renueva en silencio. `old` es un permiso caducado que hay que olvidar antes.
     */
    private void authorize(int id, boolean ask, String old) {
        AuthorizationClient google = Identity.getAuthorizationClient(this);
        AuthorizationRequest request = AuthorizationRequest.builder().setRequestedScopes(Collections.singletonList(YOUTUBE)).build();
        Task<Void> before = old.isEmpty() ? Tasks.forResult(null) : google.clearToken(ClearTokenRequest.builder().setToken(old).build());
        before.continueWithTask(done -> google.authorize(request))
                .addOnSuccessListener(result -> {
                    if (!result.hasResolution()) {
                        answer(id, result.getAccessToken(), "");
                    } else if (!ask || result.getPendingIntent() == null) {
                        answer(id, null, "login");
                    } else {
                        signing = id;
                        try {
                            startIntentSenderForResult(result.getPendingIntent().getIntentSender(), SIGN_IN, null, 0, 0, 0);
                        } catch (IntentSender.SendIntentException e) {
                            answer(id, null, "error");
                        }
                    }
                })
                .addOnFailureListener(e -> answer(id, null, reason(e)));
    }

    private void signedIn(Intent data) {
        try {
            AuthorizationResult result = Identity.getAuthorizationClient(this).getAuthorizationResultFromIntent(data);
            answer(signing, result.getAccessToken(), "");
        } catch (ApiException e) {
            answer(signing, null, reason(e));
        }
    }

    private static String reason(Exception e) {
        Log.w("Onda", "Google no da permiso", e);
        int code = e instanceof ApiException ? ((ApiException) e).getStatusCode() : 0;
        if (code == CommonStatusCodes.CANCELED) return "cancel";
        if (code == CommonStatusCodes.NETWORK_ERROR) return "network";
        if (code == CommonStatusCodes.DEVELOPER_ERROR) return "unregistered";
        return "error " + code;
    }

    private void answer(int id, String token, String error) {
        try {
            post(new JSONObject().put("cmd", "auth").put("id", id).put("token", token).put("error", error));
        } catch (JSONException e) {
            // no puede pasar con textos
        }
    }

    // ---------- Pantalla ----------

    private void edgeToEdge() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
        } else {
            root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
        if (Build.VERSION.SDK_INT >= 29) getWindow().setNavigationBarContrastEnforced(false);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            int left;
            int right;
            int keyboard;
            if (Build.VERSION.SDK_INT >= 30) {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                keyboard = insets.getInsets(WindowInsets.Type.ime()).bottom;
                left = bars.left;
                right = bars.right;
                insetTop = bars.top;
                insetBottom = bars.bottom;
            } else {
                int bottom = insets.getSystemWindowInsetBottom();
                insetBottom = insets.getStableInsetBottom();
                keyboard = bottom > insetBottom ? bottom : 0;
                left = insets.getSystemWindowInsetLeft();
                right = insets.getSystemWindowInsetRight();
                insetTop = insets.getSystemWindowInsetTop();
            }
            if (keyboard > 0) insetBottom = 0;
            if (fullscreen == null) root.setPadding(left, 0, right, keyboard);
            else root.setPadding(0, 0, 0, 0);
            padPanel();
            sendInsets();
            return insets;
        });
    }

    private void sendInsets() {
        float density = getResources().getDisplayMetrics().density;
        try {
            post(new JSONObject().put("cmd", "insets").put("top", Math.round(insetTop / density)).put("bottom", Math.round(insetBottom / density)));
        } catch (JSONException e) {
            // no puede pasar con enteros
        }
    }

    private void keepScreenOn(boolean on) {
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    private void leaveFullscreen() {
        if (fullscreen == null) return;
        root.removeView(fullscreen);
        fullscreen = null;
        fullscreenDone.onCustomViewHidden();
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        if (Build.VERSION.SDK_INT >= 30) getWindow().getInsetsController().show(WindowInsets.Type.systemBars());
        else root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        root.requestApplyInsets();
    }

    // ---------- Archivos ----------

    private void save(String name, String text) {
        saving = text;
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name);
        try {
            startActivityForResult(create, SAVE_FILE);
        } catch (ActivityNotFoundException e) {
            toast("Este móvil no tiene dónde guardar el archivo");
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request == PICK_FILES && picking != null) {
            Uri[] files = null;
            ClipData many = data == null ? null : data.getClipData();
            if (result == RESULT_OK && many != null) {
                files = new Uri[many.getItemCount()];
                for (int i = 0; i < files.length; i++) files[i] = many.getItemAt(i).getUri();
            } else if (result == RESULT_OK && data != null && data.getData() != null) {
                files = new Uri[] {data.getData()};
            }
            picking.onReceiveValue(files);
            picking = null;
        } else if (request == SIGN_IN) {
            if (result == RESULT_OK && data != null) signedIn(data);
            else answer(signing, null, "cancel");
        } else if (request == SAVE_FILE) {
            if (result == RESULT_OK && data != null && data.getData() != null && saving != null) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData(), "wt")) {
                    out.write(saving.getBytes(StandardCharsets.UTF_8));
                    toast("Copia guardada");
                } catch (Exception e) {
                    toast("No se ha podido guardar la copia");
                }
            }
            saving = null;
        }
    }

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }

    private final class Pages extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!request.isForMainFrame()) return false; // el reproductor de YouTube
            if (HOST.equals(url.getHost()) && "https".equals(url.getScheme()) && "/onda/".equals(url.getPath())) return false;
            // Lo demás se abre fuera, en el navegador o en su app.
            if ("https".equals(url.getScheme()) || "http".equals(url.getScheme())) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE));
                } catch (ActivityNotFoundException e) {
                    toast("No hay ninguna app para abrir ese enlace");
                }
            }
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
            visit++;
            port = null;
            offline = url.equals(OFFLINE);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (url.startsWith(HOME)) connect(visit, 20);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame() && request.getUrl().toString().startsWith(HOME)) view.loadUrl(OFFLINE);
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // Android ha cerrado el proceso de la web por falta de memoria: se abre otra vez.
            visit++;
            port = null;
            PlaybackService.end();
            root.removeView(web);
            web.destroy();
            openWeb();
            return true;
        }
    }

    private final class Dialogs extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> done, FileChooserParams params) {
            if (picking != null) picking.onReceiveValue(null);
            picking = done;
            boolean audio = String.join(",", params.getAcceptTypes()).contains("audio");
            Intent open = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(audio ? "audio/*" : "*/*")
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            try {
                startActivityForResult(open, PICK_FILES);
            } catch (ActivityNotFoundException e) {
                picking = null;
                toast("Este móvil no tiene ninguna app de archivos");
                return false;
            }
            return true;
        }

        @Override
        public void onShowCustomView(View view, CustomViewCallback done) {
            if (fullscreen != null) {
                done.onCustomViewHidden();
                return;
            }
            fullscreen = view;
            fullscreenDone = done;
            view.setBackgroundColor(Color.BLACK);
            root.setPadding(0, 0, 0, 0);
            root.addView(view, new FrameLayout.LayoutParams(-1, -1));
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            if (Build.VERSION.SDK_INT >= 30) getWindow().getInsetsController().hide(WindowInsets.Type.systemBars());
            else root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        }

        @Override
        public void onHideCustomView() {
            leaveFullscreen();
        }
    }
}
