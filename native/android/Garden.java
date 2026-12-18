package io.github.threetea.sleevegarden;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.widget.Toast;
import android.view.WindowInsets;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

public final class Garden extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/index.html";
    private WebView view;
    private ValueCallback<Uri[]> pending;
    private String export;
    private static final int PICK = 10, SAVE = 11;

    private void message(String s) {
        runOnUiThread(() -> Toast.makeText(Garden.this, s, Toast.LENGTH_LONG).show());
    }
    private static WebResourceResponse denied() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Missing",
            Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }
    private static boolean local(Uri u) {
        return "https".equals(u.getScheme()) && HOST.equals(u.getAuthority());
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        view = new WebView(this);
        setContentView(view);
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            view.setOnApplyWindowInsetsListener((v,w) -> {
                android.graphics.Insets i = w.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left,i.top,i.right,i.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        WebSettings s = view.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        view.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (local(u)) return !HOME.equals(u.toString()) && !"/NOTICES.txt".equals(u.getPath());
                if (req.isForMainFrame() && "https".equals(u.getScheme())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW,u)); }
                    catch (RuntimeException e) { message("请安装支持此链接的浏览器"); }
                }
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (!local(u)) {
                    String h = u.getHost();
                    if (!req.isForMainFrame() && "https".equals(u.getScheme()) && h != null &&
                        (h.equals("coverartarchive.org") || h.equals("archive.org") || h.endsWith(".archive.org")))
                        return null;
                    return denied();
                }
                String p = u.getPath();
                if (p == null || !p.matches("/(index[.]html|catalog[.]json|NOTICES[.]txt|(assets|covers)/[a-zA-Z0-9_-]+[.][a-z]+)"))
                    return denied();
                String mime = p.endsWith(".js") ? "application/javascript" :
                    p.endsWith(".svg") ? "image/svg+xml" :
                    p.endsWith(".json") ? "application/json" :
                    MimeTypeMap.getSingleton().getMimeTypeFromExtension(p.substring(p.lastIndexOf('.')+1));
                try {
                    WebResourceResponse res = new WebResourceResponse(mime, "UTF-8", getAssets().open(p.substring(1)));
                    res.setResponseHeaders(Collections.singletonMap("Content-Security-Policy",
                        "default-src 'self'; img-src 'self' data: https://coverartarchive.org https://archive.org https://*.archive.org; style-src 'self' 'unsafe-inline'; frame-src 'none'; object-src 'none'"));
                    return res;
                } catch (IOException e) { return denied(); }
            }
        });
        view.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> result, FileChooserParams params){
                if (pending != null) pending.onReceiveValue(null);
                pending = result;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
                String types = java.util.Arrays.toString(params.getAcceptTypes());
                pick.setType(types.contains("image") ? "image/*" : "*/*");
                try { startActivityForResult(pick, PICK); }
                catch (RuntimeException e) { pending = null; result.onReceiveValue(null); }
                return true;
            }
        });
        view.addJavascriptInterface(new Object(){
            @JavascriptInterface public void save(String json){
                runOnUiThread(() -> {
                    if (!HOME.equals(view.getUrl()) || export != null) return;
                    export = json;
                    Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json").putExtra(Intent.EXTRA_TITLE, "sleeve-garden.json");
                    try { startActivityForResult(i, SAVE); }
                    catch (RuntimeException e) { export = null; message("无法打开文件选择器"); }
                });
            }
        },"SleeveFiles");
        view.loadUrl(HOME);
    }

    @Override protected void onActivityResult(int code, int status, Intent data) {
        super.onActivityResult(code,status,data);
        Uri uri = (status == RESULT_OK && data != null) ? data.getData() : null;
        if (uri != null && !"content".equals(uri.getScheme())) uri = null;
        if (code == PICK && pending != null) {
            pending.onReceiveValue(uri == null ? null : new Uri[]{uri});
            pending = null;
        }
        if (code == SAVE) {
            final String json = export;
            final Uri target = uri;
            export = null;
            if (target != null && json != null) new Thread(() -> {
                try (OutputStream out = getContentResolver().openOutputStream(target,"wt")) {
                    out.write(json.getBytes(StandardCharsets.UTF_8));
                } catch (Exception e) { message("备份写入失败"); return; }
                message("备份已导出");
            }).start();
        }
    }
    @Override public void onBackPressed() {
        if (view.canGoBack()) {view.goBack(); return;}
        view.evaluateJavascript("(function(){var d=document.querySelectorAll('dialog[open]');if(!d.length)return false;d[d.length-1].dispatchEvent(new Event('cancel',{cancelable:true}));return true})()",
            val -> {if (!"true".equals(val)) moveTaskToBack(true);});
    }
    @Override protected void onDestroy(){
        if(pending!=null) pending.onReceiveValue(null);
        view.destroy();
        super.onDestroy();
    }
}
