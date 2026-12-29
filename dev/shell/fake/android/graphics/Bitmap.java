package android.graphics;
public class Bitmap { public enum Config { ARGB_8888 } public enum CompressFormat { JPEG } int w, h; boolean clear;
  public Bitmap(int w, int h, boolean clear) { this.w = w; this.h = h; this.clear = clear; } public static Bitmap createBitmap(int w, int h, Config c) { return new Bitmap(w, h, false); }
  public int getWidth() { return w; } public int getHeight() { return h; } public boolean hasAlpha() { return clear; }
  public boolean compress(CompressFormat f, int q, java.io.OutputStream o) { try { o.write(("jpeg " + w + "x" + h + (clear ? " see-through" : "")).getBytes()); return true; } catch (java.io.IOException e) { return false; } } }
