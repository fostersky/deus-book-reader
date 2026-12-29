package android.graphics;
import android.content.ContentResolver; import android.net.Uri; import android.util.Size;
/** Pictures are named by what they are: content://pictures/4000x3000, .../600x800-clear, .../broken, .../private */
public class ImageDecoder { public static final int ALLOCATOR_SOFTWARE = 1; public static class Source { String name; } public static class ImageInfo { int w, h; public Size getSize() { return new Size(w, h); } }
  public interface OnHeaderDecodedListener { void onHeaderDecoded(ImageDecoder d, ImageInfo i, Source s); }
  int w, h; public static Source createSource(ContentResolver r, Uri u) { Source s = new Source(); s.name = u.getLastPathSegment(); return s; }
  public void setAllocator(int a) {} public void setTargetSize(int w, int h) { this.w = w; this.h = h; }
  public static Bitmap decodeBitmap(Source s, OnHeaderDecodedListener l) throws java.io.IOException {
    if (s.name.equals("broken")) throw new java.io.IOException("not a picture"); if (s.name.equals("private")) throw new SecurityException("no");
    String[] p = s.name.replace("-clear", "").split("x"); ImageDecoder d = new ImageDecoder(); ImageInfo i = new ImageInfo(); i.w = d.w = Integer.parseInt(p[0]); i.h = d.h = Integer.parseInt(p[1]);
    l.onHeaderDecoded(d, i, s); return new Bitmap(d.w, d.h, s.name.endsWith("-clear")); } }
