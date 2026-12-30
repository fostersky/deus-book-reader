package android.content;
import android.net.Uri; import java.util.*;
public class ClipData { public final List<Uri> uris = new ArrayList<>(); public int getItemCount() { return uris.size(); } public Item getItemAt(int i) { return new Item(uris.get(i)); } public static class Item { final Uri u; Item(Uri u) { this.u = u; } public Uri getUri() { return u; } } }
