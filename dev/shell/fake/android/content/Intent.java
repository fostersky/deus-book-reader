package android.content;
import android.net.Uri; import java.util.*;
public class Intent {
  public static final String ACTION_MAIN = "android.intent.action.MAIN"; public String action; public int flags; public Map<String, Object> extras = new HashMap<>();
  public Intent() {} public Intent(String a) { action = a; } public Intent(String a, Uri u) { action = a; }
  public String getAction() { return action; } public Uri getData() { return null; } public int getFlags() { return flags; } public Intent addCategory(String c) { return this; } public Intent setClass(Context c, Class<?> k) { return this; } public Intent addFlags(int f) { flags |= f; return this; }
  public Intent putExtra(String k, boolean v) { extras.put(k, v); return this; } public boolean getBooleanExtra(String k, boolean d) { return extras.containsKey(k) ? (Boolean) extras.get(k) : d; }
}
