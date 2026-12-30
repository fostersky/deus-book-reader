package android.content;
import android.net.Uri; import java.io.*;
/** content://files/<path on this computer>, or .../private and .../gone */
public class ContentResolver { public InputStream openInputStream(Uri u) throws FileNotFoundException { String s = u.toString(); if (s.endsWith("private")) throw new SecurityException("no"); if (s.endsWith("gone")) throw new FileNotFoundException(s); return new FileInputStream(s.substring(s.indexOf("//files/") + 7)); }
  public android.database.Cursor query(Uri u, String[] a, String b, String[] c, String d) { return null; } }
