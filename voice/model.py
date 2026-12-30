"""Prepares the voice for the app from Kokoro's published files (Apache License 2.0).

    python3 voice/model.py kokoro-v1.0.onnx voices-v1.0.bin out/voice

Two things are done to the network. It gets a second output, the length of every sound, which it works out
anyway; and its weights are stored in 8 bits instead of 32, each run of 64 with a scale of its own. They
become ordinary numbers again when the network is loaded, so it runs exactly as fast as before.
"""
import os, sys
import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

VOICES = {
    'heart': 'af_heart', 'bella': 'af_bella', 'nicole': 'af_nicole', 'sarah': 'af_sarah',
    'michael': 'am_michael', 'fenrir': 'am_fenrir', 'puck': 'am_puck', 'onyx': 'am_onyx',
    'emma': 'bf_emma', 'isabella': 'bf_isabella', 'george': 'bm_george', 'fable': 'bm_fable',
}
TIMES = '/encoder/Clip_output_0'
RUN = 64


def shrink(a, run):
    """The best whole numbers from -127 to 127 for these weights, and the scale of every run."""
    f = a.reshape(-1, run).astype(np.float64)
    top = np.abs(f).max(1) / 127
    top[top == 0] = 1e-8
    best = None
    for r in (1.0, 0.97, 0.94, 0.9, 0.86):  # cutting off a peak can leave less error in the rest
        s = top * r
        q = np.clip(np.round(f / s[:, None]), -127, 127)
        e = ((q * s[:, None] - f) ** 2).sum(1)
        if best is None:
            best, scale, whole = e, s, q
        else:
            w = e < best
            best, scale, whole = np.where(w, e, best), np.where(w, s, scale), np.where(w[:, None], q, whole)
    return whole.astype(np.int8), scale.astype(np.float32)


def network(src, dst):
    m = onnx.load(src)
    g = m.graph
    g.output.append(helper.make_tensor_value_info(TIMES, TensorProto.FLOAT, None))
    keep, nodes = [], []
    for t in list(g.initializer):
        a = numpy_helper.to_array(t)
        run = RUN
        while a.size % run:
            run //= 2
        if t.data_type != TensorProto.FLOAT or a.size < 2048 or run < 16:
            keep.append(t)
            continue
        q, s = shrink(a, run)
        i = len(nodes) // 2
        keep += [numpy_helper.from_array(q, f'q{i}'), numpy_helper.from_array(s, f's{i}'),
                 numpy_helper.from_array(np.array(a.shape, np.int64), f'd{i}')]
        nodes += [helper.make_node('DequantizeLinear', [f'q{i}', f's{i}'], [f'f{i}'], axis=0, name=f'dq{i}'),
                  helper.make_node('Reshape', [f'f{i}', f'd{i}'], [t.name], name=f'rs{i}')]
    del g.initializer[:]
    g.initializer.extend(keep)
    old = list(g.node)
    del g.node[:]
    g.node.extend(nodes + old)
    m.doc_string = m.producer_name = ''
    onnx.save(m, dst)


if __name__ == '__main__':
    src, voices, out = sys.argv[1:4]
    os.makedirs(out, exist_ok=True)
    network(src, os.path.join(out, 'deus.onnx'))
    v = np.load(voices)
    for name, theirs in VOICES.items():
        v[theirs].reshape(-1, 256).astype('<f2').tofile(os.path.join(out, f'{name}.bin'))
    print(len(VOICES), 'voices,', os.path.getsize(os.path.join(out, 'deus.onnx')) // 1000000, 'MB network')
