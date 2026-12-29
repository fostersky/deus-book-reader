package android.util;
public class Log { static void p(String m) { if (Boolean.getBoolean("log")) System.out.println("      log: " + m); } public static int i(String t, String m) { p(m); return 0; } public static int w(String t, String m) { p(m); return 0; } public static int w(String t, String m, Throwable e) { p(m + " (" + e.getMessage() + ")"); return 0; } }
