"""python shadow.py <out dir>: one closed, light silhouette of the car for the traffic shadow pass."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import shape as S
from sdf import grids


def hull(x, y, z):
    d = np.maximum(S.form(x, y, z), -np.maximum(S.wells(x, y, z), .60 - np.abs(x)))
    for c in (S.FRONT, S.REAR): d = np.minimum(d, np.maximum(np.hypot(y - .372, z - c) - .366, np.abs(np.abs(x) - .775) - .115))
    return np.minimum(d, np.maximum(np.maximum(np.abs(y - .355) - .03, np.abs(np.abs(x) - .87) - .08), np.abs(z - .075) - .87)).astype(np.float32)


if __name__ == '__main__':
    import fast_simplification as fs
    p, t = grids({'h': ('shadow', 'hull', (-1.0, -.02, -2.34), (1.0, 2.0, 2.28), .025)})['h']
    v, s = p.astype(np.float32), t.astype(np.int32)
    for agg in (3, 6, 9):
        if len(s) > 1900: v, s = fs.simplify(v, s, target_count=1800, agg=agg)
    open(os.path.join(sys.argv[1], 'shadow.bin'), 'wb').write(v.astype('<f4').tobytes() + s.astype('<u4').tobytes())
    json.dump({'vertices': len(v), 'triangles': len(s)}, open(os.path.join(sys.argv[1], 'shadow.json'), 'w')); print(len(v), len(s))
