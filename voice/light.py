"""Prepares the light voices, the ones for phones, from what Gradium publishes of Phonon 31m (Apache License 2.0).

    python3 voice/light.py phonon-31m-en-coreml.zip out/people

Gradium's runtime for browsers reads a file of weights in the GGUF format. Their release on GitHub holds the same weights
as programs for Apple's Core ML, written by the exporter in their repository (ptts-coreml/src/phonon at v0.4.0; later ones
do some things differently). This undoes what the exporter did: the weights are taken out in the order in which it writes them, the rows it has moved about for the
rotary positions go back to their places, and they get their old names. Two things are in the programs only as the numbers
that come of them, because they never change here: the time the sampler works at, and what the model is told about the
number of speakers and the speed. They are written so that the same numbers come out again.
As in Gradium's own small file, the big tables of the language model are kept in 8 bits and the rest in bfloat16.
"""
import json, os, struct, sys, zipfile
import numpy as np
import coremltools as ct
from coremltools.proto import Model_pb2
from gguf import GGMLQuantizationType as Q, GGUFWriter, quants

VOICES = {'hadley': 'Hadley', 'everly': 'Everly', 'harper': 'Harper', 'juniper': 'Juniper', 'trevor': 'Trevor', 'preston': 'Preston', 'miles': 'Miles',
          'imogen': 'Imogen', 'maeve': 'Maeve', 'hugh': 'Hugh', 'reuben': 'default', 'spencer': 'Spencer', 'aldric': 'Master Aldric', 'mortlake': 'Old Mortlake'}
D, F, KIND = 512, 2048, {10: np.float16, 11: np.float32}
zipped, out = zipfile.ZipFile(sys.argv[1]), sys.argv[2]
read = lambda name: zipped.read(f'phonon-31m-en/{name}')


