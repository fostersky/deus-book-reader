package app.deus.reader;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.nio.charset.Charset;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * The shelf on disk. One folder per book:
 *   library/<id>/book.epub | book.pdf, info.json, meta.json, state.json, cover.jpg
 *   and, once its look has been changed, own.jpg (the cover it came with) and photo.jpg
 *   and, with an audiobook, audio/<number>~<name of the file>
 * The id is taken from the file's own SHA-1, so adding the same book twice finds the first copy
 * and keeps its reading position.
 *
 * No Android classes in here on purpose: the desktop test server runs this same file.
 */
public final class Library {

    public interface Progress {
        void onBytes(long done);
    }

    /** The file could not be added; {@link #reason} is a short code that the page turns into words. */
    public static final class BadBook extends IOException {
        public final String reason;

        public BadBook(String reason) {
            super(reason);
            this.reason = reason;
        }
    }

    public static final class Added {
        public final String id;
        public final String type;
        public final boolean isNew;

        Added(String id, String type, boolean isNew) {
            this.id = id;
            this.type = type;
            this.isNew = isNew;
        }
    }

    static final Charset UTF8 = Charset.forName("UTF-8");
    private static final int MAX_OPEN_ZIPS = 3;

    private final File root;
    private final Map<String, OpenZip> zips = new LinkedHashMap<String, OpenZip>(8, 0.75f, true);

    public Library(File filesDir) {
        root = new File(filesDir, "library");
        root.mkdirs();
        File[] left = root.listFiles();
        if (left != null) {
            for (File f : left) {
                if (f.getName().startsWith(".tmp-")) deleteTree(f);
            }
        }
    }

    // ---------------------------------------------------------------- adding

    public Added add(InputStream in, String displayName, Progress progress) throws IOException {
        File tmp = new File(root, ".tmp-" + Long.toHexString(System.nanoTime()));
        if (!tmp.mkdirs()) throw new BadBook("nospace");
        try {
            File body = new File(tmp, "book.part");
            String sha = copyHashed(in, body, progress);
            if (body.length() == 0) throw new BadBook("empty");
            String type = sniff(body);
            String id = sha.substring(0, 16);
            File home = new File(root, id);
            if (fileOf(id) != null) return new Added(id, type, false);
            deleteTree(home);
            if (!body.renameTo(new File(tmp, "book." + type))) throw new BadBook("nospace");
            String info = "{\"name\":" + quote(displayName == null ? "" : displayName)
                    + ",\"type\":" + quote(type)
                    + ",\"size\":" + new File(tmp, "book." + type).length()
                    + ",\"added\":" + System.currentTimeMillis() + "}";
            writeBytes(new File(tmp, "info.json"), info.getBytes(UTF8));
            if (!tmp.renameTo(home)) throw new BadBook("nospace");
            return new Added(id, type, true);
        } finally {
            deleteTree(tmp);
        }
    }

    private static String copyHashed(InputStream in, File out, Progress progress) throws IOException {
        MessageDigest md;
        try {
            md = MessageDigest.getInstance("SHA-1");
        } catch (Exception e) {
            throw new IOException(e);
        }
        OutputStream os = new FileOutputStream(out);
        try {
            byte[] buf = new byte[1 << 16];
            long done = 0;
            long told = 0;
            int n;
            while ((n = in.read(buf)) > 0) {
                os.write(buf, 0, n);
                md.update(buf, 0, n);
                done += n;
                if (progress != null && done - told > (1 << 17)) {
                    told = done;
                    progress.onBytes(done);
                }
            }
        } catch (IOException e) {
            String m = String.valueOf(e.getMessage());
            if (m.contains("ENOSPC") || m.contains("No space")) throw new BadBook("nospace");
            throw e;
        } finally {
            os.close();
        }
        StringBuilder sb = new StringBuilder(40);
        for (byte b : md.digest()) {
            sb.append(Character.forDigit((b >> 4) & 15, 16)).append(Character.forDigit(b & 15, 16));
        }
        return sb.toString();
    }

