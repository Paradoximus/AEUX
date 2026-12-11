// Run the AEUX Figma plugin (dist/code.js) against a mocked figma API.
// usage: node test_code.js <code.js> [exportFails]
const vm = require('vm');
const fs = require('fs');
const [, , codePath, mode] = process.argv;
const exportFails = mode === 'exportFails';
const code = fs.readFileSync(codePath, 'utf8');

const mixed = Symbol('mixed');
const posted = [], warnings = [], errors = [], rejections = [];
process.on('unhandledRejection', e => rejections.push(String(e && e.message || e)));

const realNodes = new WeakSet();
const isNode = v => realNodes.has(v);
// like Figma: nodes go over as handles, Symbols can't be marshalled
function assertNoSymbols(v) {
    if (typeof v === 'symbol') { throw new Error('in postMessage: Cannot unwrap symbol'); }
    if (!v || typeof v !== 'object' || ArrayBuffer.isView(v) || isNode(v)) { return; }
    for (const k of Object.keys(v)) { assertNoSymbols(v[k]); }
}
const method = (obj, name, fn) => Object.defineProperty(obj, name, { value: fn, enumerable: false });

const page = { id: '0:1', type: 'PAGE', name: 'Page', removed: false, children: [] };
const frame = { id: '1:2', type: 'FRAME', name: 'Frame', removed: false, parent: page, children: [],
    x: 0, y: 0, width: 480, height: 480, rotation: 0, opacity: 1, visible: true, layoutMode: 'NONE',
    fills: [], effects: [], relativeTransform: [[1, 0, 0], [0, 1, 0]] };
const photo = { id: '1:3', type: 'RECTANGLE', name: 'photo', removed: false, parent: frame,
    x: 10, y: 20, width: 100, height: 50, rotation: 0, opacity: 1, visible: true,
    fills: [{ type: 'IMAGE', imageHash: 'abc', scaleMode: 'FILL', visible: true, opacity: 1 }],
    effects: [{ type: 'DROP_SHADOW', visible: true, radius: 4 }],
    somethingNew: { nested: { deep: mixed } }, // the API nests figma.mixed in a plain value
    relativeTransform: [[1, 0, 10], [0, 1, 20]] };
method(photo, 'exportAsync', () => exportFails
    ? Promise.reject(new Error('Export failed'))
    : Promise.resolve(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])));
frame.children.push(photo);
page.children.push(frame);
const byId = { '1:2': frame, '1:3': photo };
[page, frame, photo].forEach(n => realNodes.add(n));

let imgN = 0;
const figma = {
    mixed,
    showUI() { },
    ui: { postMessage(msg) { assertNoSymbols(msg); posted.push(msg); }, onmessage: null },
    clientStorage: { getAsync: async () => null, setAsync: async () => { } },
    currentPage: { selection: [frame], appendChild() { } },
    getNodeById: id => byId[id] || null,
    createImage: bytes => ({ hash: 'h' + (++imgN), bytes }),
    getImageByHash: hash => ({ getBytesAsync: async () => new Uint8Array([137, 80, 78, 71]) }),
    loadFontAsync: async () => { },
    group() { throw new Error('not mocked'); },
    createRectangle() { throw new Error('not mocked'); },
};
const sandboxConsole = {
    log() { }, info() { },
    warn: (...a) => warnings.push(a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')),
    error: (...a) => errors.push(a.map(x => x && x.message ? x.message : String(x)).join(' ')),
};
const ctx = vm.createContext({ figma, __html__: '', console: sandboxConsole, setTimeout });
vm.runInContext(code, ctx, { filename: 'code.js' });

ctx.figma.ui.onmessage({ type: 'exportSelection' });
setTimeout(() => {
    console.log('posted:', posted.map(m => m.type + (m.action ? ` "${m.action}"` : '')).join(', ') || '(nothing)');
    const sent = posted.find(m => m.type === 'fetchImagesAndAEUX' || m.type === 'fetchAEUX');
    if (sent) {
        const photoObj = sent.data[0].children[0];
        console.log('photo keys sent:', Object.keys(photoObj).join(','));
        console.log('somethingNew sent as:', JSON.stringify(photoObj.somethingNew));
        console.log('images:', (sent.images || []).map(i => i.name).join(','));
    }
    console.log('warnings:', warnings.join(' | ') || '-');
    console.log('errors:', errors.join(' | ') || '-');
    console.log('unhandled rejections:', rejections.join(' | ') || '-');
    console.log('photo shadow visible after export:', photo.effects[0].visible);
}, 600);
