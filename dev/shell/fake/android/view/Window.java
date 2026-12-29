package android.view;
public class Window { public int flags; public WindowManager.LayoutParams lp = new WindowManager.LayoutParams();
  public WindowManager.LayoutParams getAttributes() { return lp; } public void setAttributes(WindowManager.LayoutParams l) {} public void setBackgroundDrawable(android.graphics.drawable.Drawable d) {} public void addFlags(int f) { flags |= f; } public void clearFlags(int f) { flags &= ~f; }
  public View getDecorView() { return new View(null); } public void setDecorFitsSystemWindows(boolean b) {} public void setLayout(int w, int h) {} }
