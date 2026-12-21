package com.restart.fitness;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.util.Base64;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Iterator;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

public class MainActivity extends Activity implements TextToSpeech.OnInitListener {
    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int REQ_SAVE_BACKUP = 1002;
    private static final String PREFS_NAME = "restart_fitness_native_prefs";
    private static final String KEY_REFRESH_TOKEN = "google_refresh_token";
    private static final String KEY_ACCESS_TOKEN = "google_access_token";
    private static final String KEY_ACCESS_EXPIRY = "google_access_expiry";
    private static final String KEY_PENDING_AUTH_RESULT = "pending_auth_result_json";

    // Persisted PKCE OAuth session so OS process recycling while Chrome is open never breaks login
    private static final String KEY_PKCE_VERIFIER = "oauth_pkce_verifier";
    private static final String KEY_PKCE_STATE = "oauth_pkce_state";
    private static final String KEY_PKCE_CLIENT_ID = "oauth_pkce_client_id";
    private static final String KEY_PKCE_CLIENT_SECRET = "oauth_pkce_client_secret";
    private static final String KEY_PKCE_REDIRECT_URI = "oauth_pkce_redirect_uri";

    // Persisted callback code/state captured by LocalAppServer (processed in foreground!)
    private static final String KEY_CB_CODE = "oauth_cb_code";
    private static final String KEY_CB_STATE = "oauth_cb_state";
    private static final String KEY_CB_ERROR = "oauth_cb_error";
    private static final String KEY_CB_PENDING = "oauth_cb_pending";

    private static final String GOOGLE_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";

    private WebView webView;
    private LocalAppServer localServer;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private ValueCallback<Uri[]> filePathCallback;
    private String pendingBackupJson = null;

    private final ExecutorService ioExecutor = Executors.newCachedThreadPool();
    private final AtomicBoolean exchangingOAuth = new AtomicBoolean(false);

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        try {
            Window window = getWindow();
            window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            window.setStatusBarColor(Color.parseColor("#0A0D12"));
            window.setNavigationBarColor(Color.parseColor("#0A0D12"));
        } catch (Exception ignored) {
        }

        tts = new TextToSpeech(this, this);