def numbers(package):
    """Every table in a program, in the order in which it was written."""
    spec = Model_pb2.Model(); spec.ParseFromString(read(f'{package}.mlpackage/Data/com.apple.CoreML/model.mlmodel'))
    blob = read(f'{package}.mlpackage/Data/com.apple.CoreML/weights/weight.bin')
    main = spec.mlProgram.functions['main']
    for op in main.block_specializations[main.opset].operations:
        kind = op.type == 'const' and KIND.get(op.outputs[0].type.tensorType.dataType)
        if not kind: continue
        shape, v = [d.constant.size for d in op.outputs[0].type.tensorType.dimensions], op.attributes['val']
        if v.WhichOneof('value') == 'blobFileValue':
            mark, _, size, at = struct.unpack_from('<IIQQ', blob, v.blobFileValue.offset)
            assert mark == 0xDEADBEEF
            a = np.frombuffer(blob, kind, size // np.dtype(kind).itemsize, at)
        else:
            t = v.immediateValue.tensor; w = t.WhichOneof('value')
            a = np.frombuffer(t.bytes.values, kind) if w == 'bytes' else np.array(getattr(t, w).values, np.float32)
        yield shape, a.reshape(shape).astype(np.float32)


def named(package, names):
    """Gives them their names. In between stand fillers, tables with one and the same number in every place."""
    all_, out, filler = iter(numbers(package)), {}, lambda a: a.size > 1 and np.all(a == a.flat[0])
    for name, shape in names:
        for have, a in all_:
            if have == shape and not filler(a): out[name] = a; break
            assert a.size < 40 or filler(a), (name, have)
        else: raise SystemExit(f'{name} is missing')
    assert all(a.size < 40 or filler(a) for _, a in all_)
    return out


def unturned(w, heads=8):
    """Core ML wants the two halves of every turning pair apart; the runtime wants them side by side."""
    size = D // heads; o = w.copy()
    for b in range(0, 2 * D, size):
        o[b:b + size:2] = w[b:b + size // 2]; o[b + 1:b + size:2] = w[b + size // 2:b + size]
    return o


layer = lambda p, scaled: [(f'{p}.{n}', s) for n, s in [
    ('norm1.weight', [D]), ('norm1.bias', [D]), ('self_attn.in_proj.weight', [3 * D, D]), ('self_attn.out_proj.weight', [D, D])] + ([('layer_scale_1.scale', [D])] if scaled else []) + [
    ('norm2.weight', [D]), ('norm2.bias', [D]), ('linear1.weight', [F, D]), ('linear2.weight', [D, F])] + ([('layer_scale_2.scale', [D])] if scaled else [])]
both = lambda p, shape: [(f'{p}.weight', shape), (f'{p}.bias', shape[:1])]
L, N, M = 'flow_lm', 'flow_lm.flow_net', 'mimi.decoder.model'
flow = sum([layer(f'{L}.transformer.layers.{i}', False) for i in range(6)], []) + both(f'{L}.out_norm', [D]) + both(f'{L}.out_eos', [1, D]) + both(f'{N}.input_proj', [D, 32]) + [('time', [1, D])] + both(f'{N}.cond_embed', [D, D])
flow = [(n, s) for n, s in flow]
for i in range(6): p = f'{N}.res_blocks.{i}'; flow += both(f'{p}.adaLN_modulation.1', [3 * D, D]) + both(f'{p}.in_ln', [D]) + both(f'{p}.mlp.0', [D, D]) + both(f'{p}.mlp.2', [D, D])
flow += both(f'{N}.final_layer.adaLN_modulation.1', [2 * D, D]) + both(f'{N}.final_layer.linear', [32, D])
sound = [(f'{L}.emb_mean', [32]), (f'{L}.emb_std', [32]), ('mimi.quantizer.output_proj.weight', [D, 32, 1]), ('mimi.upsample.convtr.convtr.weight', [D, 1, 32])]
for i in range(2): sound += layer(f'mimi.decoder_transformer.transformer.layers.{i}', True)
sound += both(f'{M}.0.conv', [D, D, 7]); wide = D
for i, r in enumerate((6, 5, 4)):
    c = wide // 2; sound += [(f'{M}.{3 * i + 2}.convtr.weight', [wide, c, 2 * r]), (f'{M}.{3 * i + 2}.convtr.bias', [c])] + both(f'{M}.{3 * i + 3}.block.1.conv', [c // 2, c, 3]) + both(f'{M}.{3 * i + 3}.block.3.conv', [c, c // 2, 1]); wide = c
sound += both(f'{M}.11.conv', [1, 64, 3])

W = {**named('flow-c1200-t1', flow), **named('mimi-c266', sound)}
for k in W:
    if k.startswith(f'{L}.') and k.endswith('self_attn.in_proj.weight'): W[k] = unturned(W[k])  # those of the sound part were never moved
time = W.pop('time')[0]
for i in range(2):
    p = f'{N}.time_embed.{i}'; Z = lambda *s: np.zeros(s, np.float32)
    W.update({f'{p}.freqs': Z(128), f'{p}.mlp.0.weight': Z(D, 256), f'{p}.mlp.0.bias': Z(D), f'{p}.mlp.2.weight': Z(D, D), f'{p}.mlp.2.bias': Z(D) + 1, f'{p}.mlp.3.alpha': time * np.float32(np.sqrt(1 + 1e-5))})
host = read('host.safetensors'); n = struct.unpack('<Q', host[:8])[0]; head = json.loads(host[8:8 + n])
H = {k: np.frombuffer(host, np.float32, (v['data_offsets'][1] - v['data_offsets'][0]) // 4, 8 + n + v['data_offsets'][0]).reshape(v['shape']) for k, v in head.items() if k != '__metadata__'}
for k in ('bos_emb', 'conditioner.embed.weight', 'input_linear.weight'): W[f'{L}.{k}'] = H[f'{L}.{k}']
W[f'{L}.condition_provider.conditioners.num_speakers.embed.weight'] = np.stack([H[f'{L}.conditions'].reshape(-1), np.zeros(D, np.float32)])

os.makedirs(out, exist_ok=True)
w = GGUFWriter(f'{out}/model.gguf', 'phonon')
for k in sorted(W):
    kind = Q.Q8_0 if k.startswith(f'{L}.transformer.') and k.endswith(('linear1.weight', 'linear2.weight', '_proj.weight')) else Q.BF16
    w.add_tensor(k, quants.quantize(W[k].astype(np.float32), kind), raw_dtype=kind)
w.write_header_to_file(); w.write_kv_data_to_file(); w.write_tensors_to_file(); w.close()
json.dump({
    'flow_lm': dict(d_model=D, num_heads=8, num_layers=6, dim_feedforward=F, max_period=10000.0, n_bins=4000, lut_dim=D, flow_dim=D, flow_depth=6, ldim=32, gelu='erf', time_rms_norm='rms', flow_type='lsd'),
    'mimi': dict(channels=1, sample_rate=24000, frame_rate=12.5, dimension=D, quantizer_dimension=32, quantizer_output_dimension=D, n_filters=64, n_residual_layers=1, ratios=[6, 5, 4], kernel_size=7, last_kernel_size=3, residual_kernel_size=3, dilation_base=2, compress=2,
                 transformer_d_model=D, transformer_num_heads=8, transformer_num_layers=2, transformer_layer_scale=0.01, transformer_context=250, transformer_max_period=10000.0, transformer_dim_feedforward=F, gelu='erf'),
    'lsd_decode_steps': 1, 'eos_threshold': 4.0, 'model_id': None, 'languages': ['en'],
    'conditioners': [{'name': 'num_speakers', 'type': 'lut', 'lut': dict(n_bins=1, dim=D, tokenizer='noop', possible_values=['1'])}],
}, open(f'{out}/config.json', 'w'))
open(f'{out}/tokenizer.json', 'wb').write(read('tokenizer.json'))
for name, theirs in VOICES.items(): open(f'{out}/{name}.bin', 'wb').write(read(f'voices/{theirs}.safetensors'))
print(f'{out}: {len(W)} tables, {sum(a.size for a in W.values()) / 1e6:.1f} million numbers, {len(VOICES)} voices')
