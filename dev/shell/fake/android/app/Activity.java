package android.app;
import android.content.*; import android.content.res.*; import android.os.*; import android.view.*; import android.hardware.display.DisplayManager; import java.util.*;
public class Activity extends ContextThemeWrapper {
  public static Display startOn; public static java.io.File files; public static final List<Intent> started = new ArrayList<>(); public static int startedOn = -1;
  public Display display = startOn; public Window window = new Window(); public Intent intent = new Intent(Intent.ACTION_MAIN); public boolean recreated, back;
  protected void onCreate(Bundle b) {} protected void onStart() {} protected void onStop() {} protected void onDestroy() {} protected void onNewIntent(Intent i) {} protected void onSaveInstanceState(Bundle b) {} protected void onActivityResult(int a, int b, Intent i) {}
  public void onWindowFocusChanged(boolean b) {} public void onConfigurationChanged(Configuration c) {} public void onBackPressed() {} public boolean dispatchKeyEvent(KeyEvent e) { return false; } public boolean dispatchGenericMotionEvent(MotionEvent e) { return false; }
  public Object getSystemService(String n) { return "display".equals(n) ? new DisplayManager() : null; } public Context getApplicationContext() { return this; } public AssetManager getAssets() { return null; } public java.io.File getFilesDir() { return files; } public Resources getResources() { return new Resources(); }
  public Window getWindow() { return window; } public Display getDisplay() { return display; } public void setContentView(View v) {} public Intent getIntent() { return intent; } public void setIntent(Intent i) { intent = i; }
  public void startActivity(Intent i, Bundle o) { started.add(i); startedOn = (Integer) o.m.get("display"); } public void startActivity(Intent i) { started.add(i); } public static final List<Object[]> asked = new ArrayList<>(); public static java.util.Set<String> nobody = new HashSet<>();
  public void startActivityForResult(Intent i, int c) { if (nobody.contains(i.getAction())) throw new ActivityNotFoundException(); asked.add(new Object[]{i.getAction(), i.type, c}); } public ContentResolver getContentResolver() { return null; } public void recreate() { recreated = true; } public boolean moveTaskToBack(boolean b) { back = true; return true; }
}
