"""Build the 잘살자 seal font: Noto Serif KR glyphs 智 金 體 only, one woff2 per weight.

Usage (needs `pip install fonttools brotli`):
  npm pack @fontsource/noto-serif-kr@5.3.1 && tar xzf noto-serif-kr-5.3.1.tgz
  python3 scripts/build-seal-font.py package 700 src/styles/fonts/jalsalja-seal-700.woff2
  python3 scripts/build-seal-font.py package 900 src/styles/fonts/jalsalja-seal-900.woff2

Fontsource splits Noto Serif KR into unicode-range files; the three glyphs live in
files 100 (智), 105 (金) and 108 (體). Each is cut to its one glyph, the three are
joined into one font, and the result is renamed "Jalsalja Seal" (OFL: a Modified
Version does not keep the original name). If you add a hanja, find its file in the
package's 900.css and add it to `ids`, then add it to unicode-range in seal.css.
"""
import os
import sys
from fontTools.ttLib import TTFont
from fontTools import merge as fmerge
from fontTools import subset

src, w, out = sys.argv[1], sys.argv[2], sys.argv[3]
ids = {'智': 100, '金': 105, '體': 108}
parts = []
for ch, i in ids.items():
    f = TTFont(f'{src}/files/noto-serif-kr-{i}-{w}-normal.woff2')
    f.flavor = None
    opts = subset.Options()
    opts.layout_features = []
    opts.name_IDs = ['*']
    opts.notdef_outline = True
    opts.hinting = False
    s = subset.Subsetter(opts)
    s.populate(text=ch)
    s.subset(f)
    p = f'{out}.part{i}.ttf'
    f.save(p)
    parts.append(p)
    print(ch, f['head'].unitsPerEm, 'glyf' in f, 'CFF ' in f)
m = fmerge.Merger().merge(parts)
m.flavor = 'woff2'
m.save(out)

# Rename: a modified subset ships under its own family name (OFL section 3).
f = TTFont(out)
weight_name = {'700': 'Bold', '900': 'Black'}[w]
names = {
    1: 'Jalsalja Seal', 2: 'Bold' if w == '700' else 'Regular',
    3: f'1.000;JALSALJA;JalsaljaSeal-{weight_name}', 4: f'Jalsalja Seal {weight_name}',
    5: 'Version 1.000; subset of Noto Serif KR 2.003', 6: f'JalsaljaSeal-{weight_name}',
    16: 'Jalsalja Seal', 17: weight_name,
}
tbl = f['name']
tbl.names = [r for r in tbl.names if r.nameID in (0, 13, 14) and r.platformID == 3]
for nid, s in names.items():
    tbl.setName(s, nid, 3, 1, 0x409)
if 13 not in [r.nameID for r in tbl.names]:
    tbl.setName('This Font Software is licensed under the SIL Open Font License, Version 1.1.', 13, 3, 1, 0x409)
for t in ('STAT', 'fvar'):
    if t in f:
        del f[t]
f.save(out)
for p in parts:
    os.remove(p)
