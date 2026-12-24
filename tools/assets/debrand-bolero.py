"""Paint the raised model name off the rear quarters of the Bolero (all three of its textures).
usage: python3 tools/assets/debrand-bolero.py assets/models/cars/Bolero.glb   (needs Pillow)"""
import io, json, struct, sys
from PIL import Image
path = sys.argv[1]
b = open(path, 'rb').read()
n = struct.unpack_from('<I', b, 12)[0]
j = json.loads(b[20:20 + n]); size = struct.unpack_from('<I', b, 20 + n)[0]; data = b[28 + n:28 + n + size]
if j['asset'].get('extras', {}).get('debranded'): sys.exit('already done')
swap = {}
for im in j['images']:
    v = j['bufferViews'][im['bufferView']]; o = v.get('byteOffset', 0)
    pic = Image.open(io.BytesIO(data[o:o + v['byteLength']])).convert('RGB'); px = pic.load()
    for x0, x1, y0, y1 in ((289, 301, 360, 397), (86, 97, 361, 398)):   # letters lie across u: carry the panel over them
        for y in range(y0, y1):
            a, c = px[x0 - 1, y], px[x1 + 1, y]
            for x in range(x0, x1 + 1):
                t = (x - x0 + 1) / (x1 - x0 + 2); px[x, y] = tuple(round(p + (q - p) * t) for p, q in zip(a, c))
    out = io.BytesIO(); pic.save(out, 'WEBP', quality=92, method=6); swap[im['bufferView']] = out.getvalue()
buf = bytearray()
for i, v in enumerate(j['bufferViews']):
    o = v.get('byteOffset', 0); part = swap.get(i, data[o:o + v['byteLength']])
    buf += b'\0' * (-len(buf) % 4); v['byteOffset'] = len(buf); v['byteLength'] = len(part); buf += part
buf += b'\0' * (-len(buf) % 4); j['buffers'][0]['byteLength'] = len(buf)
j['asset'].setdefault('extras', {})['debranded'] = True
t = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode(); t += b' ' * (-len(t) % 4)
open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(t) + len(buf)) + struct.pack('<I4s', len(t), b'JSON') + t + struct.pack('<I4s', len(buf), b'BIN\0') + buf)
print(path, len(b), '->', 28 + len(t) + len(buf))