        localServer = new LocalAppServer(getAssets(), this::onOAuthCodeCapturedInLoopback);
        int port;
        try {
            port = localServer.start();
        } catch (Exception e) {
            finish();
            return;
        }

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0A0D12"));
        setContentView(webView);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setTextZoom(100);

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost();
                if ("127.0.0.1".equals(host) || "localhost".equals(host)) {
                    return false;
                }
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                    startActivity(intent);
                } catch (Exception ignored) {
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent intent = params.createIntent();
                    startActivityForResult(Intent.createChooser(intent, "选择文件、音频或视频"), REQ_FILE_CHOOSER);
                } catch (Exception e) {
                    try {
                        Intent fallback = new Intent(Intent.ACTION_GET_CONTENT);
                        fallback.addCategory(Intent.CATEGORY_OPENABLE);
                        fallback.setType("*/*");
                        startActivityForResult(Intent.createChooser(fallback, "选择文件"), REQ_FILE_CHOOSER);
                    } catch (Exception ex) {
                        filePathCallback = null;
                        return false;
                    }
                }
                return true;
            }
        });

        captureOAuthFromIntent(getIntent());
        webView.loadUrl("http://127.0.0.1:" + port + "/index.html");
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureOAuthFromIntent(intent);
        processPendingOAuthInForeground();
        flushPendingAuthToWebView();
    }

    @Override
    protected void onResume() {
        super.onResume();
        processPendingOAuthInForeground();
        flushPendingAuthToWebView();
    }

    @Override
    public void onInit(int status) {
        if (status == TextToSpeech.SUCCESS) {
            int res = tts.setLanguage(Locale.CHINA);
            if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
                tts.setLanguage(Locale.CHINESE);
            }
            tts.setSpeechRate(1.04f);
            ttsReady = true;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER) {
            if (filePathCallback == null) return;
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                Uri dataUri = data.getData();
                if (dataUri != null) {
                    results = new Uri[]{dataUri};
                } else {
                    ClipData clip = data.getClipData();
                    if (clip != null && clip.getItemCount() > 0) {
                        results = new Uri[clip.getItemCount()];
                        for (int i = 0; i < clip.getItemCount(); i++) {
                            results[i] = clip.getItemAt(i).getUri();
                        }
                    }
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        } else if (requestCode == REQ_SAVE_BACKUP) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null && pendingBackupJson != null) {
                try (OutputStream os = getContentResolver().openOutputStream(data.getData())) {
                    if (os != null) {
                        os.write(pendingBackupJson.getBytes(StandardCharsets.UTF_8));
                        os.flush();
                    }
                    evalJs("window.showToast && window.showToast('✓ 备份文件已保存')");
                } catch (Exception e) {
                    evalJs("window.showToast && window.showToast('保存备份失败')");
                }
            }
            pendingBackupJson = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null) {
            webView.evaluateJavascript("window.__handleAndroidBack ? window.__handleAndroidBack() : false", value -> {
                if (!"true".equals(value)) {
                    runOnUiThread(() -> MainActivity.super.onBackPressed());
                }
            });
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (tts != null) {
            tts.stop();
            tts.shutdown();
        }
        if (localServer != null) {
            localServer.stop();
        }
        ioExecutor.shutdownNow();
        super.onDestroy();
    }

    private static final String DEFAULT_ANDROID_CLIENT_ID = "89665057727-3t1atvmtd3ojfhukj8mf5serrj7vcin6.apps.googleusercontent.com";
    private static final String DEFAULT_ANDROID_SCHEME = "com.googleusercontent.apps.89665057727-3t1atvmtd3ojfhukj8mf5serrj7vcin6";

    private void evalJs(String script) {
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(script, null);
            }
        });
    }

    private String toBase64Utf8(String raw) {
        return Base64.encodeToString((raw == null ? "" : raw).getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
    }

    private void notifyOAuthProgress(String msg) {
        String b64 = toBase64Utf8(msg);
        evalJs("window.__onAndroidOAuthProgressB64 && window.__onAndroidOAuthProgressB64('" + b64 + "')");
    }

    private void onOAuthCodeCapturedInLoopback(String code, String state, String error) {
        getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit()
                .putString(KEY_CB_CODE, code == null ? "" : code)
                .putString(KEY_CB_STATE, state == null ? "" : state)
                .putString(KEY_CB_ERROR, error == null ? "" : error)
                .putBoolean(KEY_CB_PENDING, true)
                .apply();
    }

    private void captureOAuthFromIntent(Intent intent) {
        if (intent == null || intent.getData() == null) return;
        Uri uri = intent.getData();
        String scheme = uri.getScheme();
        boolean isGoogleNativeScheme = scheme != null && scheme.startsWith("com.googleusercontent.apps.");
        boolean isLegacyScheme = "restartfitness".equals(scheme) && "oauth-done".equals(uri.getHost());
        if (isGoogleNativeScheme || isLegacyScheme) {
            String code = uri.getQueryParameter("code");
            String state = uri.getQueryParameter("state");
            String error = uri.getQueryParameter("error");
            if ((code != null && !code.isEmpty()) || (error != null && !error.isEmpty())) {
                onOAuthCodeCapturedInLoopback(code, state, error);
            }
        }
    }

    private void processPendingOAuthInForeground() {
        SharedPreferences sp = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        if (!sp.getBoolean(KEY_CB_PENDING, false)) return;
        if (!exchangingOAuth.compareAndSet(false, true)) return;

        final String code = sp.getString(KEY_CB_CODE, "");
        final String state = sp.getString(KEY_CB_STATE, "");
        final String error = sp.getString(KEY_CB_ERROR, "");
        final String verifier = sp.getString(KEY_PKCE_VERIFIER, "");
        final String expectedState = sp.getString(KEY_PKCE_STATE, "");
        final String clientId = sp.getString(KEY_PKCE_CLIENT_ID, "");
        final String clientSecret = sp.getString(KEY_PKCE_CLIENT_SECRET, "");
        final String redirectUri = sp.getString(KEY_PKCE_REDIRECT_URI, "http://127.0.0.1:18421/oauth/callback");

        // Clear pending flag immediately so we never double-exchange the one-time code
        sp.edit().putBoolean(KEY_CB_PENDING, false)
                .remove(KEY_CB_CODE).remove(KEY_CB_STATE).remove(KEY_CB_ERROR)
                .apply();

        notifyOAuthProgress("已返回前台，正在向 Google 换取云盘访问令牌...");

        ioExecutor.submit(() -> {
            try {
                if (error != null && !error.isEmpty()) {
                    saveAndDeliverAuthResult(false, null, 0, "Google 授权被取消或拒绝：" + error);
                    return;
                }
                if (code == null || code.isEmpty()) {
                    saveAndDeliverAuthResult(false, null, 0, "未收到 Google 授权码，请重试。");
                    return;
                }
                if (expectedState != null && !expectedState.isEmpty() && !expectedState.equals(state)) {
                    saveAndDeliverAuthResult(false, null, 0, "OAuth state 不匹配（可能是旧标签页回调），请重新点一次连接。");
                    return;
                }
                if (clientId == null || clientId.isEmpty() || verifier == null || verifier.isEmpty()) {
                    saveAndDeliverAuthResult(false, null, 0, "缺少本机 PKCE 会话参数，请回到设置页重新点「连接 / 授权 Google 云盘」。");
                    return;
                }

                StringBuilder form = new StringBuilder();
                form.append("code=").append(URLEncoder.encode(code, "UTF-8"));
                form.append("&client_id=").append(URLEncoder.encode(clientId, "UTF-8"));
                if (clientSecret != null && !clientSecret.isEmpty()) {
                    form.append("&client_secret=").append(URLEncoder.encode(clientSecret, "UTF-8"));
                }
                form.append("&redirect_uri=").append(URLEncoder.encode(redirectUri, "UTF-8"));
                form.append("&grant_type=authorization_code");
                form.append("&code_verifier=").append(URLEncoder.encode(verifier, "UTF-8"));

                JSONObject resp = postTokenEndpoint(form.toString());
                if (resp.has("access_token")) {
                    String accessToken = resp.getString("access_token");
                    int expiresIn = resp.optInt("expires_in", 3500);
                    String refreshToken = resp.optString("refresh_token", "");
                    SharedPreferences.Editor ed = getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit();
                    ed.putString(KEY_ACCESS_TOKEN, accessToken);
                    ed.putLong(KEY_ACCESS_EXPIRY, System.currentTimeMillis() + expiresIn * 1000L);
                    if (!refreshToken.isEmpty()) {
                        ed.putString(KEY_REFRESH_TOKEN, refreshToken);
                    }
                    ed.apply();
                    saveAndDeliverAuthResult(true, accessToken, expiresIn, null);
                } else {
                    String msg = resp.optString("error_description", resp.optString("error", "令牌交换失败"));
                    saveAndDeliverAuthResult(false, null, 0, "Google 令牌交换失败：" + msg);
                }
            } catch (Exception e) {
                String msg = "无法连接 Google 令牌服务器（oauth2.googleapis.com）。请确认手机代理软件已开启「全局/TUN模式」或已将「重启日志」加入分应用代理名单。错误详情："
                        + e.getClass().getSimpleName() + ": " + e.getMessage();
                saveAndDeliverAuthResult(false, null, 0, msg);
            } finally {
                exchangingOAuth.set(false);
            }
        });
    }

    private void flushPendingAuthToWebView() {
        SharedPreferences sp = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String pendingJson = sp.getString(KEY_PENDING_AUTH_RESULT, "");
        if (pendingJson != null && !pendingJson.isEmpty()) {
            sp.edit().remove(KEY_PENDING_AUTH_RESULT).apply();
            String b64 = toBase64Utf8(pendingJson);
            evalJs("window.__onAndroidGoogleAuthB64 && window.__onAndroidGoogleAuthB64('" + b64 + "')");
        }
    }

    private JSONObject postTokenEndpoint(String formBody) throws Exception {
        URL url = new URL("https://oauth2.googleapis.com/token");
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod("POST");
        conn.setDoOutput(true);
        conn.setConnectTimeout(12000);
        conn.setReadTimeout(12000);
        conn.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
        try (OutputStream os = conn.getOutputStream()) {
            os.write(formBody.getBytes(StandardCharsets.UTF_8));
        }
        InputStream is = conn.getResponseCode() < 400 ? conn.getInputStream() : conn.getErrorStream();
        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
        }
        return new JSONObject(sb.toString());
    }

    private void saveAndDeliverAuthResult(boolean ok, String accessToken, int expiresIn, String error) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("ok", ok);
            if (accessToken != null) obj.put("accessToken", accessToken);
            obj.put("expiresIn", expiresIn);
            if (error != null) obj.put("error", error);
            String raw = obj.toString();
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                    .edit()
                    .putString(KEY_PENDING_AUTH_RESULT, raw)
                    .apply();
            String b64 = toBase64Utf8(raw);
            evalJs("window.__onAndroidGoogleAuthB64 && window.__onAndroidGoogleAuthB64('" + b64 + "')");
        } catch (Exception ignored) {
        }
    }

    private String randomBase64Url(int byteLen) {
        byte[] bytes = new byte[byteLen];
        new SecureRandom().nextBytes(bytes);
        return Base64.encodeToString(bytes, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
    }

    private String sha256Base64Url(String input) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        byte[] digest = md.digest(input.getBytes(StandardCharsets.US_ASCII));
        return Base64.encodeToString(digest, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
    }

    private JSONObject probeHost(String label, String urlStr) {
        JSONObject r = new JSONObject();
        long t0 = System.currentTimeMillis();
        try {
            r.put("label", label);
            URL url = new URL(urlStr);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(6000);
            conn.setReadTimeout(6000);
            conn.setInstanceFollowRedirects(false);
            int code = conn.getResponseCode();
            long ms = System.currentTimeMillis() - t0;
            r.put("ok", code > 0 && code < 500);
            r.put("status", code);
            r.put("ms", ms);
            conn.disconnect();
        } catch (Exception e) {
            try {
                r.put("ok", false);
                r.put("ms", System.currentTimeMillis() - t0);
                r.put("error", e.getClass().getSimpleName() + ": " + e.getMessage());
            } catch (Exception ignored) {
            }
        }
        return r;
    }

    public class AndroidBridge {
        @JavascriptInterface
        public boolean isAndroidApp() {
            return true;
        }

        @JavascriptInterface
        public String getDefaultGoogleClientId() {
            String fromRes = getString(R.string.default_google_client_id);
            return (fromRes != null && !fromRes.trim().isEmpty()) ? fromRes.trim() : DEFAULT_ANDROID_CLIENT_ID;
        }

        @JavascriptInterface
        public String getDefaultGoogleClientSecret() {
            return getString(R.string.default_google_client_secret);
        }

        @JavascriptInterface
        public String getDefaultGeminiApiKey() {
            return getString(R.string.default_gemini_api_key);
        }

        @JavascriptInterface
        public String getSavedAccessTokenJson() {
            SharedPreferences sp = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            String token = sp.getString(KEY_ACCESS_TOKEN, "");
            long expiry = sp.getLong(KEY_ACCESS_EXPIRY, 0L);
            if (token != null && !token.isEmpty() && System.currentTimeMillis() < expiry - 60000L) {
                try {
                    JSONObject obj = new JSONObject();
                    obj.put("accessToken", token);
                    obj.put("expiresIn", (int) ((expiry - System.currentTimeMillis()) / 1000L));
                    return obj.toString();
                } catch (Exception ignored) {
                }
            }
            return "";
        }

        @JavascriptInterface
        public void clearPendingAuthResult() {
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit().remove(KEY_PENDING_AUTH_RESULT).apply();
        }

        @JavascriptInterface
        public void speak(String text) {
            if (tts != null && ttsReady && text != null && !text.isEmpty()) {
                tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "coach_" + System.currentTimeMillis());
            }
        }

        @JavascriptInterface
        public void stopSpeak() {
            if (tts != null) {
                tts.stop();
            }
        }

        @JavascriptInterface
        public void setKeepScreenOn(boolean keepOn) {
            runOnUiThread(() -> {
                if (keepOn) {
                    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } else {
                    getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
            });
        }

        @JavascriptInterface
        public void shareText(String title, String text) {
            runOnUiThread(() -> {
                Intent intent = new Intent(Intent.ACTION_SEND);
                intent.setType("text/plain");
                intent.putExtra(Intent.EXTRA_SUBJECT, title);
                intent.putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(intent, title));
            });
        }

        @JavascriptInterface
        public void exportJsonFile(String filename, String jsonContent) {
            runOnUiThread(() -> {
                pendingBackupJson = jsonContent;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("application/json");
                intent.putExtra(Intent.EXTRA_TITLE, filename);
                startActivityForResult(intent, REQ_SAVE_BACKUP);
            });
        }

        @JavascriptInterface
        public boolean hasSavedGoogleRefreshToken() {
            SharedPreferences sp = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            String rt = sp.getString(KEY_REFRESH_TOKEN, "");
            return rt != null && !rt.isEmpty();
        }

        @JavascriptInterface
        public void clearGoogleAuth() {
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit()
                    .remove(KEY_REFRESH_TOKEN)
                    .remove(KEY_ACCESS_TOKEN)
                    .remove(KEY_ACCESS_EXPIRY)
                    .remove(KEY_PENDING_AUTH_RESULT)
                    .remove(KEY_CB_PENDING)
                    .apply();
        }

        @JavascriptInterface
        public void startGoogleDriveAuth(String clientId, String clientSecret) {
            try {
                String cleanId = (clientId == null || clientId.trim().isEmpty()) ? DEFAULT_ANDROID_CLIENT_ID : clientId.trim();
                String cleanSecret = clientSecret == null ? "" : clientSecret.trim();
                String verifier = randomBase64Url(48);
                String oauthState = randomBase64Url(16);
                String challenge = sha256Base64Url(verifier);

                // Use native Android Custom URI Scheme for Android OAuth clients (ZERO 127.0.0.1!)
                boolean useNativeAndroidScheme = DEFAULT_ANDROID_CLIENT_ID.equals(cleanId) || cleanSecret.isEmpty();
                String redirectUri;
                if (useNativeAndroidScheme) {
                    String prefix = cleanId.replace(".apps.googleusercontent.com", "");
                    redirectUri = "com.googleusercontent.apps." + prefix + ":/oauth2redirect";
                    cleanSecret = ""; // Android OAuth clients never send client_secret
                } else {
                    redirectUri = "http://127.0.0.1:" + localServer.getPort() + "/oauth/callback";
                }

                // Persist PKCE session in SharedPreferences so OS backgrounding never loses it
                getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit()
                        .putString(KEY_PKCE_VERIFIER, verifier)
                        .putString(KEY_PKCE_STATE, oauthState)
                        .putString(KEY_PKCE_CLIENT_ID, cleanId)
                        .putString(KEY_PKCE_CLIENT_SECRET, cleanSecret)
                        .putString(KEY_PKCE_REDIRECT_URI, redirectUri)
                        .putBoolean(KEY_CB_PENDING, false)
                        .apply();

                String authUrl = "https://accounts.google.com/o/oauth2/v2/auth"
                        + "?client_id=" + URLEncoder.encode(cleanId, "UTF-8")
                        + "&redirect_uri=" + URLEncoder.encode(redirectUri, "UTF-8")
                        + "&response_type=code"
                        + "&scope=" + URLEncoder.encode(GOOGLE_DRIVE_SCOPE, "UTF-8")
                        + "&code_challenge=" + URLEncoder.encode(challenge, "UTF-8")
                        + "&code_challenge_method=S256"
                        + "&state=" + URLEncoder.encode(oauthState, "UTF-8")
                        + "&access_type=offline"
                        + "&prompt=consent";

                runOnUiThread(() -> {
                    Intent browserIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(authUrl));
                    startActivity(browserIntent);
                });
            } catch (Exception e) {
                saveAndDeliverAuthResult(false, null, 0, "启动浏览器授权失败：" + e.getMessage());
            }
        }

        /**
         * Backup manual completion: if a phone browser blocks 127.0.0.1 redirect,
         * user can paste the callback URL (with ?code=...) directly into Settings.
         */
        @JavascriptInterface
        public void completeOAuthFromUrl(String callbackUrl) {
            try {
                Uri uri = Uri.parse(callbackUrl == null ? "" : callbackUrl.trim());
                String code = uri.getQueryParameter("code");
                String state = uri.getQueryParameter("state");
                String error = uri.getQueryParameter("error");
                if ((code == null || code.isEmpty()) && (error == null || error.isEmpty())) {
                    saveAndDeliverAuthResult(false, null, 0, "链接里未找到 code= 参数，请确认复制了浏览器跳转后的完整地址。");
                    return;
                }
                onOAuthCodeCapturedInLoopback(code, state, error);
                processPendingOAuthInForeground();
            } catch (Exception e) {
                saveAndDeliverAuthResult(false, null, 0, "解析回调链接失败：" + e.getMessage());
            }
        }

        @JavascriptInterface
        public void refreshGoogleDriveToken(String clientId, String clientSecret) {
            String rt = getSharedPreferences(PREFS_NAME, MODE_PRIVATE).getString(KEY_REFRESH_TOKEN, "");
            if (rt == null || rt.isEmpty()) {
                saveAndDeliverAuthResult(false, null, 0, "尚未保存登录凭证，请重新授权");
                return;
            }
            ioExecutor.submit(() -> {
                try {
                    StringBuilder form = new StringBuilder();
                    form.append("client_id=").append(URLEncoder.encode(clientId.trim(), "UTF-8"));
                    if (clientSecret != null && !clientSecret.trim().isEmpty()) {
                        form.append("&client_secret=").append(URLEncoder.encode(clientSecret.trim(), "UTF-8"));
                    }
                    form.append("&refresh_token=").append(URLEncoder.encode(rt, "UTF-8"));
                    form.append("&grant_type=refresh_token");

                    JSONObject resp = postTokenEndpoint(form.toString());
                    if (resp.has("access_token")) {
                        String at = resp.getString("access_token");
                        int exp = resp.optInt("expires_in", 3500);
                        getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit()
                                .putString(KEY_ACCESS_TOKEN, at)
                                .putLong(KEY_ACCESS_EXPIRY, System.currentTimeMillis() + exp * 1000L)
                                .apply();
                        saveAndDeliverAuthResult(true, at, exp, null);
                    } else {
                        String msg = resp.optString("error_description", resp.optString("error", "静默刷新失败，请重新授权"));
                        saveAndDeliverAuthResult(false, null, 0, msg);
                    }
                } catch (Exception e) {
                    saveAndDeliverAuthResult(false, null, 0, "刷新令牌网络失败（请检查代理是否覆盖本机 App）：" + e.getMessage());
                }
            });
        }

        /**
         * Native HTTPS request proxy so Gemini & Google Drive APIs bypass any WebView CORS/fetch quirks.
         */
        @JavascriptInterface
        public void nativeHttpRequest(String reqId, String urlStr, String method, String headersJson, String body) {
            ioExecutor.submit(() -> {
                JSONObject out = new JSONObject();
                try {
                    URL url = new URL(urlStr);
                    HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                    conn.setRequestMethod(method == null || method.isEmpty() ? "GET" : method);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    if (headersJson != null && !headersJson.isEmpty()) {
                        JSONObject hdrs = new JSONObject(headersJson);
                        Iterator<String> keys = hdrs.keys();
                        while (keys.hasNext()) {
                            String k = keys.next();
                            conn.setRequestProperty(k, hdrs.optString(k, ""));
                        }
                    }
                    if (body != null && !body.isEmpty() && !"GET".equalsIgnoreCase(method) && !"HEAD".equalsIgnoreCase(method)) {
                        conn.setDoOutput(true);
                        try (OutputStream os = conn.getOutputStream()) {
                            os.write(body.getBytes(StandardCharsets.UTF_8));
                        }
                    }
                    int status = conn.getResponseCode();
                    InputStream is = status < 400 ? conn.getInputStream() : conn.getErrorStream();
                    StringBuilder sb = new StringBuilder();
                    if (is != null) {
                        try (BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
                            String line;
                            while ((line = br.readLine()) != null) sb.append(line);
                        }
                    }
                    out.put("ok", status >= 200 && status < 300);
                    out.put("status", status);
                    out.put("text", sb.toString());
                    conn.disconnect();
                } catch (Exception e) {
                    try {
                        out.put("ok", false);
                        out.put("status", 0);
                        out.put("error", e.getClass().getSimpleName() + ": " + e.getMessage());
                    } catch (Exception ignored) {
                    }
                }
                String b64Id = toBase64Utf8(reqId);
                String b64Res = toBase64Utf8(out.toString());
                evalJs("window.__onNativeHttpResultB64 && window.__onNativeHttpResultB64('" + b64Id + "', '" + b64Res + "')");
            });
        }

        @JavascriptInterface
        public void runNetworkDiagnostics() {
            ioExecutor.submit(() -> {
                try {
                    JSONObject report = new JSONObject();
                    report.put("gemini", probeHost("Gemini API (generativelanguage.googleapis.com)", "https://generativelanguage.googleapis.com/v1beta/models"));
                    report.put("oauth", probeHost("Google OAuth (oauth2.googleapis.com)", "https://oauth2.googleapis.com/token"));
                    report.put("drive", probeHost("Google Drive (www.googleapis.com)", "https://www.googleapis.com/drive/v3/about"));
                    String b64 = toBase64Utf8(report.toString());
                    evalJs("window.__onNetworkDiagResultB64 && window.__onNetworkDiagResultB64('" + b64 + "')");
                } catch (Exception ignored) {
                }
            });
        }
    }
}
