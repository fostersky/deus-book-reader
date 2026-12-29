package android.app;
import android.content.*; import android.os.*; import android.view.*;
public class Dialog implements DialogInterface { public boolean showing; public Window window = new Window(); DialogInterface.OnDismissListener heard; Context c;
  public Dialog(Context c) { this.c = c; } protected void onCreate(Bundle b) {} public Window getWindow() { return window; } public Context getContext() { return c; } public void setContentView(View v) {} public void setOnDismissListener(DialogInterface.OnDismissListener l) { heard = l; }
  public void show() { onCreate(null); showing = true; } public boolean isShowing() { return showing; }
  public void dismiss() { if (!showing) return; showing = false; final DialogInterface.OnDismissListener l = heard; if (l != null) new Handler().post(() -> l.onDismiss(this)); } public void cancel() { dismiss(); } }