    /** Goes by what is inside the file, not by its name: downloads are often misnamed. */
    static String sniff(File f) throws IOException {
        byte[] head = new byte[1024];
        int n;
        InputStream in = new FileInputStream(f);
        try {
            n = readFully(in, head);
        } finally {
            in.close();
        }
        if (indexOf(head, n, "%PDF-") >= 0) return "pdf";
        if (n > 68) {
            String tag = new String(head, 60, 8, "ISO-8859-1");
            if (tag.equals("BOOKMOBI") || tag.equals("TEXtREAd")) throw new BadBook("kindle");
        }
        if (indexOf(head, n, "DRMION") >= 0) throw new BadBook("kindle");
        if (n > 4 && head[0] == 'P' && head[1] == 'K') {
            ZipFile z;
            try {
                z = openZipFile(f);
            } catch (IOException e) {
                throw new BadBook("damaged");
            }
            try {
                if (find(z, "META-INF/container.xml") != null) return "epub";
            } finally {
                z.close();
            }
        }
        throw new BadBook("unsupported");
    }

    // ---------------------------------------------------------------- shelf

    /** Every book as JSON. The stored notes go in as strings so one bad file can't spoil the list. */
    public String list() {
        StringBuilder sb = new StringBuilder("[");
        File[] dirs = root.listFiles();
        if (dirs != null) {
            for (File d : dirs) {
                if (!isId(d.getName()) || fileOf(d.getName()) == null) continue;
                if (sb.length() > 1) sb.append(',');
                sb.append("{\"id\":").append(quote(d.getName()));
                sb.append(",\"type\":").append(quote(typeOf(d.getName())));
                sb.append(",\"info\":").append(quote(readText(new File(d, "info.json"))));
                sb.append(",\"meta\":").append(quote(readText(new File(d, "meta.json"))));
                sb.append(",\"state\":").append(quote(readText(new File(d, "state.json"))));
                sb.append(",\"notes\":").append(quote(readText(new File(d, "notes.json"))));
                sb.append(",\"cover\":").append(new File(d, "cover.jpg").lastModified()); // 0 when there is none
                sb.append(",\"photo\":").append(new File(d, "photo.jpg").lastModified());
                sb.append(",\"audio\":").append(audioList(d));
                sb.append('}');
            }
        }
        return sb.append(']').toString();
    }

    public void remove(String id) {
        if (!isId(id)) return;
        synchronized (zips) {
            OpenZip z = zips.remove(id);
            if (z != null) z.close();
        }
        deleteTree(new File(root, id));
    }

    public boolean saveNote(String id, String name, String text) {
        if (!isId(id) || !(name.equals("meta") || name.equals("state") || name.equals("notes"))) return false;
        File dir = new File(root, id);
        return dir.isDirectory() && writeQuietly(new File(dir, name + ".json"), text.getBytes(UTF8));
    }

    public boolean saveCover(String id, byte[] jpeg) {
        return isId(id) && savePicture(new File(root, id), "cover.jpg", jpeg);
    }

    private synchronized boolean savePicture(File dir, String name, byte[] jpeg) {
        File f = new File(dir, name);
        long was = f.lastModified();
        return dir.isDirectory() && writeQuietly(f, jpeg) && stamp(f, was);
    }

    /**
     * The page tells a new picture from the one before it by the time it was saved, and some versions of
     * Android only keep whole seconds of that.
     */
    private static boolean stamp(File f, long before) {
        if (f.lastModified() <= before) f.setLastModified((before / 1000 + 1) * 1000);
        return true;
    }

    /**
     * Puts a cover of the reader's own making on a book, keeping the one it came with beside it.
     * Without a picture, the book gets that one back.
     */
    public synchronized boolean dress(String id, byte[] jpeg) {
        if (!isId(id)) return false;
        File dir = new File(root, id);
        File cover = new File(dir, "cover.jpg");
        File own = new File(dir, "own.jpg");
        if (!dir.isDirectory()) return false;
        if (jpeg.length == 0) {
            long was = cover.lastModified();
            return !own.exists() || ((own.renameTo(cover) || (cover.delete() && own.renameTo(cover))) && stamp(cover, was));
        }
        if (!own.exists() && cover.exists()) {
            try {
                InputStream in = new FileInputStream(cover);
                byte[] was;
                try {
                    was = readAll(in, cover.length());
                } finally {
                    in.close();
                }
                if (!writeQuietly(own, was)) return false;
            } catch (IOException e) {
                return false;
            }
        }
        return savePicture(dir, "cover.jpg", jpeg);
    }

    /** The picture chosen for a cover, whole, so that it can be moved about again later. */
    public boolean savePhoto(String id, byte[] jpeg) {
        return isId(id) && savePicture(new File(root, id), "photo.jpg", jpeg);
    }

    /** App-wide notes, such as the reading settings. */
    public String loadShared(String name) {
        return name.matches("[a-z]{1,20}") ? readText(new File(root, name + ".json")) : "";
    }

