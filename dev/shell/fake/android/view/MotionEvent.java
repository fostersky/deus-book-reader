package android.view;
public class MotionEvent { public java.util.Map<Integer, Float> axes = new java.util.HashMap<>(); public MotionEvent set(int a, float v) { axes.put(a, v); return this; } public int getSource() { return 0x01000010; } public int getAction() { return 2; } public float getAxisValue(int a) { return axes.getOrDefault(a, 0f); } }
