package app.deus.reader;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.nio.LongBuffer;
import java.util.HashMap;
import java.util.Map;

/**
 * Deus's own voice: Kokoro, a neural network that turns the sounds of a sentence into speech. It runs on
 * the device and never needs the internet. It also decides how long each sound lasts, and passing that on
 * is what lets the page mark the very word being said.
 */
public final class Voice {

    public interface Files {
        /** The network, as a buffer outside Java's own memory. */
        ByteBuffer model() throws IOException;
        InputStream open(String name) throws IOException;
    }

    static final int RATE = 24000;
    static final int LONGEST = 510;      // sounds in one go
    private static final int STYLE = 256; // numbers that make up a voice, for each length of sentence
    private static final String TIMES = "/encoder/Clip_output_0";

    private final Files files;
    private final OrtSession session;
    private final OrtEnvironment env;
    private final Map<String, short[]> voices = new HashMap<String, short[]>();

    public Voice(Files files, int threads) throws OrtException, IOException {
        this.files = files;
        env = OrtEnvironment.getEnvironment();
        OrtSession.SessionOptions o = new OrtSession.SessionOptions();
        try {
            o.setIntraOpNumThreads(threads);
            o.setInterOpNumThreads(1);
            o.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
            o.addConfigEntry("session.disable_quant_qdq", "1");           // the weights are stored in 8 bits, but used in full
            o.addConfigEntry("session.intra_op.allow_spinning", "0");     // threads with nothing to do should sleep, not burn the battery
            session = env.createSession(files.model(), o);
        } finally {
            o.close();
        }
    }

    /**
     * @param sounds what to say, as the numbers the network knows sounds by
     * @return how many sounds there are, then how long each lasts in fortieths of a second (the first and the
     *         last are the silence around the sentence), then the sound itself in 16 bits
     */
    public byte[] say(String voice, float speed, long[] sounds) throws OrtException, IOException {
        if (sounds.length == 0 || sounds.length > LONGEST) throw new IOException("nothing to say, or too much");
        long[] padded = new long[sounds.length + 2];
        System.arraycopy(sounds, 0, padded, 1, sounds.length);
        Map<String, OnnxTensor> in = new HashMap<String, OnnxTensor>();
        OrtSession.Result out = null;
        try {
            in.put("tokens", OnnxTensor.createTensor(env, LongBuffer.wrap(padded), new long[]{1, padded.length}));
            in.put("style", OnnxTensor.createTensor(env, style(voice, sounds.length), new long[]{1, STYLE}));
            in.put("speed", OnnxTensor.createTensor(env, FloatBuffer.wrap(new float[]{speed}), new long[]{1}));
            out = session.run(in);
            FloatBuffer pcm = ((OnnxTensor) out.get("audio").get()).getFloatBuffer();
            FloatBuffer times = ((OnnxTensor) out.get(TIMES).get()).getFloatBuffer();
            int n = times.remaining();
            ByteBuffer b = ByteBuffer.allocate(4 + n * 2 + pcm.remaining() * 2).order(ByteOrder.LITTLE_ENDIAN);
            b.putInt(n);
            while (times.hasRemaining()) b.putShort((short) Math.min(32767, Math.round(times.get())));
            while (pcm.hasRemaining()) {
                float v = pcm.get() * 32767f;
                b.putShort((short) (v > 32767f ? 32767 : v < -32768f ? -32768 : v));
            }
            return b.array();
        } finally {
            for (OnnxTensor t : in.values()) t.close();
            if (out != null) out.close();
        }
    }

    /** A voice is a table with a row for each length of sentence, in half-precision numbers. */
    private FloatBuffer style(String voice, int length) throws IOException {
        short[] v = voices.get(voice);
        if (v == null) {
            if (!voice.matches("[a-z]+")) throw new IOException("no such voice");
            InputStream in = files.open(voice + ".bin");
            try {
                ByteArrayOutputStream all = new ByteArrayOutputStream();
                byte[] b = new byte[1 << 16];
                for (int n; (n = in.read(b)) > 0; ) all.write(b, 0, n);
                v = new short[all.size() / 2];
                ByteBuffer.wrap(all.toByteArray()).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer().get(v);
            } finally {
                in.close();
            }
            voices.put(voice, v);
        }
        int row = Math.min(length, v.length / STYLE - 1) * STYLE;
        float[] f = new float[STYLE];
        for (int i = 0; i < STYLE; i++) f[i] = half(v[row + i]);
        return FloatBuffer.wrap(f);
    }

    static float half(short h) {
        int s = (h & 0x8000) << 16, e = (h >> 10) & 31, m = h & 1023;
        if (e == 0) return (s == 0 ? 1 : -1) * m * (1f / (1 << 24));
        return Float.intBitsToFloat(s | (e + 112) << 23 | m << 13);
    }

    public void close() {
        try {
            session.close();
        } catch (OrtException ignored) {
            // it is gone either way
        }
    }
}
