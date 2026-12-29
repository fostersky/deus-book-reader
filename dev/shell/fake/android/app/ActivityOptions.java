package android.app;
public class ActivityOptions { int d; public static ActivityOptions makeBasic() { return new ActivityOptions(); } public ActivityOptions setLaunchDisplayId(int i) { d = i; return this; } public android.os.Bundle toBundle() { android.os.Bundle b = new android.os.Bundle(); b.m.put("display", d); return b; } }
