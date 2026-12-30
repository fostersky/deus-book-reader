package android.webkit;
import java.io.InputStream; import java.util.Map;
public class WebResourceResponse { final String mime; final int code; final Map<String, String> head; final InputStream in; public WebResourceResponse(String mime, String charset, int code, String reason, Map<String, String> head, InputStream in) { if (code < 100 || code > 599 || code / 100 == 3 || reason == null || reason.isEmpty()) throw new IllegalArgumentException("not a reply that Android takes: " + code + " " + reason); this.mime = mime; this.code = code; this.head = head; this.in = in; }
  public String getMimeType() { return mime; } public int getStatusCode() { return code; } public Map<String, String> getResponseHeaders() { return head; } public InputStream getData() { return in; } }
