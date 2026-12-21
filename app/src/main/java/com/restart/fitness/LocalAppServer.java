package com.restart.fitness;

import android.content.res.AssetManager;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Lightweight 127.0.0.1 loopback HTTP server serving bundled assets/www/
 * and synchronously completing RFC 8252 Google OAuth2 loopback callbacks.
 */
public class LocalAppServer {
    public static class OAuthOutcome {
        public final boolean ok;
        public final String message;
        public OAuthOutcome(boolean ok, String message) {
            this.ok = ok;
            this.message = message;
        }
    }

    public interface OAuthCallbackListener {
        OAuthOutcome onOAuthCallbackSync(String code, String state, String error);
    }

    private final AssetManager assets;
    private final OAuthCallbackListener oauthListener;
    private ServerSocket serverSocket;
    private ExecutorService executor;
    private volatile boolean running = false;
    private int port = 18421;

    public LocalAppServer(AssetManager assets, OAuthCallbackListener oauthListener) {
        this.assets = assets;
        this.oauthListener = oauthListener;
    }

    public int start() throws IOException {
        InetAddress loopback = InetAddress.getByName("127.0.0.1");
        try {
            serverSocket = new ServerSocket(18421, 16, loopback);
        } catch (IOException e) {
            serverSocket = new ServerSocket(0, 16, loopback);
        }
        port = serverSocket.getLocalPort();
        running = true;
        executor = Executors.newCachedThreadPool();

        executor.submit(() -> {
            while (running && !serverSocket.isClosed()) {
                try {
                    Socket client = serverSocket.accept();
                    executor.submit(() -> handleClient(client));
                } catch (IOException ignored) {
                }
            }
        });
        return port;
    }

    public int getPort() {
        return port;
    }

    public void stop() {
        running = false;
        try {
            if (serverSocket != null) serverSocket.close();
        } catch (IOException ignored) {
        }
        if (executor != null) executor.shutdownNow();
    }

    private void handleClient(Socket socket) {
        try (Socket s = socket;
             BufferedReader reader = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.UTF_8));
             OutputStream out = s.getOutputStream()) {

            String requestLine = reader.readLine();
            if (requestLine == null || requestLine.isEmpty()) return;
            String[] parts = requestLine.split(" ");
            if (parts.length < 2) return;
            String fullPath = parts[1];

            String line;
            while ((line = reader.readLine()) != null && !line.isEmpty()) {
                // drain headers
            }

            String pathOnly = fullPath;
            String query = "";
            int qIdx = fullPath.indexOf('?');
            if (qIdx >= 0) {
                pathOnly = fullPath.substring(0, qIdx);
                query = fullPath.substring(qIdx + 1);
            }

            if ("/oauth/callback".equals(pathOnly)) {
                Map<String, String> params = parseQuery(query);
                String code = params.get("code");
                String state = params.get("state");
                String error = params.get("error");
                OAuthOutcome outcome = oauthListener != null
                        ? oauthListener.onOAuthCallbackSync(code, state, error)
                        : new OAuthOutcome(false, "应用回调未就绪");

                String title = outcome.ok ? "Google 云盘授权成功" : "Google 授权失败";
                String color = outcome.ok ? "#1b6b50" : "#b42318";
                String safeMsg = escapeHtml(outcome.message == null ? "" : outcome.message);
                String returnUrl = "intent://oauth-done#Intent;scheme=restartfitness;package=com.restart.fitness;end";
                String html = "<!DOCTYPE html><html lang=\"zh-CN\"><head><meta charset=\"UTF-8\">"
                        + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
                        + "<title>" + title + "</title></head>"
                        + "<body style=\"font-family:sans-serif;text-align:center;padding:48px 20px;background:#f5f6f5;color:#121714;\">"
                        + "<div style=\"max-width:360px;margin:0 auto;background:#fff;border:1px solid #e3e7e4;border-radius:16px;padding:28px 20px;\">"
                        + "<h2 style=\"color:" + color + ";margin:0 0 12px;\">" + title + "</h2>"
                        + "<p style=\"color:#58625d;font-size:14px;line-height:1.6;margin:0 0 22px;\">" + safeMsg + "</p>"
                        + "<a href=\"" + returnUrl + "\" style=\"display:block;padding:13px 18px;background:#1b6b50;color:#fff;text-decoration:none;border-radius:10px;font-weight:700;font-size:15px;\">点击返回「重启日志」App</a>"
                        + "<p style=\"color:#8a948e;font-size:12px;margin-top:14px;\">若未自动跳转，点上方绿色按钮或直接从后台切回 App 即可。</p>"
                        + "</div>"
                        + (outcome.ok ? "<script>setTimeout(function(){window.location.href='" + returnUrl + "';},350);</script>" : "")
                        + "</body></html>";
                sendResponse(out, "200 OK", "text/html; charset=utf-8", html.getBytes(StandardCharsets.UTF_8));
                return;
            }

            if ("/".equals(pathOnly)) pathOnly = "/index.html";
            if (pathOnly.contains("..")) {
                sendResponse(out, "403 Forbidden", "text/plain; charset=utf-8", "Forbidden".getBytes(StandardCharsets.UTF_8));
                return;
            }

            String assetPath = "www" + pathOnly;
            try (InputStream is = assets.open(assetPath)) {
                byte[] data = readAllBytes(is);
                sendResponse(out, "200 OK", guessMime(pathOnly), data);
            } catch (IOException e) {
                sendResponse(out, "404 Not Found", "text/plain; charset=utf-8", "Not Found".getBytes(StandardCharsets.UTF_8));
            }
        } catch (Exception ignored) {
        }
    }

    private String escapeHtml(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }

    private void sendResponse(OutputStream out, String status, String mime, byte[] body) throws IOException {
        String headers = "HTTP/1.1 " + status + "\r\n"
                + "Content-Type: " + mime + "\r\n"
                + "Content-Length: " + body.length + "\r\n"
                + "Cache-Control: no-cache\r\n"
                + "Connection: close\r\n\r\n";
        out.write(headers.getBytes(StandardCharsets.UTF_8));
        out.write(body);
        out.flush();
    }

    private byte[] readAllBytes(InputStream is) throws IOException {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int len;
        while ((len = is.read(buf)) != -1) {
            bos.write(buf, 0, len);
        }
        return bos.toByteArray();
    }

    private String guessMime(String path) {
        if (path.endsWith(".html")) return "text/html; charset=utf-8";
        if (path.endsWith(".css")) return "text/css; charset=utf-8";
        if (path.endsWith(".js")) return "application/javascript; charset=utf-8";
        if (path.endsWith(".json")) return "application/json; charset=utf-8";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".png")) return "image/png";
        return "application/octet-stream";
    }

    private Map<String, String> parseQuery(String q) {
        Map<String, String> map = new HashMap<>();
        if (q == null || q.isEmpty()) return map;
        for (String pair : q.split("&")) {
            int idx = pair.indexOf('=');
            try {
                if (idx > 0) {
                    String k = URLDecoder.decode(pair.substring(0, idx), "UTF-8");
                    String v = URLDecoder.decode(pair.substring(idx + 1), "UTF-8");
                    map.put(k, v);
                }
            } catch (Exception ignored) {
            }
        }
        return map;
    }
}
