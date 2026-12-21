package com.restart.fitness;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.util.Base64;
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
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity implements TextToSpeech.OnInitListener {
    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int REQ_SAVE_BACKUP = 1002;
    private static final String PREFS_NAME = "restart_fitness_native_prefs";
    private static final String KEY_REFRESH_TOKEN = "google_refresh_token";
    private static final String KEY_ACCESS_TOKEN = "google_access_token";
    private static final String KEY_ACCESS_EXPIRY = "google_access_expiry";
    private static final String KEY_PENDING_AUTH_RESULT = "pending_auth_result_json";
    private static final String GOOGLE_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";

    private WebView webView;
    private LocalAppServer localServer;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private ValueCallback<Uri[]> filePathCallback;
    private String pendingBackupJson = null;

    // Pending PKCE OAuth state
    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();
    private volatile String pendingCodeVerifier = null;
    private volatile String pendingOAuthState = null;
    private volatile String pendingClientId = null;
    private volatile String pendingClientSecret = null;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        tts = new TextToSpeech(this, this);

        localServer = new LocalAppServer(getAssets(), this::handleOAuthCallbackSync);
        int port;
        try {
            port = localServer.start();
        } catch (Exception e) {
            finish();
            return;
        }

        webView = new WebView(this);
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
                    startActivityForResult(Intent.createChooser(intent, "选择文件或餐食照片"), REQ_FILE_CHOOSER);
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

        webView.loadUrl("http://127.0.0.1:" + port + "/index.html");
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        flushPendingAuthToWebView();
    }

    @Override
    protected void onResume() {
        super.onResume();
        flushPendingAuthToWebView();
    }

    @Override
    public void onInit(int status) {
        if (status == TextToSpeech.SUCCESS) {
            int res = tts.setLanguage(Locale.CHINA);
            if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
                tts.setLanguage(Locale.CHINESE);
            }
            tts.setSpeechRate(1.02f);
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

    private void evalJs(String script) {
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(script, null);
            }
        });
    }

    private void flushPendingAuthToWebView() {
        SharedPreferences sp = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String pendingJson = sp.getString(KEY_PENDING_AUTH_RESULT, "");
        if (pendingJson != null && !pendingJson.isEmpty()) {
            sp.edit().remove(KEY_PENDING_AUTH_RESULT).apply();
            String quoted = JSONObject.quote(pendingJson);
            evalJs("window.__onAndroidGoogleAuth && window.__onAndroidGoogleAuth(JSON.parse(" + quoted + "))");
        }
    }

    /**
     * Runs synchronously on LocalAppServer's worker thread so Chrome displays
     * the real token-exchange result AND persists tokens before redirecting back.
     */
    private LocalAppServer.OAuthOutcome handleOAuthCallbackSync(String code, String state, String error) {
        if (error != null || code == null) {
            String errMsg = "Google 授权未完成：" + (error != null ? error : "缺少授权码");
            saveAndDeliverAuthResult(false, null, 0, errMsg);
            return new LocalAppServer.OAuthOutcome(false, errMsg);
        }
        if (pendingOAuthState == null || !pendingOAuthState.equals(state)) {
            String errMsg = "OAuth 状态已失效（可能 App 刚重启），请返回 App 重新点一次授权。";
            saveAndDeliverAuthResult(false, null, 0, errMsg);
            return new LocalAppServer.OAuthOutcome(false, errMsg);
        }
        String verifier = pendingCodeVerifier;
        String clientId = pendingClientId;
        String clientSecret = pendingClientSecret;
        String redirectUri = "http://127.0.0.1:" + localServer.getPort() + "/oauth/callback";

        try {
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
                return new LocalAppServer.OAuthOutcome(true, "登录凭证已安全保存到本机，正在返回「重启日志」自动同步云盘数据。");
            } else {
                String msg = resp.optString("error_description", resp.optString("error", "令牌交换失败"));
                saveAndDeliverAuthResult(false, null, 0, msg);
                return new LocalAppServer.OAuthOutcome(false, "令牌交换失败：" + msg);
            }
        } catch (Exception e) {
            String msg = "连接 Google 服务器失败（请检查代理是否覆盖本机 App）：" + e.getMessage();
            saveAndDeliverAuthResult(false, null, 0, msg);
            return new LocalAppServer.OAuthOutcome(false, msg);
        }
    }

    private JSONObject postTokenEndpoint(String formBody) throws Exception {
        URL url = new URL("https://oauth2.googleapis.com/token");
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod("POST");
        conn.setDoOutput(true);
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(15000);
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
            // Always persist pending result so even if WebView is paused in background, onResume delivers it!
            getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                    .edit()
                    .putString(KEY_PENDING_AUTH_RESULT, raw)
                    .apply();
            String quoted = JSONObject.quote(raw);
            evalJs("window.__onAndroidGoogleAuth && window.__onAndroidGoogleAuth(JSON.parse(" + quoted + "))");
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

    public class AndroidBridge {
        @JavascriptInterface
        public boolean isAndroidApp() {
            return true;
        }

        @JavascriptInterface
        public String getDefaultGoogleClientId() {
            return getString(R.string.default_google_client_id);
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
                    .apply();
        }

        @JavascriptInterface
        public void startGoogleDriveAuth(String clientId, String clientSecret) {
            try {
                pendingClientId = clientId == null ? "" : clientId.trim();
                pendingClientSecret = clientSecret == null ? "" : clientSecret.trim();
                pendingCodeVerifier = randomBase64Url(48);
                pendingOAuthState = randomBase64Url(16);
                String challenge = sha256Base64Url(pendingCodeVerifier);
                String redirectUri = "http://127.0.0.1:" + localServer.getPort() + "/oauth/callback";

                String authUrl = "https://accounts.google.com/o/oauth2/v2/auth"
                        + "?client_id=" + URLEncoder.encode(pendingClientId, "UTF-8")
                        + "&redirect_uri=" + URLEncoder.encode(redirectUri, "UTF-8")
                        + "&response_type=code"
                        + "&scope=" + URLEncoder.encode(GOOGLE_DRIVE_SCOPE, "UTF-8")
                        + "&code_challenge=" + URLEncoder.encode(challenge, "UTF-8")
                        + "&code_challenge_method=S256"
                        + "&state=" + URLEncoder.encode(pendingOAuthState, "UTF-8")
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
                    saveAndDeliverAuthResult(false, null, 0, "刷新令牌网络失败：" + e.getMessage());
                }
            });
        }
    }
}
