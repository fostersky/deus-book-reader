package android.speech.tts;
import java.util.*;
/** Speaks English and Spanish, a tenth of a second a letter, on a thread of its own. broken: there is no voice at all. */
public class TextToSpeech { public static final int SUCCESS = 0, LANG_AVAILABLE = 0; public static boolean broken; public static int made, stopped; public static final List<String> asked = new ArrayList<>(); UtteranceProgressListener heard;
  public interface OnInitListener { void onInit(int status); }
  public TextToSpeech(android.content.Context c, OnInitListener l) { made++; l.onInit(broken ? -1 : 0); } // some versions answer at once, before the constructor is done
  public int setOnUtteranceProgressListener(UtteranceProgressListener l) { heard = l; return 0; } public int isLanguageAvailable(Locale l) { return l.getLanguage().equals("es") || l.getLanguage().equals("en") ? 1 : -2; } public Voice getVoice() { return null; }
  public int setLanguage(Locale l) { asked.add("lang " + l.getLanguage()); return 0; } public int setSpeechRate(float f) { asked.add("rate " + f); return 0; } public int stop() { stopped++; return 0; } public void shutdown() {}
  public int synthesizeToFile(CharSequence t, android.os.Bundle b, java.io.File f, String id) { asked.add("say " + t); new Thread(() -> { try { heard.onStart(id); java.util.regex.Matcher m = java.util.regex.Pattern.compile("\\S+").matcher(t); while (m.find()) heard.onRangeStart(id, m.start(), m.end(), m.start() * 100);
      java.nio.file.Files.write(f.toPath(), ("RIFF" + t).getBytes()); if (t.toString().contains("fail")) heard.onError(id, -8); else heard.onDone(id); } catch (Exception e) { e.printStackTrace(); } }).start(); return 0; } }
