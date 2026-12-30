package app.deus.reader;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;
import java.util.Arrays;
import java.util.Comparator;
import java.util.concurrent.Semaphore;

/**
 * Fetches free books and their covers from Project Gutenberg. This is the only part of Deus that ever goes
 * online, it only does so when somebody looks through the free library, and it only ever talks to that one site.
 */
public final class Gutenberg {

    public static final String SITE = "https://www.gutenberg.org";
    private static final String AGENT = "DeusBookReader/1.3 (reading app; fetches one book at a time, when asked to)";
    private static final int COVERS = 400; // kept on the device, so that they don't have to be fetched again

    private final File covers;
    private final String site;
    private final Semaphore few = new Semaphore(3, true); // covers fetched at the same time

    public Gutenberg(File cacheDir, String site) {
        covers = new File(cacheDir, "covers");
        this.site = site;
    }

    /**
     * A book's cover, or null when it is known that there is none. One that isn't here yet is only fetched while the
     * stream is being read. This has to return at once: Android may want one answer after another from the app,
     * and then a slow connection would hold up everything else. Without a cover the stream turns out empty.
     */
    InputStream cover(final int id) throws IOException {
        File f = new File(covers, id + ".jpg");
        if (f.exists()) return f.length() == 0 ? null : new FileInputStream(f);
        return new Late() {
            @Override
            InputStream open() throws IOException {
                return fetch(id);
            }
        };
    }

    private InputStream fetch(int id) throws IOException {
        File f = new File(covers, id + ".jpg");
        boolean mine = false;
        try {
            few.acquire();
            mine = true;
            if (f.exists()) return new FileInputStream(f); // another request had the same wish
            byte[] b;
            HttpURLConnection c = open(site + "/cache/epub/" + id + "/pg" + id + ".cover.medium.jpg");
            try {
                int code = c.getResponseCode();
                if (code != 200 && code != 404) return null; // worth trying another time
                b = code == 200 ? all(c) : new byte[0];
            } finally {
                c.disconnect();
            }
            boolean picture = b.length > 100 && (b[0] & 255) == 0xff && (b[1] & 255) == 0xd8;
            covers.mkdirs();
            File t = new File(covers, id + ".new" + Thread.currentThread().getId());
            OutputStream os = new FileOutputStream(t);
            try {
                if (picture) os.write(b); // an empty file says that there is no cover
            } finally {
                os.close();
            }
            if (!t.renameTo(f)) t.delete();
            tidy();
            return picture ? new ByteArrayInputStream(b) : null;
        } catch (InterruptedException e) {
            return null;
        } finally {
            if (mine) few.release();
        }
    }

    private static byte[] all(HttpURLConnection c) throws IOException {
        InputStream in = c.getInputStream();
        try {
            return Library.readAll(in, c.getContentLength());
        } finally {
            in.close();
        }
    }

    private synchronized void tidy() {
        File[] all = covers.listFiles();
        if (all == null || all.length < COVERS * 1.25) return;
        final long[] when = new long[all.length];
        final Integer[] order = new Integer[all.length];
        for (int i = 0; i < all.length; i++) {
            when[i] = all[i].lastModified();
            order[i] = i;
        }
        Arrays.sort(order, new Comparator<Integer>() {
            @Override
            public int compare(Integer a, Integer b) {
                return Long.compare(when[a], when[b]);
            }
        });
        for (int i = 0; i < all.length - COVERS; i++) all[order[i]].delete();
    }

    /** Fetches a book and puts it in the library. Throws a BadBook with the reason when that can't be done. */
    public Library.Added book(int id, Library library, final Library.Progress progress, long[] size) throws IOException {
        // with pictures, in the present kind of EPUB, if there is one; otherwise in the older kind
        for (String kind : new String[]{".epub3.images", ".epub.images", ".epub.noimages"}) {
            HttpURLConnection c = null;
            try {
                c = open(site + "/ebooks/" + id + kind);
                int code = c.getResponseCode();
                if (code == 404 || code == 410) continue;
                if (code != 200) throw new Library.BadBook("busy");
                size[0] = c.getContentLength();
                String type = String.valueOf(c.getContentType());
                if (type.startsWith("text/")) throw new Library.BadBook("busy"); // a page that asks people to wait
                InputStream in = c.getInputStream();
                try {
                    return library.add(size[0] > 0 ? new Whole(in, size[0]) : in, "pg" + id + ".epub", progress);
                } finally {
                    in.close();
                }
            } catch (Library.BadBook e) {
                throw e;
            } catch (UnknownHostException e) {
                throw new Library.BadBook("offline");
            } catch (java.net.ConnectException e) {
                throw new Library.BadBook("offline");
            } catch (java.net.NoRouteToHostException e) {
                throw new Library.BadBook("offline");
            } catch (SocketTimeoutException e) {
                throw new Library.BadBook("offline");
            } finally {
                if (c != null) c.disconnect();
            }
        }
        throw new Library.BadBook("gone");
    }

    private HttpURLConnection open(String address) throws IOException {
        for (int hops = 0; hops < 6; hops++) {
            URL u = new URL(address);
            // wherever a link leads, only that site is ever asked
            if (!address.startsWith(site + "/")) throw new IOException("led away from " + site);
            HttpURLConnection c = (HttpURLConnection) u.openConnection();
            c.setConnectTimeout(12000);
            c.setReadTimeout(25000);
            c.setInstanceFollowRedirects(false);
            c.setRequestProperty("User-Agent", AGENT);
            c.setUseCaches(false);
            int code = c.getResponseCode();
            if (code / 100 != 3) return c;
            String to = c.getHeaderField("Location");
            c.disconnect();
            if (to == null) throw new IOException("led nowhere");
            address = new URL(u, to).toString();
            if (address.startsWith("http://") && site.startsWith("https://")) address = "https://" + address.substring(7);
        }
        throw new IOException("led in circles");
    }

    /** A stream that only gets going when somebody reads from it. */
    private abstract static class Late extends InputStream {
        private InputStream in;

        abstract InputStream open() throws IOException;

        private InputStream there() throws IOException {
            if (in == null) {
                in = new ByteArrayInputStream(new byte[0]); // for good, if the next line fails
                InputStream got = open();
                if (got != null) in = got;
            }
            return in;
        }

        @Override
        public int read() throws IOException {
            return there().read();
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            return there().read(b, off, len);
        }

        @Override
        public int available() throws IOException {
            return in == null ? 0 : in.available();
        }

        @Override
        public void close() throws IOException {
            if (in == null) in = new ByteArrayInputStream(new byte[0]);
            in.close();
        }
    }

    /** Notices when a download stops before its end. */
    private static final class Whole extends InputStream {
        private final InputStream in;
        private long left;

        Whole(InputStream in, long size) {
            this.in = in;
            left = size;
        }

        @Override
        public int read() throws IOException {
            int b = in.read();
            if (b >= 0) left--;
            else if (left > 0) throw new IOException("broken off");
            return b;
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            int n = in.read(b, off, len);
            if (n > 0) left -= n;
            else if (n < 0 && left > 0) throw new IOException("broken off");
            return n;
        }

        @Override
        public void close() throws IOException {
            in.close();
        }
    }
}
