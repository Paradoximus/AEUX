// Read the console of a running CEP panel through its remote debugging port: CDP replays
// the messages buffered since the panel started. Ports are in the extension's .debug file
// (AEUX: panel 7220, server 7320). Node 18+ (global fetch), 22+ (global WebSocket).
// usage: node cdp_console.js [port | ws://...] [waitMs] [expression to evaluate]
const [, , target = '7320', waitMs = '2500', expr] = process.argv;

const short = (s, n = 600) => (s && s.length > n ? s.slice(0, n) + ' …[' + s.length + ' chars]' : s);
const time = ms => new Date(ms).toTimeString().slice(0, 8);

async function resolveWsUrl(t) {
    if (t.startsWith('ws://')) { return t; }
    const pages = await (await fetch(`http://127.0.0.1:${t}/json`)).json();
    return pages[0].webSocketDebuggerUrl;
}

resolveWsUrl(target).then(wsUrl => {
    const ws = new WebSocket(wsUrl);
    const out = [];
    let id = 0;
    let evalId = null;
    const send = (method, params = {}) => ws.send(JSON.stringify({ id: ++id, method, params }));

    ws.onopen = () => {
        send('Runtime.enable');
        send('Log.enable');
        if (expr) {
            send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
            evalId = id;
        }
        setTimeout(() => { console.log(out.join('\n') || '(no messages)'); ws.close(); process.exit(0); }, Number(waitMs));
    };

    ws.onmessage = ev => {
        const msg = JSON.parse(ev.data);
        const p = msg.params || {};
        if (msg.method === 'Runtime.consoleAPICalled') {
            const args = (p.args || []).map(a => a.value !== undefined
                ? (typeof a.value === 'string' ? a.value : JSON.stringify(a.value))
                : (a.description || a.type)).join(' ');
            out.push(`[${time(p.timestamp)} ${p.type}] ${short(args)}`);
        } else if (msg.method === 'Log.entryAdded') {
            out.push(`[${time(p.entry.timestamp)} log ${p.entry.level}] ${short(p.entry.text)}`);
        } else if (msg.method === 'Runtime.exceptionThrown') {
            const d = p.exceptionDetails || {};
            out.push(`[exception] ${short(d.text + ' ' + ((d.exception && d.exception.description) || ''))}`);
        } else if (evalId && msg.id === evalId) {
            const r = msg.result || {};
            out.push(r.exceptionDetails
                ? '[eval error] ' + short(JSON.stringify(r.exceptionDetails), 1000)
                : '[eval] ' + short(JSON.stringify(r.result && 'value' in r.result ? r.result.value : r.result), 4000));
        }
    };

    ws.onerror = e => { console.error('ws error', e.message || e); process.exit(1); };
}).catch(e => { console.error('cannot reach CEP debug port:', e.message); process.exit(1); });
