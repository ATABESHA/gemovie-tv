#!/usr/bin/env node
/*
 * Listener for test builds of the Samsung app (samsung/debug.js).
 *   node tools/samsung/debug-server.js [port] [logfile]
 * The TV's reports are printed and appended to the log file. To run a check on the TV:
 *   curl -s --data-binary "<javascript>" http://localhost:8765/push
 * and its answer arrives in the log as a /result line.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const PORT = +(process.argv[2] || 8765);
const LOG = process.argv[3] || 'tv-debug.log';
const queue = [];

http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') return res.end();
  if (req.url === '/cmd') return res.end(queue.shift() || '');
  let body = '';
  req.on('data', (d) => { body += d; });
  req.on('end', () => {
    if (req.url === '/push') { queue.push(body); return res.end('queued'); }
    const line = new Date().toISOString().slice(11, 19) + ' ' + req.url + ' ' + body;
    fs.appendFileSync(LOG, line + '\n');
    console.log(line.slice(0, 400));
    res.end();
  });
}).listen(PORT, '0.0.0.0', () => console.log('Samsung debug listener on port ' + PORT + ', log: ' + LOG));
