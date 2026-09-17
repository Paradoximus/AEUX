"""Join Figma debug data (last_figma.json) with AE measurements (aeux_check.txt) by layer name."""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
fig = json.load(open(os.path.join(HERE, 'last_figma.json'), encoding='utf-8'))
ae_path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.environ['TEMP'], 'aeux_check.txt')

ae, comp = {}, None
for line in open(ae_path, encoding='utf-8-sig'):
    p = line.rstrip('\n').split('\t')
    if p[0] == 'comp':
        comp = {'name': p[1], 'w': float(p[2]), 'h': float(p[3])}
    elif p[0] == 'layer':
        ae[p[1]] = dict(font=p[2], size=float(p[3]), leading=float(p[4]), rot=float(p[6]),
                        base=float(p[7]), inkTop=float(p[8]), inkBottom=float(p[9]),
                        boxTop=float(p[10]), lines=int(p[11]))

art = fig[0]
mult = comp['w'] / art['size'][0] if comp and 'size' in art else 1
print('artboard', art.get('name'), art.get('size'), 'comp', comp, 'mult', mult)


def walk(layers):
    for l in layers:
        yield l
        if l.get('layers'):
            yield from walk(l['layers'])


print(f"{'name':14} {'text':22} {'align':7} {'resize':16} {'rot':>6} | {'figInkTop':>9} {'aeInkTop':>9} {'dTop':>6} | {'figBase':>8} {'aeBase':>8} {'dBase':>6} | lines")
for l in walk(fig[1:]):
    if l.get('type') != 'Text':
        continue
    d, a = l.get('_dbg', {}), ae.get(l['name'])
    txt = l['stringValue'].replace('\n', '|')[:22]
    if not a:
        print(f"{l['name']:14} {txt:22} -- not found in AE")
        continue
    figBase = d['boxTop'] + d['firstBaselineFromTop'] if d.get('firstBaselineFromTop') is not None else float('nan')
    figInk = d['inkTop'] if d.get('inkTop') is not None else float('nan')
    aeInk, aeBase = a['inkTop'] / mult, a['base'] / mult
    print(f"{l['name']:14} {txt:22} {str(d.get('textAlignVertical')):7} {str(d.get('textAutoResize')):16} {a['rot']:6.1f} | "
          f"{figInk:9.2f} {aeInk:9.2f} {aeInk - figInk:6.2f} | {figBase:8.2f} {aeBase:8.2f} {aeBase - figBase:6.2f} | {a['lines']}")