    public boolean saveShared(String name, String text) {
        return name.matches("[a-z]{1,20}") && writeQuietly(new File(root, name + ".json"), text.getBytes(UTF8));
    }

    // ---------------------------------------------------------------- audiobooks

    private static int audioNumber(File f) {
        Matcher m = Pattern.compile("([0-9]{1,6})~.*", Pattern.DOTALL).matcher(f.getName());
        return m.matches() ? Integer.parseInt(m.group(1)) : -1;
    }

    private static String audioList(File dir) {
        File[] all = new File(dir, "audio").listFiles();
        StringBuilder sb = new StringBuilder("[");
        if (all != null) {
            Arrays.sort(all);
            for (File f : all) {
                int n = audioNumber(f);
                if (n < 0) continue;
                if (sb.length() > 1) sb.append(',');
                sb.append("{\"n\":").append(n).append(",\"name\":").append(quote(f.getName().substring(f.getName().indexOf('~') + 1)))
                        .append(",\"size\":").append(f.length()).append('}');
            }
        }
        return sb.append(']').toString();
    }

    /** Adds a sound file to a book's audiobook. Returns its number. */
    public int addAudio(String id, InputStream in, String displayName, Progress progress) throws IOException {
        if (fileOf(id) == null) throw new BadBook("damaged");
        File dir = new File(root, id + "/audio");
        dir.mkdirs();
        int n = 0;
        File[] all = dir.listFiles();
        if (all != null) {
            for (File f : all) {
                if (f.getName().startsWith(".tmp-")) f.delete(); // a copy that was broken off
                n = Math.max(n, audioNumber(f) + 1);
            }
        }
        String name = String.valueOf(displayName).replaceAll("[\\p{Cntrl}/\\\\]", " ").trim();
        int dot = name.lastIndexOf('.');
        String end = dot > 0 && name.length() - dot <= 6 ? name.substring(dot) : "";
        name = name.substring(0, name.length() - end.length());
        while ((name + end).getBytes(UTF8).length > 180) name = name.substring(0, name.length() - 1);
        File tmp = new File(dir, ".tmp-" + n);
        try {
            copyHashed(in, tmp, progress);
            if (tmp.length() == 0) throw new BadBook("empty");
            if (!tmp.renameTo(new File(dir, String.format(Locale.ROOT, "%04d~", n) + name + end))) throw new BadBook("nospace");
        } finally {
            tmp.delete();
        }
        return n;
    }

    /** @param n the number of the file, or -1 for the whole audiobook */
    public void removeAudio(String id, int n) {
        if (!isId(id)) return;
        File dir = new File(root, id + "/audio");
        if (n < 0) deleteTree(dir);
        else {
            File f = audio(id, n);
            if (f != null) f.delete();
        }
    }

    File audio(String id, int n) {
        File[] all = isId(id) && n >= 0 ? new File(root, id + "/audio").listFiles() : null;
        if (all != null) for (File f : all) if (audioNumber(f) == n) return f;
        return null;
    }

    // ---------------------------------------------------------------- reading

    static boolean isId(String id) {
        return id != null && id.matches("[0-9a-f]{16}");
    }

    File fileOf(String id) {
        if (!isId(id)) return null;
        File e = new File(root, id + "/book.epub");
        if (e.exists()) return e;
        File p = new File(root, id + "/book.pdf");
        return p.exists() ? p : null;
    }

    String typeOf(String id) {
        File f = fileOf(id);
        return f == null ? "" : f.getName().endsWith("pdf") ? "pdf" : "epub";
    }

    /** The picture on a book's cover, whether it is there or not. */
    File cover(String id) {
        return isId(id) ? new File(root, id + "/cover.jpg") : null;
    }

    /** cover: the one on show. own: the one the book came with. photo: the picture chosen for it. */
    synchronized InputStream picture(String id, String which) throws IOException {
        if (!isId(id)) return null;
        File f = new File(root, id + "/" + which + ".jpg");
        if (which.equals("own") && !f.exists()) f = new File(root, id + "/cover.jpg"); // still wearing it
        return f.exists() ? new FileInputStream(f) : null;
    }

    /** A slice of the original file, for the PDF engine. */
    byte[] slice(String id, long off, int len) throws IOException {
        File f = fileOf(id);
        if (f == null || off < 0 || len < 0) return null;
        RandomAccessFile r = new RandomAccessFile(f, "r");
        try {
            long left = Math.max(0, r.length() - off);
            byte[] b = new byte[(int) Math.min(left, len)];
            r.seek(Math.min(off, r.length()));
            r.readFully(b);
            return b;
        } finally {
            r.close();
        }
    }

