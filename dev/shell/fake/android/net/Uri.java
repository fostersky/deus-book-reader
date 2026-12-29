package android.net;
public class Uri { final String s; public Uri(String s) { this.s = s; } public static Uri parse(String s) { return new Uri(s); } public String toString() { return s; } public String getScheme() { return s.substring(0, s.indexOf(':')); } public String getLastPathSegment() { return s.substring(s.lastIndexOf('/') + 1); } }
