var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : new P(function (resolve) { resolve(result.value); }).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
figma.showUI(__html__, { width: 166, height: 180 });
let hasFrameData;
let shapeTree = [];
let imageHashList = [];
let imageBytesList = [];
let rasterizeList = [];
let textBaselineMap = new Map();
let droppedSymbols = [];
let prefs = {
    exportRefImage: false,
    imgSaveDialog: false,
};
// Measure the text metrics getText() needs to place AE area text on Figma's baseline.
// AE puts the first baseline at box top + height of glyph 'd' (First Baseline: Ascent),
// whatever the leading; Figma puts it at half-leading + ascender, shifted by vertical align.
// Everything is measured on a throwaway clone at the page root: no "clip content" clipping,
// and the original node is never modified.
async function precomputeTextBaselines(nodes) {
    for (const node of nodes) {
        if (node.type === 'TEXT' && node.characters.length > 0 && !node.hasMissingFont) {
            let probe = null;
            try {
                const fonts = node.getRangeAllFontNames(0, node.characters.length);
                await Promise.all(fonts.map(font => figma.loadFontAsync(font)));
                probe = node.clone();
                figma.currentPage.appendChild(probe);
                probe.rotation = 0;
                // a fixed-height box offsets the text block by its vertical alignment
                let alignOffset = 0;
                if (node.textAutoResize === 'NONE' || node.textAutoResize === 'TRUNCATE') {
                    probe.textAutoResize = 'HEIGHT';
                    const contentHeight = probe.height;
                    if (node.textAlignVertical === 'CENTER') { alignOffset = (node.height - contentHeight) / 2; }
                    if (node.textAlignVertical === 'BOTTOM') { alignOffset = node.height - contentHeight; }
                }
                // keep render bounds to the glyph outlines only
                probe.effects = [];
                probe.strokes = [];
                probe.textDecoration = 'NONE';
                probe.textCase = 'ORIGINAL';
                // single line of 'H' (flat bottom): box top → baseline
                probe.textAutoResize = 'WIDTH_AND_HEIGHT';
                probe.characters = 'H';
                const bbH = probe.absoluteBoundingBox;
                const rbH = probe.absoluteRenderBounds;
                const baselineFromLineTop = rbH.y + rbH.height - bbH.y;
                // single line of 'd': box top → top of the ascender
                probe.characters = 'd';
                const bbD = probe.absoluteBoundingBox;
                const rbD = probe.absoluteRenderBounds;
                const aeAscent = baselineFromLineTop - (rbD.y - bbD.y);
                // line box height without leading trim = the line height AE needs as leading
                if (probe.leadingTrim && probe.leadingTrim !== 'NONE') { probe.leadingTrim = 'NONE'; }
                textBaselineMap.set(node.id, {
                    firstBaselineFromTop: alignOffset + baselineFromLineTop,
                    aeAscent: aeAscent,
                    lineHeightPx: probe.height,
                });
            } catch(e) {
                console.log('baseline precompute error', node.name, e);
            } finally {
                if (probe) { probe.remove(); }
            }
        }
        if ('children' in node) {
            await precomputeTextBaselines(node.children);
        }
    }
}
// postMessage can't carry Symbols ("Cannot unwrap symbol"). getElement() swaps a top-level
// figma.mixed for its getRange*() value, but the API also nests it inside plain values, so
// layer data is copied without Symbols before it goes to the UI. Nodes (parent,
// mainComponent…) pass through untouched: walking them would pull in the whole document.
function stripSymbols(value, path) {
    if (typeof value === 'symbol') {
        droppedSymbols.push(path);
        return undefined;
    }
    if (!value || typeof value !== 'object' || ArrayBuffer.isView(value)) {
        return value;
    }
    if (typeof value.id === 'string' && 'removed' in value) {
        return value;
    }
    if (Array.isArray(value)) {
        return value.map((item, i) => stripSymbols(item, `${path}[${i}]`));
    }
    const copy = {};
    for (const key in value) {
        copy[key] = stripSymbols(value[key], `${path}.${key}`);
    }
    return copy;
}
// An error anywhere in the export used to leave the UI spinner running forever.
// A footer message also stops the spinner.
function reportExportError(error) {
    console.error('AEUX:', error);
    figma.ui.postMessage({ type: 'footerMsg', action: `Error: ${error && error.message ? error.message : error}`, layerCount: null });
}
// receive message from the UI
figma.ui.onmessage = message => onUiMessage(message).catch(reportExportError);
async function onUiMessage(message) {
    if (message.type === 'getPrefs') {
        // console.log('get those prefs');
        figma.clientStorage.getAsync('aeux.prefs')
            .then(prefs => {
            if (prefs) {
                figma.ui.postMessage({ type: 'retPrefs', prefs: prefs });
                return prefs;
            }
            else {
                // console.log('gotta save new prefs', message.defaultPrefs);
                figma.clientStorage.setAsync('aeux.prefs', message.defaultPrefs)
                    .then(() => {
                    figma.ui.postMessage({ type: 'retPrefs', prefs: message.defaultPrefs });
                });
                return message.defaultPrefs;
            }
        })
            .then(userPrefs => {
            prefs = userPrefs;
        });
    }
    if (message.type === 'setPrefs') {
        // console.log('save those prefs', message.prefs);
        figma.clientStorage.setAsync('aeux.prefs', message.prefs)
            .then(ret => {
            figma.ui.postMessage(message.prefs);
            prefs = message.prefs; // store the prefs locally
        });
    }
    if (message.type === 'exportCancel') {
    }
    if (message.type === 'exportSelection') {
        hasFrameData = false;
        shapeTree = [];
        imageHashList = [];
        imageBytesList = [];
        rasterizeList = [];
        textBaselineMap = new Map();
        droppedSymbols = [];
        let exportJSON = false;
        if (message.exportJSON) {
            exportJSON = true;
        }
        // nothing selected
        if (figma.currentPage.selection.length < 1) {
            figma.ui.postMessage({ type: 'fetchAEUX', data: null });
            return;
        }
        await precomputeTextBaselines(figma.currentPage.selection);
        try {
            // pre-process the selected shapes hierarchy
            let selection = nodeToObj(figma.currentPage.selection);
            if (shapeTree[0].children.length < 1) {
                shapeTree[0].children = selection;
            }
            // console.log('shapeTree: ', shapeTree);
        }
        catch (error) {
            console.log(error);
            console.log('selected layers need to be inside of a frame');
            figma.ui.postMessage({ type: 'footerMsg', action: 'Layers must be inside of a frame', layerCount: null });
        }
        if (droppedSymbols.length > 0) {
            console.warn('AEUX: figma.mixed dropped from', [...new Set(droppedSymbols)]);
        }
        let refImg = null, tempGroup, parentFrame;
        if (prefs.exportRefImage) { // include a reference image with transfer
            parentFrame = findFrame(figma.currentPage.selection[0]);
            let parentFrameName = parentFrame.name.replace(/\s*(\/|\\)\s*/g, '-');
            // group and mask
            let mask = figma.createRectangle();
            mask.x = parentFrame.x;
            mask.y = parentFrame.y;
            mask.resize(parentFrame.width, parentFrame.height);
            tempGroup = figma.group([mask], mask.parent);
            tempGroup.appendChild(parentFrame);
            mask.isMask = true;
            rasterizeList.push(parentFrame.id);
            refImg = {
                type: 'Image',
                name: parentFrameName,
                id: parentFrame.id.replace(/:/g, '-'),
                frame: { x: parentFrame.width / 2, y: parentFrame.height / 2, width: parentFrame.width, height: parentFrame.height },
                isVisible: true,
                opacity: 50,
                blendMode: 'BlendingMode.NORMAL',
                isMask: false,
                rotation: 0,
                guide: true,
            };
        }
        if (rasterizeList.length > 0) {
            rasterizeList = [...new Set(rasterizeList)]; // remove duplicates
            // console.log('RASTERIZELIST', rasterizeList);
            function clone(val) {
                return JSON.parse(JSON.stringify(val));
            }
            function asyncCollectHashes(id, cb, fail) {
                setTimeout(async () => {
                    // console.log('done with', item);
                    let shape = figma.getNodeById(id);
                    // disable effects
                    let effectVisList = []; // to store the effect visibility
                    let effects;
                    try {
                        if (shape.effects) {
                            effects = clone(shape.effects);
                            effects.forEach(effect => {
                                effectVisList.push(effect.visible);
                                if (effect.type == 'DROP_SHADOW' || effect.type == 'LAYER_BLUR') {
                                    effect.visible = false;
                                }
                            });
                            shape.effects = effects;
                        }
                        let compMult = 3;
                        let imgScale = Math.min(3500 / Math.max(shape.width, shape.height), compMult); // limit it to 4000px
                        // console.log('IMAGESCALE', imgScale, shape);
                        const img = await shape.exportAsync({
                            format: "PNG",
                            useAbsoluteBounds: true,
                            constraint: { type: "SCALE", value: imgScale }
                        });
                        imageHashList.push({
                            hash: figma.createImage(img).hash,
                            id: `${shape.name.replace(/^\*\s/, '').replace(/^\*/, '')}_${id}`
                        });
                        cb();
                    }
                    catch (error) {
                        // without this Promise.all waits for cb() forever
                        fail(new Error(`can't rasterize "${shape ? shape.name : id}": ${error.message}`));
                    }
                    finally {
                        // re-enable effects, also after a failed export: they are switched off in the document itself
                        if (effects) {
                            for (let i = 0; i < effectVisList.length; i++) {
                                effects[i].visible = effectVisList[i];
                            }
                            shape.effects = effects;
                        }
                    }
                }, 100);
            }
            let requests = rasterizeList.map((item) => {
                return new Promise((resolve, reject) => {
                    asyncCollectHashes(item, resolve, reject);
                });
            });
            try {
                await Promise.all(requests);
                await storeImageData(imageHashList, shapeTree, refImg);
            }
            finally {
                // remove the reference mask, also after an error: it wraps the frame in the document
                if (tempGroup) {
                    tempGroup.parent.appendChild(parentFrame);
                    tempGroup.remove();
                }
            }
        }
        else {
            // check if images need to export then send message to ui.ts
            if (exportJSON) {
                figma.ui.postMessage({ type: 'exportAEUX', data: shapeTree });
            }
            else if (imageHashList.length < 1) {
                figma.ui.postMessage({ type: 'fetchAEUX', data: shapeTree });
            }
            else {
                await storeImageData(imageHashList, shapeTree, null);
            }
        }
        // console.log('imageHashList', imageHashList);
    }
    if (message.type === 'addRasterizeFlag') {
        if (figma.currentPage.selection.length < 1) {
            return;
        } // nothing selected
        // let selection = nodeToObj(figma.currentPage.selection)
        let layerCount = addMagicStar(figma.currentPage.selection, 0) || 0;
        // reselect layers
        figma.currentPage.selection = figma.currentPage.selection;
        figma.ui.postMessage({ type: 'footerMsg', action: 'marked as PNG', layerCount });
    }
    // if (message.type === 'flattenLayers') {
    //     if (figma.currentPage.selection.length < 1) { return }      // nothing selected
    //     // let selection = nodeToObj(figma.currentPage.selection)
    //     let layerCount = flattenRecursive(figma.currentPage.selection, 0) || 0
    //     // reselect layers
    //     figma.currentPage.selection = figma.currentPage.selection
    //     figma.ui.postMessage({type: 'footerMsg', action: 'flattened', layerCount});
    // }
    // if (message.type === 'rasterizeSelection') {
    //     if (figma.currentPage.selection.length < 1) { return }      // nothing selected
    //     // let selection = nodeToObj(figma.currentPage.selection)
    //     let layerCount = rasterizeSelection(figma.currentPage.selection, 0) || 0
    //     // console.log('layerCount', layerCount);
    //     // reselect layers
    //     figma.currentPage.selection = figma.currentPage.selection
    //     figma.ui.postMessage({type: 'footerMsg', action: 'rasterized', layerCount});
    // }
    // if (message.type === 'detachComponents') {
    //     console.log('detachComponents');
    //     let layerCount = 4;
    //     figma.ui.postMessage({type: 'footerMsg', action: 'flattened', layerCount});
    // }
    //Communicate back to the UI
    // console.log('send message back to ui');
}
function readTextFont(node) {
    // Read fontName directly. Figma does not always include it when enumerating the node.
    function readFont(getFont) {
        try {
            const font = getFont();
            if (font && typeof font.family === 'string' && font.family &&
                typeof font.style === 'string' && font.style) {
                return { family: font.family, style: font.style };
            }
        }
        catch (error) {
            console.warn('AEUX: could not read font metadata for', node.name, error);
        }
    }

    const font = readFont(() => node.fontName);
    if (font || !node.characters.length) {
        return font;
    }

    // AEUX uses the first character's font when a layer contains multiple styles.
    return readFont(() => node.getRangeFontName(0, 1)) || readFont(() => {
        const [segment] = node.getStyledTextSegments(['fontName'], 0, 1);
        return segment && segment.fontName;
    });
}
function nodeToObj(nodes) {
    //   console.log('nodes', nodes);
    if (nodes.length < 1) {
        return [];
    }
    // console.log(nodes[0].type);
    let arr = [];
    // look for the parent frame of everything except regular (non-autoLayout) frames and loose components
    if (nodes[0] && ((nodes[0].type === 'FRAME' && nodes[0].parent.type === 'PAGE') ||
        // (nodes[0].type === 'FRAME' && nodes[0].layoutMode === 'NONE') || 
        (nodes[0].type === 'COMPONENT' && nodes[0].parent.type === 'PAGE'))) { // a frame or a component master outside of a frame is directly selected
        console.log('GOT A FRAME');
        // console.log(nodes[0].children);
        hasFrameData = true; // dont need to get the frame data
        shapeTree.push(getElement(nodes[0], false));
        nodes = nodes[0].children;
    }
    // get shapes 
    if (nodes.length < 1) {
        return [];
    }
    nodes.forEach(node => {
        // get the frame data
        if (!hasFrameData) {
            if (node.parent.type === 'PAGE') {
                return;
            } // layer is outside of a frame 
            // console.log('get the frame data');
            let frame = findFrame(node);
            // console.log('frame:', frame);
            let frameData = getElement(frame, true); // skip gathering children data
            frameData.children = []; // clear the children of the frame to push them later
            shapeTree.push(frameData);
        }
        let obj = getElement(node, false);
        arr.push(obj);
    });
    // console.log('arr: ', arr);
    return arr;
    function getElement(node, skipChildren) {
        // console.log('node', node.name);
        let rasterize = false;
        let obj = {
            children: [],
            type: null,
        };
        if (node.name && node.name.charAt(0) == '*') {
            console.log('rasterize', node);
            rasterizeList.push(node.id);
            rasterize = true;
        }
        for (const key in node) {
            try {
                let element = node[key];
                // console.log(element);
                if (key === 'children' && !skipChildren && !rasterize) {
                    element = nodeToObj(element);
                }
                if (key === 'backgrounds') {
                    element = nodeToObj(element);
                }
                if (key === 'fills' && element.length > 0) { // add image fills to rasterizeList
                    let hasImageFill = false;
                    for (const i in element) {
                        const fill = element[i];
                        if (fill.type == 'IMAGE') {
                            hasImageFill = true;
                            obj['rasterize'] = true;
                            // console.log('image', element);
                            // obj.type = 'RECTANGLE'
                            // return
                        }
                    }
                    if (hasImageFill) {
                        rasterizeList.push(node.id);
                    }
                }
                // corner radius
                // if (key === 'cornerRadius') {
                //     console.log(key,  element);
                // }
                if (element == figma.mixed && key === 'cornerRadius') {
                    element = Math.min(node.topLeftRadius, node.topRightRadius, node.bottomLeftRadius, node.bottomRightRadius);
                }
                // try to get the first value on the text
                if (element == figma.mixed) {
                    let str = 'getRange' + key.replace(/^\w/, c => c.toUpperCase());
                    try {
                        element = node[str](0, 1);
                    }
                    catch (error) {
                        continue;
                    }
                }
                // layer.fontName !== (figma.mixed)) ? layer.fontName.family : layer.getRangeFontName(0,1).family
                // if (key === 'parent') { console.log(element); }
                if (key !== 'children') { // children were built by nodeToObj()
                    element = stripSymbols(element, `${node.name} [${node.type}].${key}`);
                }
                obj[key] = element;
            }
            catch (error) {
                console.log('ERROR', error);
            }
        }
        if (node.type === 'TEXT') {
            obj.fontName = readTextFont(node);
        }
        // inject exact baseline measurements for text nodes
        if (node.type === 'TEXT' && textBaselineMap.has(node.id)) {
            const baselineData = textBaselineMap.get(node.id);
            obj.firstBaselineFromTop = baselineData.firstBaselineFromTop;
            obj.aeAscent = baselineData.aeAscent;
            obj.lineHeightPx = baselineData.lineHeightPx;
        }
        // keep track of Auto-layout frames for alignment of children
        if (node.type === 'FRAME' && node.layoutMode !== 'NONE') {
            obj.type = 'AUTOLAYOUT';
        }
        return obj;
    }
    function collectImageHashes(element, id) {
        // console.log('imageHash', id, element);
        for (const i in element) {
            const fill = element[i];
            if (fill.type == 'IMAGE') {
                imageHashList.push({ hash: fill.imageHash, id });
            }
        }
    }
}
function storeImageData(imageHashList, layers, refImg) {
    return __awaiter(this, void 0, void 0, function* () {
        console.log('layers', layers);
        for (const i in imageHashList) {
            // console.log(element[i]);
            const hash = imageHashList[i].hash;
            const name = imageHashList[i].id
                .replace(/:/g, '-') // remove colons
                .replace(/\s*(\/|\\)\s*/g, '-'); // remove slashes
            try {
                let image = figma.getImageByHash(hash);
                let bytes = yield image.getBytesAsync();
                imageBytesList.push({ name, bytes });
                // console.log(bytes);
            }
            catch (error) { }
        }
        if (imageBytesList.length > 0) {
            figma.ui.postMessage({ type: 'fetchImagesAndAEUX', images: imageBytesList, data: layers, refImg });
        }
        else {
            figma.ui.postMessage({ type: 'fetchAEUX', data: layers });
        }
    });
}
function findFrame(node) {
    // console.log('node:', node);
    // console.log('node.type:', node.type);
    try {
        if ((node.type !== 'FRAME' && !(node.type === 'COMPONENT' && node.parent.type === 'PAGE'))
            || (node.type === 'FRAME' && node.parent.type === 'FRAME')) {
            // if (node.type !== 'FRAME' && node.type !== 'COMPONENT') {                
            return findFrame(node.parent);
        }
        else {
            hasFrameData = true;
            return node;
        }
    }
    catch (error) {
        figma.ui.postMessage({ type: 'footerMsg', action: 'Error in findFrame() 😖', layerCount: null });
    }
}
function addMagicStar(selection, layerCount) {
    selection.forEach(shape => {
        if (shape.name.charAt(0) !== '*') {
            shape.name = `* ${shape.name}`;
            layerCount++;
        }
    });
    return layerCount;
}
function flattenRecursive(selection, layerCount) {
    try {
        selection.forEach(shape => {
            console.log('try flattening', shape);
            if (shape.type == 'BOOLEAN_OPERATION') {
                figma.flatten([shape]);
                layerCount++;
            }
            else if (shape.cornerRadius == figma.mixed || shape.cornerRadius > 0) {
                // flatten rounded corners
                figma.flatten([shape]);
                layerCount++;
            }
            else if (shape.children) {
                layerCount = flattenRecursive(shape.children, layerCount);
            }
            else {
                let t = shape.relativeTransform;
                console.log('shape.type', shape.type);
                /// check for transforms
                if (t[0][0].toFixed(6) != 1 ||
                    t[0][1].toFixed(6) != 0 ||
                    t[1][0].toFixed(6) != 0 ||
                    t[1][1].toFixed(6) != 1 ||
                    false) {
                    figma.flatten([shape]);
                    layerCount++;
                }
                else if (shape.type == 'TEXT') {
                    figma.flatten([shape]);
                    layerCount++;
                }
            }
        });
        return layerCount;
    }
    catch (error) {
        console.log(error);
        return layerCount;
    }
}
function rasterizeSelection(selection, layerCount) {
    try {
        let newSelection = [];
        selection.forEach(shape => {
            if (shape.type == 'GROUP') {
                let imgScale = Math.min(4000 / Math.max(shape.width, shape.height), 6); // limit it to 4000px
                // alert(imgScale)       
                let options = {
                    format: "PNG",
                    constraint: { type: "SCALE", value: imgScale }
                };
                let shapeTransform = shape.relativeTransform; // store transform
                let removeTransform = [[1, 0, shape.x], [0, 1, shape.y]];
                shape.relativeTransform = removeTransform;
                shape.exportAsync(options)
                    .then(img => {
                    // console.log(figma.createImage(img));
                    let rect = figma.createRectangle();
                    shape.parent.appendChild(rect);
                    rect.x = shape.x;
                    rect.y = shape.y;
                    rect.relativeTransform = shapeTransform;
                    rect.name = shape.name + '_rasterize';
                    rect.resize(shape.width, shape.height);
                    let fillObj = JSON.parse(JSON.stringify(rect.fills[0]));
                    fillObj.filters = {
                        contrast: 0,
                        exposure: 0,
                        highlights: 0,
                        saturation: 0,
                        shadows: 0,
                        temperature: 0,
                        tint: 0,
                    };
                    fillObj.imageHash = figma.createImage(img).hash;
                    fillObj.imageTransform = [[1, 0, 0], [0, 1, 0]];
                    fillObj.scaleMode = "CROP";
                    fillObj.type = "IMAGE";
                    fillObj.scalingFactor = 0.5,
                        delete fillObj.color;
                    rect.fills = [fillObj];
                    newSelection.push(rect);
                    shape.relativeTransform = shapeTransform;
                });
                layerCount++;
            }
        });
        setTimeout(() => { figma.currentPage.selection = newSelection; }, 50);
        return layerCount;
    }
    catch (error) {
        console.log(error);
        return layerCount;
    }
}
function generateFrameImage() {
    return __awaiter(this, void 0, void 0, function* () {
        try {
            let firstSelected = figma.currentPage.selection[0];
            let parentFrame = findFrame(figma.currentPage.selection[0]);
            let options = {
                format: "PNG",
                constraint: { type: "SCALE", value: 6 }
            };
            parentFrame.exportAsync(options)
                .then(img => {
                // console.log('hsadjfhjkahsdf', img);
                return figma.createImage(img);
            });
        }
        catch (error) {
            console.log(error);
            return null;
        }
    });
}
