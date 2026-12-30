import app.deus.reader.Gutenberg;
import app.deus.reader.Library;
import app.deus.reader.Narrator;
import app.deus.reader.Voice;
import app.deus.reader.Router;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;
import java.io.*;
import java.net.InetSocketAddress;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.Executors;

/** Runs the app's real storage and routing classes behind a local web server, for testing in Chrome. */
public class DevServer {
    public static void main(String[] a) throws Exception {
        final File web = new File(a[0]);
        final File data = new File(a[1]);
        int port = Integer.parseInt(a[2]);
        final Library lib = new Library(data);
        final File voices = new File(a.length > 3 ? a[3] : "out/voice");
        final Narrator narrator = new Narrator(new Voice.Files() {
            public java.nio.ByteBuffer model() throws IOException {
                try (RandomAccessFile f = new RandomAccessFile(new File(voices, "deus.onnx"), "r")) { return f.getChannel().map(java.nio.channels.FileChannel.MapMode.READ_ONLY, 0, f.length()); }
            }
            public InputStream open(String name) throws IOException { return new FileInputStream(new File(voices, name)); }
        }, Runtime.getRuntime().availableProcessors());
        // a stand-in for Project Gutenberg: dev/gutenberg.mjs
        final Gutenberg gutenberg = new Gutenberg(new File(data, "cache"), System.getProperty("deus.gutenberg", Gutenberg.SITE));
        final Router router = new Router(p -> new FileInputStream(new File(web, p)), lib, narrator, gutenberg);
        // -Ddeus.oneByOne=true answers one request after another, as Android's page view may do
        final boolean oneByOne = Boolean.getBoolean("deus.oneByOne");
        HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
        s.setExecutor(Executors.newFixedThreadPool(8));
        s.createContext("/", new HttpHandler() {
            public void handle(HttpExchange x) throws IOException {
                try {
                    String path = x.getRequestURI().getRawPath();
                    String q = x.getRequestURI().getRawQuery();
                    if (path.startsWith("/dev/")) { dev(x, path.substring(5), q); return; }
                    Router.Reply r;
                    if (oneByOne) synchronized (router) { r = router.handle(path, q, x.getRequestHeaders().getFirst("Range")); }
                    else r = router.handle(path, q, x.getRequestHeaders().getFirst("Range"));
                    String part = r.headers.get("Content-Range");
                    byte[] body;
                    if (r.status == 206) { // Android's page view goes to the right place in the file by itself; a web server has to
                        String[] n = part.split("[ /-]");
                        long from = Long.parseLong(n[1]), to = Math.min(Long.parseLong(n[2]), from + (1 << 22) - 1);
                        r.body.skipNBytes(from);
                        body = r.body.readNBytes((int) (to - from + 1));
                        r.headers.put("Content-Range", "bytes " + from + "-" + to + "/" + n[3]);
                    } else body = r.body.readAllBytes();
                    r.body.close();
                    x.getResponseHeaders().set("Content-Type", r.mime + (r.charset == null ? "" : "; charset=" + r.charset));
                    for (Map.Entry<String, String> h : r.headers.entrySet()) x.getResponseHeaders().set(h.getKey(), h.getValue());
                    x.sendResponseHeaders(r.status, body.length == 0 ? -1 : body.length);
                    if (body.length > 0) x.getResponseBody().write(body);
                } catch (Throwable t) { t.printStackTrace(); } finally { x.close(); }
            }
            void dev(HttpExchange x, String m, String q) throws IOException {
                byte[] in = x.getRequestBody().readAllBytes();
                Map<String, String> p = new HashMap<>();
                if (q != null) for (String kv : q.split("&")) { int e = kv.indexOf('='); p.put(kv.substring(0, e), java.net.URLDecoder.decode(kv.substring(e + 1), "UTF-8")); }
                String out = "";
                if (m.equals("list")) out = lib.list();
                else if (m.equals("remove")) lib.remove(p.get("id"));
                else if (m.equals("save")) out = "" + lib.saveNote(p.get("id"), p.get("name"), new String(in, "UTF-8"));
                else if (m.equals("cover")) out = "" + lib.saveCover(p.get("id"), Base64.getDecoder().decode(in));
                else if (m.equals("dress")) out = "" + lib.dress(p.get("id"), Base64.getDecoder().decode(in));
                else if (m.equals("photo")) out = "" + lib.savePhoto(p.get("id"), in);
                else if (m.equals("hush")) narrator.hush();
                else if (m.equals("free")) {
                    try {
                        Library.Added r = gutenberg.book(Integer.parseInt(p.get("id")), lib, null, new long[1]);
                        out = "{\"stage\":\"added\",\"book\":\"" + r.id + "\",\"isNew\":" + r.isNew + "}";
                    } catch (Library.BadBook e) { out = "{\"stage\":\"failed\",\"reason\":\"" + e.reason + "\"}"; } catch (IOException e) { out = "{\"stage\":\"failed\",\"reason\":\"damaged\"}"; }
                }
                else if (m.equals("removeAudio")) lib.removeAudio(p.get("id"), Integer.parseInt(p.getOrDefault("n", "-1")));
                else if (m.equals("addAudio")) { try (InputStream f = in.length > 0 ? new ByteArrayInputStream(in) : new FileInputStream(p.get("path"))) { out = "" + lib.addAudio(p.get("id"), f, p.getOrDefault("name", new File(p.getOrDefault("path", "x")).getName()), null); } }
                else if (m.equals("say") && Boolean.getBoolean("deus.quick")) { // a voice that takes no time and makes no sound, to test everything around it
                    int n = new String(in, "UTF-8").trim().split(" +").length + 2;
                    java.nio.ByteBuffer b = java.nio.ByteBuffer.allocate(4 + n * 2 + n * 1200 * 2).order(java.nio.ByteOrder.LITTLE_ENDIAN);
                    b.putInt(n);
                    for (int i = 0; i < n; i++) b.putShort((short) 2);
                    narrator.put(p.get("id"), b.array());
                    out = "{\"ok\":true,\"reason\":\"\",\"ms\":5}";
                }
                else if (m.equals("plain")) { // stands in for Android's own voices: a WAV file, and where in it each word begins
                    String text = new String(in, "UTF-8");
                    java.util.regex.Matcher w = java.util.regex.Pattern.compile("\\S+").matcher(text);
                    StringBuilder marks = new StringBuilder();
                    int at = 1000;
                    while (w.find()) { marks.append(marks.length() > 0 ? "," : "").append("[" + w.start() + "," + w.end() + "," + at + "]"); at += 2000 + 500 * (w.end() - w.start()); }
                    java.nio.ByteBuffer b = java.nio.ByteBuffer.allocate(44 + at * 2).order(java.nio.ByteOrder.LITTLE_ENDIAN);
                    b.put("RIFF".getBytes()).putInt(36 + at * 2).put("WAVEfmt ".getBytes()).putInt(16).putShort((short) 1).putShort((short) 1).putInt(22050).putInt(44100).putShort((short) 2).putShort((short) 16).put("data".getBytes()).putInt(at * 2);
                    narrator.put(p.get("id"), b.array());
                    out = "{\"ok\":true,\"reason\":\"\",\"ms\":5,\"marks\":[" + marks + "]}";
                }
                else if (m.equals("say")) {
                    final java.util.concurrent.SynchronousQueue<String> done = new java.util.concurrent.SynchronousQueue<>();
                    narrator.say(p.get("id"), p.get("voice"), Float.parseFloat(p.get("speed")), new String(in, "UTF-8"), (id, reason, ms) -> done.offer("{\"ok\":" + reason.isEmpty() + ",\"reason\":\"" + reason.replaceAll("[\"\\\\\n]", " ") + "\",\"ms\":" + ms + "}"));
                    try { out = done.poll(60, java.util.concurrent.TimeUnit.SECONDS); } catch (InterruptedException e) { out = null; }
                    if (out == null) out = "{\"ok\":false,\"reason\":\"hushed\"}";
                }
                else if (m.equals("loadShared")) out = lib.loadShared(p.get("name"));
                else if (m.equals("saveShared")) out = "" + lib.saveShared(p.get("name"), new String(in, "UTF-8"));
                else if (m.equals("add")) {
                    try (InputStream f = in.length > 0 ? new ByteArrayInputStream(in) : new FileInputStream(p.get("path"))) {
                        Library.Added r = lib.add(f, p.getOrDefault("name", new File(p.getOrDefault("path", "x")).getName()), null);
                        out = "{\"id\":\"" + r.id + "\",\"type\":\"" + r.type + "\",\"isNew\":" + r.isNew + "}";
                    } catch (Library.BadBook e) { out = "{\"error\":\"" + e.reason + "\"}"; }
                }
                byte[] b = out.getBytes("UTF-8");
                x.getResponseHeaders().set("Content-Type", "text/plain; charset=utf-8");
                x.sendResponseHeaders(200, b.length == 0 ? -1 : b.length);
                if (b.length > 0) x.getResponseBody().write(b);
            }
        });
        s.start();
        System.out.println("up on " + port);
    }
}
