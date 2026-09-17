// Dump comp-space first baseline and glyph ink of every text layer in the active comp.
(function () {
    var OUT = Folder.temp.fsName + "/aeux_check.txt";
    var lines = [];
    var comp = app.project.activeItem;
    if (!(comp instanceof CompItem)) {
        lines.push("ERROR no active comp");
    } else {
        lines.push("comp\t" + comp.name + "\t" + comp.width + "\t" + comp.height);
        app.beginUndoGroup("aeux check");
        for (var i = 1; i <= comp.numLayers; i++) {
            var L = comp.layer(i);
            if (!(L instanceof TextLayer)) continue;
            try {
                var td = L.property("ADBE Text Properties").property("ADBE Text Document").value;
                var bl = td.baselineLocs;
                var sr = L.sourceRectAtTime(0, false);
                var fx = L.property("ADBE Effect Parade").addProperty("ADBE Point Control");
                var p = fx.property(1);
                function comp_(x, y) {
                    p.expression = "toComp([" + x + "," + y + "])";
                    return p.valueAtTime(0, false);
                }
                var base = comp_(bl[0], bl[1]);
                var inkTop = comp_(sr.left, sr.top);
                var inkBottom = comp_(sr.left, sr.top + sr.height);
                var boxTop = td.boxText ? comp_(td.boxTextPos[0], td.boxTextPos[1]) : [NaN, NaN];
                fx.remove();
                lines.push([
                    "layer", L.name, td.font, td.fontSize, td.leading, td.boxText,
                    L.property("ADBE Transform Group").property("ADBE Rotate Z").value,
                    base[1], inkTop[1], inkBottom[1], boxTop[1],
                    bl.length / 4
                ].join("\t"));
            } catch (e) {
                lines.push("ERROR\t" + L.name + "\t" + e.toString());
            }
        }
        app.endUndoGroup();
    }
    var out = new File(OUT);
    out.encoding = "UTF-8";
    out.open("w");
    out.write(lines.join("\n"));
    out.close();
})();
