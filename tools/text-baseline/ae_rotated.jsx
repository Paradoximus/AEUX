// Detailed transform dump for rotated text layers in the active comp.
(function () {
    var OUT = Folder.temp.fsName + "/aeux_rotated.txt";
    var lines = [];
    var comp = app.project.activeItem;
    function a(v) { var s = []; for (var i = 0; i < v.length; i++) s.push(Math.round(v[i] * 1000) / 1000); return "[" + s.join(",") + "]"; }
    app.beginUndoGroup("aeux rotated");
    for (var i = 1; i <= comp.numLayers; i++) {
        var L = comp.layer(i);
        if (!(L instanceof TextLayer)) continue;
        var tr = L.property("ADBE Transform Group");
        if (tr.property("ADBE Rotate Z").value === 0) continue;
        var td = L.property("ADBE Text Properties").property("ADBE Text Document").value;
        var fx = L.property("ADBE Effect Parade").addProperty("ADBE Point Control");
        var p = fx.property(1);
        function toComp(x, y) { p.expression = "toComp([" + x + "," + y + "])"; return p.valueAtTime(0, false); }
        var bl = td.baselineLocs;
        lines.push("name=" + L.name);
        lines.push("parent=" + (L.parent ? L.parent.name : "none"));
        lines.push("position=" + a(tr.property("ADBE Position").value) + " anchor=" + a(tr.property("ADBE Anchor Point").value) +
            " scale=" + a(tr.property("ADBE Scale").value) + " rot=" + tr.property("ADBE Rotate Z").value);
        lines.push("boxPos=" + a(td.boxTextPos) + " boxSize=" + a(td.boxTextSize) + " justification=" + td.justification);
        lines.push("baselineLocs=" + a(bl));
        lines.push("toComp(0,0)=" + a(toComp(0, 0)));
        lines.push("toComp(boxTL)=" + a(toComp(td.boxTextPos[0], td.boxTextPos[1])));
        lines.push("toComp(firstBaselineStart)=" + a(toComp(bl[0], bl[1])));
        fx.remove();
    }
    app.endUndoGroup();
    var out = new File(OUT); out.encoding = "UTF-8"; out.open("w"); out.write(lines.join("\n")); out.close();
})();
