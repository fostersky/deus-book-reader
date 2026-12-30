package app.deus.reader;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Answers every request the page makes. The page itself never reaches the network: an address that isn't listed
 * here gets a 404, and the only one that may lead online is a cover in the free library.
 *
 *   /app/...                      the app's own files
 *   /book/<id>/z/<path>           a file inside an EPUB   (?as=html to re-read broken markup)
 *   /book/<id>/index              what is inside an EPUB, with sizes
 *   /book/<id>/raw?off=&len=      a slice of the original file
 *   /book/<id>/cover | own | photo   the cover on show, the one the book came with, the picture chosen for it
 *   /book/<id>/audio/<n>          a file of the audiobook that goes with it
 *   /voice/<id>                   a passage as a voice has just said it
 *   /free/cover/<number>          the cover of a book at Project Gutenberg
 */
public final class Router {

    public interface Assets {
        InputStream open(String path) throws IOException;
    }

    public static final class Reply {
        public final int status;
        public final String reason;
        public final String mime;
        public final String charset;
        public final InputStream body;
        public final Map<String, String> headers = new HashMap<String, String>();

        Reply(int status, String reason, String mime, String charset, InputStream body) {
            this.status = status;
            this.reason = reason;
            this.mime = mime;
            this.charset = charset;
            this.body = body;
            headers.put("Cache-Control", "no-store");
        }
    }

    private static final Map<String, String> MIME = new HashMap<String, String>();

    static {
        String[] m = {
            "html", "text/html", "js", "text/javascript", "mjs", "text/javascript", "css", "text/css",
            "json", "application/json", "wasm", "application/wasm", "svg", "image/svg+xml",
            "png", "image/png", "jpg", "image/jpeg", "jpeg", "image/jpeg", "jpe", "image/jpeg",
            "gif", "image/gif", "webp", "image/webp", "avif", "image/avif", "bmp", "image/bmp",
            "ttf", "font/ttf", "otf", "font/otf", "ttc", "font/collection", "woff", "font/woff",
            "woff2", "font/woff2", "xhtml", "application/xhtml+xml", "xht", "application/xhtml+xml",
            "opf", "text/xml", "ncx", "text/xml", "xml", "text/xml", "epub", "application/epub+zip",
            "pdf", "application/pdf", "mp3", "audio/mpeg", "m4a", "audio/mp4", "m4b", "audio/mp4", "mp4", "video/mp4",
            "aac", "audio/aac", "ogg", "audio/ogg", "oga", "audio/ogg", "opus", "audio/ogg", "flac", "audio/flac",
            "wav", "audio/wav", "weba", "audio/webm", "webm", "video/webm",
        };
        for (int i = 0; i < m.length; i += 2) MIME.put(m[i], m[i + 1]);
    }

    private final Assets assets;
    private final Library library;
    private final Narrator narrator;
    private final Gutenberg gutenberg;

    public Router(Assets assets, Library library, Narrator narrator, Gutenberg gutenberg) {
        this.gutenberg = gutenberg;
        this.assets = assets;
        this.library = library;
        this.narrator = narrator;
    }

    /**
     * @param path  still percent-encoded
     * @param query still percent-encoded, or null
     * @param range the request's Range header, or null
     */
    public Reply handle(String path, String query, String range) {
        try {
            if (path == null) return missing();
            if (path.equals("/") || path.equals("/app/")) path = "/app/index.html";
            if (path.startsWith("/app/")) {
                String p = decode(path.substring(5));
                if (p.contains("..")) return missing();
                String mime = mimeOf(p);
                return ok(mime, isText(mime) ? "utf-8" : null, assets.open(p));
            }
            if (path.startsWith("/book/")) return book(path.substring(6), query, range);
            if (path.startsWith("/voice/")) {
                byte[] b = narrator.take(decode(path.substring(7)));
                return b == null ? missing() : ok("application/octet-stream", null, new ByteArrayInputStream(b));
            }
            if (path.startsWith("/free/cover/")) {
                int n = (int) number(path.substring(12), 0);
                InputStream in = n > 0 ? gutenberg.cover(n) : null;
                if (in == null) return missing();
                Reply r = ok("image/jpeg", null, in);
                if (in instanceof FileInputStream) r.headers.put("Cache-Control", "max-age=3600"); // otherwise it isn't certain yet
                return r;
            }
            return missing();
        } catch (FileNotFoundException e) {
            return missing();
        } catch (IOException e) {
            return broken(e);
        } catch (RuntimeException e) { // nothing a book contains may bring the app down
            return broken(e);
        }
    }

    private Reply book(String rest, String query, String range) throws IOException {
        int a = rest.indexOf('/');
        if (a < 0) return missing();
        String id = rest.substring(0, a);
        String what = rest.substring(a + 1);
        if (library.fileOf(id) == null) return missing();
        if (what.startsWith("z/")) {
            Library.OpenZip z = library.zip(id);
            String p = normal(decode(what.substring(2)));
            byte[] data;
            try {
                data = z == null ? null : z.read(p);
            } catch (IllegalStateException closed) { // put away between finding it and reading it
                z = library.zip(id);
                data = z == null ? null : z.read(p);
            }
            if (data == null) return missing();
            String mime = mimeOf(p);
            if (mime.equals("text/html")) mime = "application/xhtml+xml"; // EPUB pages are XHTML whatever the name says
            String charset = null;
            if ("html".equals(param(query, "as"))) {
                mime = "text/html";
                charset = declared(data);
            }
            Reply r = ok(mime, charset, new ByteArrayInputStream(data));
            r.headers.put("Content-Security-Policy",
                    "default-src 'self' data: blob:; style-src 'self' 'unsafe-inline' data:; script-src 'none'; object-src 'none'");
            return r;
        }
        if (what.equals("index")) {
            Library.OpenZip z = library.zip(id);
            return z == null ? missing() : ok("application/json", "utf-8", bytes(z.index()));
        }
        if (what.equals("raw")) {
            long off = number(param(query, "off"), 0);
            int len = (int) Math.min(number(param(query, "len"), 0), 1 << 24);
            byte[] b = library.slice(id, off, len);
            return b == null ? missing() : ok("application/octet-stream", null, new ByteArrayInputStream(b));
        }
        if (what.startsWith("audio/")) {
            File f = library.audio(id, (int) number(what.substring(6), -1));
            return f == null ? missing() : part(mimeOf(f.getName()), f, range);
        }
        if (what.equals("cover") || what.equals("own") || what.equals("photo")) {
            InputStream in = library.picture(id, what);
            return in == null ? missing() : ok("image/jpeg", null, in);
        }
        return missing();
    }

