import app.deus.reader.Library;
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
        final Router router = new Router(p -> new FileInputStream(new File(web, p)), lib);
        HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
        s.setExecutor(Executors.newFixedThreadPool(8));
        s.createContext("/", new HttpHandler() {
            public void handle(HttpExchange x) throws IOException {
                try {
                    String path = x.getRequestURI().getRawPath();
                    String q = x.getRequestURI().getRawQuery();
                    if (path.startsWith("/dev/")) { dev(x, path.substring(5), q); return; }
                    Router.Reply r = router.handle(path, q);
                    byte[] body = r.body.readAllBytes();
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