    OpenZip zip(String id) throws IOException {
        synchronized (zips) {
            OpenZip z = zips.get(id);
            if (z != null) return z;
            File f = fileOf(id);
            if (f == null) return null;
            z = new OpenZip(f);
            zips.put(id, z);
            Iterator<Map.Entry<String, OpenZip>> it = zips.entrySet().iterator();
            while (zips.size() > MAX_OPEN_ZIPS && it.hasNext()) {
                OpenZip old = it.next().getValue();
                if (old != z) {
                    it.remove();
                    old.close();
                }
            }
            return z;
        }
    }

    /** An EPUB kept open while it is being read. */
    static final class OpenZip {
        private final ZipFile zip;
        private Map<String, Integer> scrambled; // path -> 1 (IDPF) or 2 (Adobe)
        private byte[] idpfKey;
        private byte[] adobeKey;

        OpenZip(File f) throws IOException {
            zip = openZipFile(f);
        }

        synchronized byte[] read(String path) throws IOException {
            ZipEntry e = find(zip, path);
            if (e == null) return null;
            InputStream in = zip.getInputStream(e);
            byte[] data;
            try {
                data = readAll(in, e.getSize());
            } finally {
                in.close();
            }
            String p = path.toLowerCase(Locale.ROOT);
            if (p.endsWith(".otf") || p.endsWith(".ttf") || p.endsWith(".woff") || p.endsWith(".woff2")
                    || p.endsWith(".ttc")) {
                unscramble(e.getName(), data);
            }
            return data;
        }

        synchronized String index() {
            List<String> rows = new ArrayList<String>();
            Enumeration<? extends ZipEntry> en = zip.entries();
            while (en.hasMoreElements()) {
                ZipEntry e = en.nextElement();
                if (!e.isDirectory()) rows.add(quote(e.getName()) + ":" + Math.max(0, e.getSize()));
            }
            Collections.sort(rows);
            StringBuilder sb = new StringBuilder("{");
            for (String r : rows) {
                if (sb.length() > 1) sb.append(',');
                sb.append(r);
            }
            return sb.append('}').toString();
        }

        synchronized void close() {
            try {
                zip.close();
            } catch (IOException ignored) {
                // nothing left to release
            }
        }

        /**
         * Publishers' tools mask the start of embedded fonts (EPUB "font obfuscation"). The key is the
         * book's own identifier, so undoing it is part of reading the format; it is not copy protection.
         */
        private void unscramble(String name, byte[] data) {
            if (scrambled == null) loadScrambled();
            Integer how = scrambled.get(name);
            if (how == null) return;
            byte[] key = how == 1 ? idpfKey : adobeKey;
            if (key == null || key.length == 0) return;
            int n = Math.min(data.length, how == 1 ? 1040 : 1024);
            for (int i = 0; i < n; i++) data[i] ^= key[i % key.length];
        }

        private void loadScrambled() {
            scrambled = new HashMap<String, Integer>();
            try {
                byte[] raw = plain("META-INF/encryption.xml");
                if (raw == null) return;
                String xml = new String(raw, UTF8);
                Matcher block = Pattern.compile("<(?:\\w+:)?EncryptedData\\b.*?</(?:\\w+:)?EncryptedData>",
                        Pattern.DOTALL).matcher(xml);
                while (block.find()) {
                    String alg = group(block.group(), "Algorithm\\s*=\\s*[\"']([^\"']+)");
                    String uri = group(block.group(), "URI\\s*=\\s*[\"']([^\"']+)");
                    if (alg == null || uri == null) continue;
                    int how = alg.contains("idpf.org/2008/embedding") ? 1
                            : alg.contains("ns.adobe.com/pdf/enc#RC") ? 2 : 0;
                    if (how > 0) scrambled.put(Router.decode(uri), how);
                }
                if (scrambled.isEmpty()) return;
                String box = new String(plain("META-INF/container.xml"), UTF8);
                String opfPath = group(box, "full-path\\s*=\\s*[\"']([^\"']+)");
                String opf = new String(plain(Router.decode(opfPath)), UTF8);
                String uid = group(opf, "<(?:\\w+:)?package\\b[^>]*unique-identifier\\s*=\\s*[\"']([^\"']+)");
                String value = uid == null ? null : group(opf,
                        "<(?:\\w+:)?identifier\\b[^>]*\\bid\\s*=\\s*[\"']" + Pattern.quote(uid)
                                + "[\"'][^>]*>([^<]*)<");
                if (value != null) {
                    MessageDigest md = MessageDigest.getInstance("SHA-1");
                    idpfKey = md.digest(value.replaceAll("[ \\t\\r\\n]", "").getBytes(UTF8));
                }
                Matcher uuid = Pattern.compile("identifier\\b[^>]*>\\s*(?:urn:uuid:)?"
                        + "([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})")
                        .matcher(opf);
                if (uuid.find()) {
                    String hex = uuid.group(1).replace("-", "");
                    adobeKey = new byte[16];
                    for (int i = 0; i < 16; i++) {
                        adobeKey[i] = (byte) Integer.parseInt(hex.substring(i * 2, i * 2 + 2), 16);
                    }
                }
            } catch (Exception ignored) {
                // The book still opens; it just falls back to one of the app's own typefaces.
            }
        }

