package android.view;
public class KeyEvent { public int code, action, repeat; public KeyEvent(int action, int code, int repeat) { this.action = action; this.code = code; this.repeat = repeat; } public int getKeyCode() { return code; } public int getAction() { return action; } public int getRepeatCount() { return repeat; } }
