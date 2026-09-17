// Receives the converted AEUX data mirrored by the Figma plugin (TEMP debug) and saves it.
const http = require('http');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, 'last_figma.json');

http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (req.method !== 'POST') { res.end('ok'); return; }
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
        fs.writeFileSync(OUT, JSON.stringify(JSON.parse(body), null, 1));
        console.log(new Date().toISOString(), 'saved', body.length, 'bytes');
        res.end('ok');
    });
}).listen(7299, '127.0.0.1', () => console.log('listening on 7299'));