        private byte[] plain(String path) throws IOException {
            ZipEntry e = find(zip, path);
            if (e == null) return null;
            InputStream in = zip.getInputStream(e);
            try {
                return readAll(in, e.getSize());
            } finally {
                in.close();
            }
        }

        private static String group(String s, String re) {
            Matcher m = Pattern.compile(re, Pattern.DOTALL).matcher(s);
            return m.find() ? m.group(1) : null;
        }
    }

    // ---------------------------------------------------------------- small helpers

    private static ZipFile openZipFile(File f) throws IOException {
        try {
            return new ZipFile(f);
        } catch (IOException e) {
            return new ZipFile(f, Charset.forName("ISO-8859-1")); // old tools wrote names in other encodings
        } catch (IllegalArgumentException e) {
            return new ZipFile(f, Charset.forName("ISO-8859-1"));
        }
    }

    /** Some books link to "Images/x.jpg" when the file is "images/X.jpg"; be forgiving about it. */
    static ZipEntry find(ZipFile z, String path) {
        ZipEntry e = z.getEntry(path);
        if (e != null) return e;
        Enumeration<? extends ZipEntry> en = z.entries();
        while (en.hasMoreElements()) {
            ZipEntry x = en.nextElement();
            if (x.getName().replace('\\', '/').equalsIgnoreCase(path)) return x;
        }
        return null;
    }

    static byte[] readAll(InputStream in, long hint) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream(hint > 0 && hint < (1 << 28) ? (int) hint : 1 << 14);
        byte[] buf = new byte[1 << 15];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        return out.toByteArray();
    }

    private static int readFully(InputStream in, byte[] b) throws IOException {
        int n = 0;
        while (n < b.length) {
            int r = in.read(b, n, b.length - n);
            if (r < 0) break;
            n += r;
        }
        return n;
    }

    private static int indexOf(byte[] hay, int n, String needle) {
        outer:
        for (int i = 0; i + needle.length() <= n; i++) {
            for (int j = 0; j < needle.length(); j++) {
                if (hay[i + j] != (byte) needle.charAt(j)) continue outer;
            }
            return i;
        }
        return -1;
    }

    private static String readText(File f) {
        if (!f.exists()) return "";
        try {
            InputStream in = new FileInputStream(f);
            try {
                return new String(readAll(in, f.length()), UTF8);
            } finally {
                in.close();
            }
        } catch (IOException e) {
            return "";
        }
    }

    private static void writeBytes(File f, byte[] data) throws IOException {
        OutputStream os = new FileOutputStream(f);
        try {
            os.write(data);
        } finally {
            os.close();
        }
    }

    /** Writes beside the old file and swaps, so a battery pull can't leave half a note behind. */
    private static synchronized boolean writeQuietly(File f, byte[] data) {
        File t = new File(f.getPath() + ".new");
        try {
            writeBytes(t, data);
            return t.renameTo(f) || (f.delete() && t.renameTo(f));
        } catch (IOException e) {
            t.delete();
            return false;
        }
    }

    private static void deleteTree(File f) {
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteTree(k);
        f.delete();
    }

    static String quote(String s) {
        StringBuilder sb = new StringBuilder(s.length() + 16).append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '"' || c == '\\') sb.append('\\').append(c);
            else if (c < 0x20 || c == 0x2028 || c == 0x2029 || c == '<') {
                sb.append(String.format(Locale.ROOT, "\\u%04x", (int) c));
            } else sb.append(c);
        }
        return sb.append('"').toString();
    }

    @Override
    public String toString() {
        return "Library" + Arrays.asList(root.list() == null ? new String[0] : root.list());
    }
}
