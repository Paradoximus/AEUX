(function () {
    var OUT = Folder.temp.fsName + "/aeux_probe1.txt";
    var fonts = ["ArialMT", "TimesNewRomanPSMT", "Georgia", "SegoeUI", "Verdana", "Montserrat-Bold",
        "SBSansText-Regular", "SFProText-Regular", "Roboto-Condensed", "mappy-Regular", "HarmonyOS_Sans_Medium"];
    // [boxW, boxH, fontSize, leading (null = auto), text]
    var cases = [
        [800, 400, 100, null, "H"],
        [800, 400, 100, 100, "H"],
        [800, 400, 100, 150, "H"],
        [800, 400, 100, 60, "H"],
        [800, 1000, 100, 150, "H"],
        [800, 1000, 100, 150, "H\rH"],
        [800, 400, 50, 75, "H"]
    ];
    var lines = [];
    function arr(a) {
        if (a === undefined || a === null) return "null";
        var s = [];
        for (var i = 0; i < a.length; i++) s.push(Math.round(a[i] * 1000) / 1000);
        return "[" + s.join(",") + "]";
    }
    function tryGet(fn) { try { return String(fn()); } catch (e) { return "ERR"; } }

    app.beginUndoGroup("aeux probe");
    var comp = app.project.items.addComp("__aeux_probe", 2000, 2000, 1, 2, 25);
    try {
        for (var f = 0; f < fonts.length; f++) {
            for (var c = 0; c < cases.length; c++) {
                var k = cases[c];
                var r = comp.layers.addBoxText([k[0], k[1]], "");
                var prop = r("ADBE Text Properties")("ADBE Text Document");
                var td = prop.value;
                td.resetCharStyle();
                td.resetParagraphStyle();
                td.font = fonts[f];
                td.fontSize = k[2];
                td.applyFill = true;
                td.fillColor = [0, 0, 0];
                td.boxTextSize = [k[0], k[1]];
                td.justification = ParagraphJustification.LEFT_JUSTIFY;
                if (k[3] !== null) { td.leading = k[3]; }
                prop.setValue(td);
                prop.setValue(k[4]);
                var v = prop.value;
                var sr = r.sourceRectAtTime(0, false);
                lines.push([
                    "font=" + fonts[f], "got=" + v.font, "size=" + v.fontSize,
                    "reqLead=" + k[3], "lead=" + tryGet(function () { return v.leading; }),
                    "autoLead=" + tryGet(function () { return v.autoLeading; }),
                    "boxSize=" + arr(v.boxTextSize), "boxPos=" + arr(v.boxTextPos),
                    "text=" + k[4].replace("\r", "|"),
                    "baselines=" + arr(v.baselineLocs),
                    "srTop=" + Math.round(sr.top * 1000) / 1000, "srH=" + Math.round(sr.height * 1000) / 1000,
                    "fbAlign=" + tryGet(function () { return v.boxFirstBaselineAlignment; }),
                    "fbMin=" + tryGet(function () { return v.boxFirstBaselineAlignmentMinimum; }),
                    "vAlign=" + tryGet(function () { return v.boxVerticalAlignment; }),
                    "inset=" + tryGet(function () { return v.boxInsetSpacing; }),
                    "leadType=" + tryGet(function () { return v.leadingType; })
                ].join("\t"));
            }
        }
    } catch (e) {
        lines.push("ERROR " + e.toString() + " line " + e.line);
    }
    comp.remove();
    app.endUndoGroup();

    var out = new File(OUT);
    out.encoding = "UTF-8";
    out.open("w");
    out.write(lines.join("\n"));
    out.close();
})();
