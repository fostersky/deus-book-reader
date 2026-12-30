package android.content;
public class MutableContextWrapper extends ContextWrapper { public Context base; public MutableContextWrapper(Context c) { super(c); base = c; } public void setBaseContext(Context c) { base = c; } }
