package android.hardware.display;
import android.os.Handler; import android.view.Display; import java.util.*;
public class DisplayManager {
  public interface DisplayListener { void onDisplayAdded(int i); void onDisplayRemoved(int i); void onDisplayChanged(int i); }
  public static final List<Display> all = new ArrayList<>(); public static final Map<DisplayListener, Handler> listeners = new LinkedHashMap<>();
  public Display[] getDisplays() { return all.stream().filter(d -> d.valid).toArray(Display[]::new); }
  public Display getDisplay(int id) { for (Display d : all) if (d.id == id && d.valid) return d; return null; }
  public void registerDisplayListener(DisplayListener l, Handler h) { listeners.put(l, h); } public void unregisterDisplayListener(DisplayListener l) { listeners.remove(l); }
  public static void changed(int id) { for (Map.Entry<DisplayListener, Handler> e : new ArrayList<>(listeners.entrySet())) e.getValue().post(() -> e.getKey().onDisplayChanged(id)); }
}
