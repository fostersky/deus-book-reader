package android.os;
public class Bundle { public java.util.Map<String, Object> m = new java.util.HashMap<>(); public void putString(String k, String v) { m.put(k, v); } public String getString(String k, String d) { return m.containsKey(k) ? (String) m.get(k) : d; } }
