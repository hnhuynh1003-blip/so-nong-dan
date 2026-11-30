package vn.sonongdan.ricefirst;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final int MIC = 1, EXPORT = 2, IMPORT = 3;
    private WebView web;
    private SpeechRecognizer recognizer;
    private int activeId, permissionId;
    private boolean resumed, requestingMic;
    private String backup;
    private ValueCallback<Uri[]> picker;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(Color.rgb(245, 246, 238));
        frame.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        web = new WebView(this);
        frame.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(frame);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.addJavascriptInterface(new Bridge(), "SndAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri uri = req.getUrl();
                String path = uri.getPath();
                if ("https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) && path != null
                        && path.matches("/[a-zA-Z0-9_./-]+") && !path.contains("..")) {
                    try {
                        String type = path.endsWith(".js") ? "application/javascript"
                                : path.endsWith(".css") ? "text/css"
                                : path.endsWith(".html") ? "text/html"
                                : path.endsWith(".png") ? "image/png"
                                : path.endsWith(".svg") ? "image/svg+xml" : "application/json";
                        return new WebResourceResponse(type, "UTF-8", getAssets().open("rice" + path));
                    } catch (IOException ignored) {}
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                        null, new ByteArrayInputStream(new byte[0]));
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (picker != null) picker.onReceiveValue(null);
                picker = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("*/*");
                try { startActivityForResult(intent, IMPORT); }
                catch (RuntimeException error) { picker = null; callback.onReceiveValue(null); }
                return true;
            }
        });
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private final class Bridge {
        @JavascriptInterface public void startRecognition(int id) {
            runOnUiThread(() -> {
                if (!resumed) { event(id, "error", JSONObject.quote("aborted"), false); return; }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    beginRecognition(id);
                } else {
                    permissionId = id;
                    if (!requestingMic) {
                        requestingMic = true;
                        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MIC);
                    }
                }
            });
        }
        @JavascriptInterface public void abortRecognition(int id) {
            runOnUiThread(() -> {
                if (permissionId == id) permissionId = 0;
                if (activeId == id) clearRecognition();
            });
        }
        @JavascriptInterface public void saveBackup(String name, String content) {
            runOnUiThread(() -> {
                if (backup != null) return;
                backup = content;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json").putExtra(Intent.EXTRA_TITLE, name);
                try { startActivityForResult(intent, EXPORT); }
                catch (RuntimeException error) {
                    backup = null;
                    Toast.makeText(MainActivity.this, "Không mở được nơi lưu bản sao", Toast.LENGTH_LONG).show();
                }
            });
        }
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(request, permissions, grants);
        if (request != MIC) return;
        requestingMic = false;
        if (grants.length == 0 || grants[0] != PackageManager.PERMISSION_GRANTED) {
            if (permissionId != 0) event(permissionId, "error", JSONObject.quote("not-allowed"), false);
            permissionId = 0;
        } else if (resumed) startAfterPermission();
    }

    private void startAfterPermission() {
        int id = permissionId;
        permissionId = 0;
        if (id != 0) beginRecognition(id);
    }

    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        web.onResume();
        if (!requestingMic && checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED) startAfterPermission();
    }

    @Override protected void onPause() {
        resumed = false;
        int id = activeId;
        clearRecognition();
        if (id != 0) event(id, "error", JSONObject.quote("aborted"), false);
        web.onPause();
        super.onPause();
    }

    @Override protected void onDestroy() {
        clearRecognition();
        if (picker != null) picker.onReceiveValue(null);
        web.removeJavascriptInterface("SndAndroid");
        web.destroy();
        super.onDestroy();
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == IMPORT && picker != null) {
            ValueCallback<Uri[]> callback = picker;
            picker = null;
            callback.onReceiveValue(uri == null ? null : new Uri[]{uri});
        } else if (request == EXPORT) {
            String content = backup;
            backup = null;
            if (uri == null || content == null) return;
            // Document providers may write to slow storage. Keep the UI thread available.
            new Thread(() -> {
                String message = "Đã lưu bản sao";
                try (OutputStream stream = getContentResolver().openOutputStream(uri, "wt")) {
                    if (stream == null) throw new IOException("No output stream");
                    stream.write(content.getBytes(StandardCharsets.UTF_8));
                } catch (IOException | SecurityException error) { message = "Không lưu được bản sao"; }
                final String status = message;
                runOnUiThread(() -> Toast.makeText(this, status, Toast.LENGTH_LONG).show());
            }, "snd-backup").start();
        }
    }

    private void event(int id, String kind, String data, boolean finalResult) {
        web.evaluateJavascript("window.sndRecognitionEvent?.(" + id + "," + JSONObject.quote(kind)
                + "," + data + "," + finalResult + ")", null);
    }

    private void clearRecognition() {
        activeId = 0;
        SpeechRecognizer old = recognizer;
        recognizer = null;
        if (old != null) { old.cancel(); old.destroy(); }
    }

    private void beginRecognition(int id) {
        clearRecognition();
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            event(id, "error", JSONObject.quote("service-not-allowed"), false);
            return;
        }
        try {
            recognizer = SpeechRecognizer.createSpeechRecognizer(this);
            activeId = id;
            recognizer.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle data) { if (activeId == id) event(id, "ready", "null", false); }
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float rms) {}
                @Override public void onBufferReceived(byte[] buffer) {}
                @Override public void onEndOfSpeech() { if (activeId == id) event(id, "speechEnd", "null", false); }
                @Override public void onResults(Bundle data) { results(id, data, true); }
                @Override public void onPartialResults(Bundle data) { results(id, data, false); }
                @Override public void onEvent(int type, Bundle data) {}
                @Override public void onError(int error) {
                    if (activeId != id) return;
                    clearRecognition();
                    String code;
                    switch (error) {
                        case SpeechRecognizer.ERROR_NETWORK:
                        case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: code = "network"; break;
                        case SpeechRecognizer.ERROR_AUDIO: code = "audio-capture"; break;
                        case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: code = "not-allowed"; break;
                        case SpeechRecognizer.ERROR_NO_MATCH:
                        case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: code = "no-speech"; break;
                        case SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED:
                        case SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE: code = "language-not-supported"; break;
                        default: code = "service-not-allowed";
                    }
                    event(id, "error", JSONObject.quote(code), false);
                }
            });
            Intent request = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "vi-VN")
                    .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, false)
                    .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
            recognizer.startListening(request);
        } catch (RuntimeException error) {
            clearRecognition();
            event(id, "error", JSONObject.quote("service-not-allowed"), false);
        }
    }

    private void results(int id, Bundle data, boolean finalResult) {
        if (activeId != id) return;
        ArrayList<String> words = data.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        float[] confidence = data.getFloatArray(SpeechRecognizer.CONFIDENCE_SCORES);
        JSONArray alternatives = new JSONArray();
        try {
            if (words != null) for (int i = 0; i < words.size(); i++) {
                JSONObject item = new JSONObject().put("transcript", words.get(i));
                if (confidence != null && i < confidence.length && Float.isFinite(confidence[i])) {
                    item.put("confidence", confidence[i]);
                }
                alternatives.put(item);
            }
        } catch (JSONException ignored) {}
        if (alternatives.length() == 0) {
            if (finalResult) { clearRecognition(); event(id, "error", JSONObject.quote("no-speech"), false); }
            return;
        }
        if (finalResult) clearRecognition();
        event(id, "result", alternatives.toString(), finalResult);
    }
}
