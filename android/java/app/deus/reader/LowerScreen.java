package app.deus.reader;

import android.app.Presentation;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.util.Log;
import android.view.Display;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

/**
 * The page on the bottom screen while Deus is open on the top one: the book being read, or the shelf.
 * The window never takes the focus, so the console's buttons go on working the book above, while
 * fingers still work down here.
 */
final class LowerScreen extends Presentation {

    private final MainActivity owner;
    private FrameLayout root;
    private WebView web;
    private boolean ready;
    private String says = "";

    LowerScreen(MainActivity owner, Display display) {
        super(owner, display);
        this.owner = owner;
    }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE);
        w.setBackgroundDrawable(new ColorDrawable(Color.BLACK));
        w.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        root = new FrameLayout(getContext());
        root.setBackgroundColor(Color.BLACK);
        web = MainActivity.newPage(getContext());
        web.addJavascriptInterface(new Bridge(), "DeusLower");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return MainActivity.answer(r);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return true; // this page never goes anywhere
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                owner.lowerGone(LowerScreen.this);
                return true;
            }
        });
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        web.loadUrl("https://" + MainActivity.HOST + "/app/lower.html");
    }

    /** @param json what to show, as the page on the top screen worked it out */
    void say(String json) {
        says = json;
        if (ready && web != null) web.evaluateJavascript("window.lower&&lower.show(" + json + ")", null);
    }

    void keepOn(boolean on) {
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    void close() {
        WebView old = web;
        web = null;
        ready = false;
        setOnDismissListener(null);
        try {
            dismiss();
        } catch (RuntimeException e) {
            Log.w("Deus", "the bottom screen had already gone");
        }
        if (old == null) return;
        root.removeView(old);
        old.removeJavascriptInterface("DeusLower");
        old.destroy();
    }

    public final class Bridge {
        @JavascriptInterface
        public void ready() {
            MainActivity.onMain(new Runnable() {
                @Override
                public void run() {
                    ready = true;
                    if (!says.isEmpty()) say(says);
                }
            });
        }

        /** A finger on this screen: passed on to the page on the top one. */
        @JavascriptInterface
        public void tell(String json) {
            MainActivity.tell(json);
        }
    }
}
