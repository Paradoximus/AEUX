import json, os, sys
from fontTools.ttLib import TTFont

LOCAL = os.path.join(os.environ["LOCALAPPDATA"], r"Microsoft\Windows\Fonts")
SYS = r"C:\Windows\Fonts"
files = [
    (SYS, "arial.ttf"), (SYS, "times.ttf"), (SYS, "georgia.ttf"), (SYS, "segoeui.ttf"), (SYS, "verdana.ttf"),
    (LOCAL, "Montserrat-Bold.ttf"), (LOCAL, "SuisseIntl-Medium.otf"), (LOCAL, "SBSansText-Regular.ttf"),
    (LOCAL, "SF-Pro-Text-Regular.otf"), (LOCAL, "Roboto-Condensed.ttf"), (LOCAL, "mappy-Regular.otf"),
    (LOCAL, "HarmonyOS_Sans_Medium.ttf"),
]
out = []
for d, f in files:
    p = os.path.join(d, f)
    if not os.path.exists(p):
        print("missing", p, file=sys.stderr)
        continue
    t = TTFont(p, fontNumber=0, lazy=True)
    upm = t["head"].unitsPerEm
    hh = t["hhea"]
    os2 = t["OS/2"]
    gs = t.getGlyphSet()
    cmap = t.getBestCmap()
    def ymax(ch):
        g = cmap.get(ord(ch))
        if not g:
            return None
        from fontTools.pens.boundsPen import BoundsPen
        bp = BoundsPen(gs)
        gs[g].draw(bp)
        return bp.bounds[3] if bp.bounds else None
    out.append({
        "file": f,
        "ps": t["name"].getDebugName(6),
        "family": t["name"].getDebugName(1),
        "upm": upm,
        "hheaAsc": hh.ascent, "hheaDesc": hh.descent, "hheaGap": hh.lineGap,
        "typoAsc": os2.sTypoAscender, "typoDesc": os2.sTypoDescender, "typoGap": os2.sTypoLineGap,
        "winAsc": os2.usWinAscent, "winDesc": os2.usWinDescent,
        "useTypo": bool(os2.fsSelection & (1 << 7)),
        "capHeight": getattr(os2, "sCapHeight", None), "H_yMax": ymax("H"),
        "headYMax": t["head"].yMax, "headYMin": t["head"].yMin,
    })
json.dump(out, open(sys.argv[1], "w"), indent=1)
for r in out:
    print(r)
