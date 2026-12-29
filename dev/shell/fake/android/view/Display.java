package android.view;
public class Display {
  public int id, w, h, flags, state = 2; public String name; public boolean valid = true, refuses;
  public Display(int id, String name, int w, int h, int flags) { this.id = id; this.name = name; this.w = w; this.h = h; this.flags = flags; }
  public class Mode { public int getPhysicalWidth() { return w; } public int getPhysicalHeight() { return h; } }
  public int getDisplayId() { return id; } public int getFlags() { return flags; } public int getState() { return state; } public String getName() { return name; } public boolean isValid() { return valid; } public Mode getMode() { return new Mode(); }
}
