"""slides.py stills/ out/   The stills of slides.js at the two sizes the page asks for."""
import sys
from pathlib import Path
from PIL import Image

for name in ('kafila', 'chase', 'leap', 'ganga', 'taxi'):
    still = Image.open(Path(sys.argv[1], name + '.jpg')).convert('RGB')
    for end, size, quality in (('', (2560, 1440), 82), ('-small', (1280, 720), 82)):
        file = Path(sys.argv[2], name + end + '.webp')
        still.resize(size, Image.LANCZOS).save(file, quality=quality, method=6); print(file, file.stat().st_size // 1024, 'KB')