    /**
     * A sound file, or the stretch of it that was asked for. Android's page view wants to be given the whole file
     * all the same: it goes to the place that the headers name by itself.
     */
    private static Reply part(String mime, File f, String range) throws IOException {
        long size = f.length();
        long from = 0;
        long to = size - 1;
        Matcher m = Pattern.compile("bytes=([0-9]*)-([0-9]*)").matcher(range == null ? "" : range.trim());
        boolean some = m.matches() && m.group(1).length() + m.group(2).length() > 0;
        if (some && m.group(1).isEmpty()) from = Math.max(0, size - number(m.group(2), 0)); // the last so many
        else if (some) {
            from = number(m.group(1), 0);
            to = Math.min(to, number(m.group(2), to));
        }
        if (from > to) {
            Reply r = new Reply(416, "Range Not Satisfiable", mime, null, bytes(""));
            r.headers.put("Content-Range", "bytes */" + size);
            return r;
        }
        Reply r = new Reply(some ? 206 : 200, some ? "Partial Content" : "OK", mime, null, new FileInputStream(f));
        r.headers.put("Accept-Ranges", "bytes");
        if (some) r.headers.put("Content-Range", "bytes " + from + "-" + to + "/" + size);
        return r;
    }

    private static Reply ok(String mime, String charset, InputStream body) {
        return new Reply(200, "OK", mime, charset, body);
    }

    private static Reply broken(Exception e) {
        return new Reply(500, "Read error", "text/plain", "utf-8", bytes(String.valueOf(e.getMessage())));
    }

    static Reply missing() {
        return new Reply(404, "Not found", "text/plain", "utf-8", bytes(""));
    }

    private static InputStream bytes(String s) {
        return new ByteArrayInputStream(s.getBytes(Library.UTF8));
    }

    private static boolean isText(String mime) {
        return mime.startsWith("text/") || mime.equals("application/json") || mime.equals("image/svg+xml");
    }

    static String mimeOf(String path) {
        int dot = path.lastIndexOf('.');
        String ext = dot < 0 ? "" : path.substring(dot + 1).toLowerCase(Locale.ROOT);
        if (ext.equals("htm")) ext = "html";
        String m = MIME.get(ext);
        return m == null ? "application/octet-stream" : m;
    }

    /** The encoding a broken page claims for itself; the HTML parser would otherwise have to guess. */
    private static String declared(byte[] data) throws IOException {
        String head = new String(data, 0, Math.min(data.length, 400), "ISO-8859-1").toLowerCase(Locale.ROOT);
        int i = head.indexOf("encoding=");
        if (i >= 0 && i + 12 < head.length()) {
            char q = head.charAt(i + 9);
            int end = head.indexOf(q, i + 10);
            if (end > 0) {
                String cs = head.substring(i + 10, end).trim();
                if (cs.matches("[a-z0-9_\\-]{2,30}")) return cs;
            }
        }
        return "utf-8";
    }

    static String normal(String p) {
        String[] parts = p.split("/");
        java.util.ArrayList<String> out = new java.util.ArrayList<String>();
        for (String s : parts) {
            if (s.isEmpty() || s.equals(".")) continue;
            if (s.equals("..")) {
                if (!out.isEmpty()) out.remove(out.size() - 1);
            } else out.add(s);
        }
        StringBuilder sb = new StringBuilder();
        for (String s : out) {
            if (sb.length() > 0) sb.append('/');
            sb.append(s);
        }
        return sb.toString();
    }

    /** Percent-decoding that leaves '+' alone and forgives a stray '%'. */
    static String decode(String s) {
        if (s == null || s.indexOf('%') < 0) return s;
        ByteArrayOutputStream out = new ByteArrayOutputStream(s.length());
        byte[] b = s.getBytes(Library.UTF8);
        for (int i = 0; i < b.length; i++) {
            if (b[i] == '%' && i + 2 < b.length) {
                int hi = Character.digit((char) b[i + 1], 16);
                int lo = Character.digit((char) b[i + 2], 16);
                if (hi >= 0 && lo >= 0) {
                    out.write(hi * 16 + lo);
                    i += 2;
                    continue;
                }
            }
            out.write(b[i]);
        }
        return new String(out.toByteArray(), Library.UTF8);
    }

    static String param(String query, String name) {
        if (query == null) return null;
        for (String kv : query.split("&")) {
            int e = kv.indexOf('=');
            if (e > 0 && kv.substring(0, e).equals(name)) return decode(kv.substring(e + 1));
        }
        return null;
    }

    private static long number(String s, long or) {
        try {
            return s == null ? or : Long.parseLong(s);
        } catch (NumberFormatException e) {
            return or;
        }
    }
}
