package android.os;
import java.util.*;
public class Handler {
  static class Job { Runnable r; long at, n; }
  static final List<Job> jobs = new ArrayList<>(); static long count;
  public Handler() {} public Handler(Looper l) {}
  public boolean post(Runnable r) { return postDelayed(r, 0); }
  public boolean postDelayed(Runnable r, long ms) { Job j = new Job(); j.r = r; j.at = SystemClock.now + ms; j.n = count++; jobs.add(j); return true; }
  public void removeCallbacks(Runnable r) { jobs.removeIf(j -> j.r == r); }
  /** Lets time go by, running whatever falls due. */
  public static void pass(long ms) {
    long end = SystemClock.now + ms;
    for (int guard = 0; guard < 100000; guard++) {
      Job next = null; for (Job j : jobs) if (j.at <= end && (next == null || j.at < next.at || j.at == next.at && j.n < next.n)) next = j;
      if (next == null) break;
      jobs.remove(next); SystemClock.now = Math.max(SystemClock.now, next.at); next.r.run();
    }
    SystemClock.now = end;
  }
}
