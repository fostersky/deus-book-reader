package android.content.res;
import java.io.*;
public class AssetFileDescriptor implements Closeable { final FileInputStream in; final long at, size; AssetFileDescriptor(FileInputStream in, long at, long size) { this.in = in; this.at = at; this.size = size; } public FileDescriptor getFileDescriptor() { try { return in.getFD(); } catch (IOException e) { throw new RuntimeException(e); } } public long getStartOffset() { return at; } public long getLength() { return size; } public void close() throws IOException { in.close(); } }
