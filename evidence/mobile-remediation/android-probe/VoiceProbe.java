package vn.sonongdan.voiceprobe;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.speech.RecognitionListener;
import android.speech.RecognitionSupport;
import android.speech.RecognitionSupportCallback;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.ArrayList;

public final class VoiceProbe extends Activity {
    private SpeechRecognizer recognizer;
    private TextView log;
    private long started;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(24, 36, 24, 24);
        button(content, "Kiểm tra gói tiếng Việt", this::check);
        button(content, "Yêu cầu tải gói tại chỗ", this::download);
        button(content, "Nghe vi-VN tại chỗ", this::listen);
        button(content, "Dừng", this::release);
        log = new TextView(this);
        log.setTextIsSelectable(true);
        content.addView(log);
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.addView(content);
        setContentView(scroll);
        append("Bật chế độ máy bay để kiểm tra. Bản thử đo sự kiện mic và không nối vào dữ liệu cân.");
    }

    private void button(LinearLayout target, String label, Runnable command) {
        Button button = new Button(this);
        button.setText(label);
        button.setOnClickListener(view -> command.run());
        target.addView(button);
    }

    private void append(String line) { log.append(line + "\n"); }

    private void event(String label) {
        append((SystemClock.elapsedRealtime() - started) + " ms  " + label);
    }

    private Intent vietnamese() {
        return new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "vi-VN")
                .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
    }

    private boolean open() {
        release();
        if (!SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
            append("Thiết bị không cung cấp dịch vụ nhận diện tại chỗ.");
            return false;
        }
        try {
            recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this);
            return true;
        } catch (RuntimeException error) {
            append("Không mở được dịch vụ: " + error.getClass().getSimpleName());
            return false;
        }
    }

    private void check() {
        if (Build.VERSION.SDK_INT < 33) {
            append("Android 12 có thể thử nghe. Kiểm tra gói bằng API cần Android 13.");
            return;
        }
        if (!open()) return;
        SpeechRecognizer source = recognizer;
        source.checkRecognitionSupport(vietnamese(), getMainExecutor(), new RecognitionSupportCallback() {
            @Override public void onSupportResult(RecognitionSupport support) {
                if (recognizer != source) return;
                append("Đã cài: " + support.getInstalledOnDeviceLanguages());
                append("Có thể tải: " + support.getSupportedOnDeviceLanguages());
                append("Đang chờ: " + support.getPendingOnDeviceLanguages());
            }
            @Override public void onError(int error) {
                if (recognizer == source) append("Lỗi kiểm tra hỗ trợ: " + error);
            }
        });
    }

    private void download() {
        if (Build.VERSION.SDK_INT < 33) {
            append("Yêu cầu tải bằng API cần Android 13.");
            return;
        }
        if (!open()) return;
        try {
            recognizer.triggerModelDownload(vietnamese());
            append("Đã gửi yêu cầu tải. Kiểm tra lại để biết thiết bị đã cài gói chưa.");
        } catch (RuntimeException error) {
            append("Dịch vụ từ chối yêu cầu tải: " + error.getClass().getSimpleName());
        }
    }

    private void listen() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 1);
            append("Sau khi cấp quyền, chạm Nghe lại.");
            return;
        }
        if (!open()) return;
        SpeechRecognizer source = recognizer;
        source.setRecognitionListener(new RecognitionListener() {
            private boolean current() { return recognizer == source; }
            private boolean gotPartial;
            @Override public void onReadyForSpeech(Bundle info) { if (current()) event("Sẵn sàng"); }
            @Override public void onBeginningOfSpeech() { if (current()) event("Bắt đầu lời"); }
            @Override public void onEndOfSpeech() { if (current()) event("Hết lời"); }
            @Override public void onPartialResults(Bundle result) {
                if (current() && !gotPartial) { gotPartial = true; event("Interim " + transcript(result)); }
            }
            @Override public void onResults(Bundle result) { if (current()) event("Final " + transcript(result)); }
            @Override public void onError(int error) { if (current()) event("Lỗi " + error); }
            @Override public void onRmsChanged(float value) {}
            @Override public void onBufferReceived(byte[] bytes) {}
            @Override public void onEvent(int type, Bundle info) {}
        });
        started = SystemClock.elapsedRealtime();
        try { source.startListening(vietnamese()); }
        catch (RuntimeException error) { append("Không bắt đầu được phiên nghe."); release(); }
    }

    private String transcript(Bundle result) {
        ArrayList<String> values = result.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return values == null ? "" : values.toString();
    }

    private void release() {
        SpeechRecognizer old = recognizer;
        recognizer = null;
        if (old != null) { old.cancel(); old.destroy(); }
    }

    @Override protected void onStop() { release(); super.onStop(); }
}
