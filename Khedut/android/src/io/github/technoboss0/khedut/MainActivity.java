package io.github.technoboss0.khedut;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.text.InputType;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.File;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class MainActivity extends Activity {
    private static final int PICK_PHOTO = 1;
    private static final Pattern LINK = Pattern.compile("https://[^\\s/]+\\.[^\\s]+");

    private FrameLayout root;
    private WebView web;
    private View setup;
    private boolean failed;
    private ValueCallback<Uri[]> photoCallback;
    private TextToSpeech voice;
    private volatile boolean voiceReady;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        setContentView(root);

        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(true); // chosen photos arrive as content:// addresses
        web.addJavascriptInterface(new Voice(), "KhedutVoice");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Photos());
        root.addView(web);

        voice = new TextToSpeech(this, status -> voiceReady = status == TextToSpeech.SUCCESS);
        voice.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) {}
            @Override public void onDone(String id) { if ("last".equals(id)) voiceDone(); }
            @Override public void onError(String id) { voiceDone(); }
        });

        if (!openShared(getIntent())) open();
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        openShared(intent);
    }

    /** "Share" a link from WhatsApp or the browser to Khedut to set it. */
    private boolean openShared(Intent intent) {
        if (!Intent.ACTION_SEND.equals(intent.getAction())) return false;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        if (findLink(text) == null) return false;
        showSetup(R.string.setup_help, findLink(text));
        return true;
    }

    private static String findLink(String text) {
        Matcher m = LINK.matcher(text == null ? "" : text);
        return m.find() ? m.group() : null;
    }

    private String savedLink() {
        String saved = getPreferences(MODE_PRIVATE).getString("link", "");
        return saved.isEmpty() ? getString(R.string.default_link) : saved;
    }

    private void open() {
        String link = savedLink();
        if (link.isEmpty()) {
            showSetup(R.string.setup_help, "");
            return;
        }
        if (setup != null) { root.removeView(setup); setup = null; }
        failed = false;
        web.setVisibility(View.VISIBLE);
        web.loadUrl(link);
    }

    private void showSetup(int message, String link) {
        if (setup != null) root.removeView(setup);
        web.setVisibility(View.GONE);
        int gap = Math.round(20 * getResources().getDisplayMetrics().density);

        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(gap, gap * 2, gap, gap);

        TextView title = new TextView(this);
        title.setText(R.string.setup_title);
        title.setTextSize(26);
        title.setTextColor(0xFF17261A);
        box.addView(title);

        TextView help = new TextView(this);
        help.setText(message);
        help.setTextSize(18);
        help.setTextColor(0xFF17261A);
        help.setPadding(0, gap / 2, 0, gap / 2);
        box.addView(help);

        EditText input = new EditText(this);
        input.setHint(R.string.setup_hint);
        input.setContentDescription(getString(R.string.setup_title));
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setText(link);
        box.addView(input);

        Button go = new Button(this);
        go.setText(message == R.string.failed ? R.string.retry : R.string.open);
        go.setTextSize(18);
        go.setOnClickListener(v -> {
            String found = findLink(input.getText().toString());
            if (found == null) {
                input.setError(getString(R.string.bad_link));
                return;
            }
            getPreferences(MODE_PRIVATE).edit().putString("link", found).apply();
            open();
        });
        box.addView(go, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        ScrollView scroll = new ScrollView(this);
        scroll.addView(box);
        setup = scroll;
        root.addView(setup);
    }

    private class Pages extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            Uri home = Uri.parse(savedLink());
            if ("https".equals(url.getScheme()) && home.getHost() != null && home.getHost().equals(url.getHost())) return false;
            // Phone numbers open the dialler and government sites open the browser.
            String scheme = url.getScheme();
            if ("tel".equals(scheme)) start(new Intent(Intent.ACTION_DIAL, url));
            else if ("https".equals(scheme) || "http".equals(scheme)) start(new Intent(Intent.ACTION_VIEW, url));
            return true;
        }

        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) fail();
        }

        @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (request.isForMainFrame()) fail();
        }

        private void fail() {
            if (failed) return;
            failed = true;
            showSetup(R.string.failed, savedLink());
        }
    }

    private void start(Intent intent) {
        try { startActivity(intent); } catch (ActivityNotFoundException e) { /* no app for this link */ }
    }

    private class Photos extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (photoCallback != null) photoCallback.onReceiveValue(null);
            photoCallback = callback;
            File old = PhotoProvider.file(MainActivity.this);
            old.delete();

            Intent gallery = new Intent(Intent.ACTION_GET_CONTENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("image/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                .putExtra(MediaStore.EXTRA_OUTPUT, PhotoProvider.PHOTO)
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            camera.setClipData(ClipData.newRawUri("", PhotoProvider.PHOTO));
            Intent chooser = Intent.createChooser(gallery, getString(R.string.choose_photo))
                .putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] {camera});
            try {
                startActivityForResult(chooser, PICK_PHOTO);
            } catch (ActivityNotFoundException e) {
                photoCallback = null;
                return false;
            }
            return true;
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK_PHOTO || photoCallback == null) return;
        Uri[] photos = null;
        if (result == RESULT_OK) {
            if (data != null && data.getClipData() != null && data.getClipData().getItemCount() > 0
                    && PhotoProvider.file(this).length() == 0) {
                photos = new Uri[data.getClipData().getItemCount()];
                for (int i = 0; i < photos.length; i++) photos[i] = data.getClipData().getItemAt(i).getUri();
            } else if (PhotoProvider.file(this).length() > 0) {
                photos = new Uri[] {PhotoProvider.PHOTO};
            } else if (data != null && data.getData() != null) {
                photos = new Uri[] {data.getData()};
            }
        }
        photoCallback.onReceiveValue(photos);
        photoCallback = null;
    }

    /** Android's built-in web page view cannot read text aloud, so the page asks the phone to do it. */
    private class Voice {
        @JavascriptInterface public boolean speak(String text, String language) {
            if (!voiceReady) return false;
            if (voice.setLanguage(new Locale(language, "IN")) < TextToSpeech.LANG_AVAILABLE) return false;
            voice.stop();
            String[] parts = text.split("\n");
            for (int i = 0; i < parts.length; i++)
                voice.speak(parts[i], TextToSpeech.QUEUE_ADD, null, i == parts.length - 1 ? "last" : "part");
            return true;
        }

        @JavascriptInterface public void stop() { voice.stop(); }
    }

    private void voiceDone() {
        runOnUiThread(() -> web.evaluateJavascript("window.khedutVoiceDone && khedutVoiceDone()", null));
    }

    @Override public void onBackPressed() {
        if (setup == null && web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        voice.shutdown();
        web.destroy();
        super.onDestroy();
    }
}
