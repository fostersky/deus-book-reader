package android.app;
import android.content.*; import android.view.*; import java.util.*;
public class Presentation extends Dialog { public static final List<Presentation> all = new ArrayList<>(); public static int tries; final Display d;
  public Presentation(Context c, Display d) { super(c); this.d = d; } public Display getDisplay() { return d; }
  public void show() { tries++; if (d.refuses) { onCreate(null); throw new WindowManager.InvalidDisplayException("no windows here"); } super.show(); all.add(this); } }
