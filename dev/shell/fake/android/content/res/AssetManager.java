package android.content.res;
import java.io.*; import java.util.zip.*;
/** Reads out of a real app package, so that what lies in it, and how, is tested along with the code. */
public class AssetManager { public static String apk = System.getProperty("apk", "");
  public InputStream open(String n) throws IOException { ZipFile z = new ZipFile(apk); ZipEntry e = z.getEntry("assets/" + n); if (e == null) throw new FileNotFoundException(n); return new ByteArrayInputStream(z.getInputStream(e).readAllBytes()); }
  public AssetFileDescriptor openFd(String n) throws IOException { long at = -1, size = 0;
    try (RandomAccessFile f = new RandomAccessFile(apk, "r"); ZipFile z = new ZipFile(apk)) { ZipEntry e = z.getEntry("assets/" + n); if (e == null) throw new FileNotFoundException(n); if (e.getMethod() != ZipEntry.STORED) throw new FileNotFoundException("This file can not be opened as a file descriptor; it is probably compressed"); size = e.getSize();
      // where it starts: found through the list of contents at the end of the package
      java.nio.ByteBuffer end = f.getChannel().map(java.nio.channels.FileChannel.MapMode.READ_ONLY, Math.max(0, f.length() - 70000), Math.min(70000, f.length())).order(java.nio.ByteOrder.LITTLE_ENDIAN); int i = end.limit() - 22; while (end.getInt(i) != 0x06054b50) i--; long dir = end.getInt(i + 16) & 0xffffffffL; int count = end.getShort(i + 10) & 0xffff;
      for (int k = 0; k < count; k++) { f.seek(dir); byte[] h = new byte[46]; f.readFully(h); java.nio.ByteBuffer b = java.nio.ByteBuffer.wrap(h).order(java.nio.ByteOrder.LITTLE_ENDIAN); int nl = b.getShort(28), xl = b.getShort(30), cl = b.getShort(32); byte[] nm = new byte[nl]; f.readFully(nm); if (new String(nm).equals("assets/" + n)) { long loc = b.getInt(42) & 0xffffffffL; f.seek(loc + 26); int a = f.read() | f.read() << 8, x = f.read() | f.read() << 8; at = loc + 30 + a + x; } dir += 46 + nl + xl + cl; } }
    return new AssetFileDescriptor(new FileInputStream(apk), at, size); } }
