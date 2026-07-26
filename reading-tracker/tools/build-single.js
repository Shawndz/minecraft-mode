#!/usr/bin/env node
/* 把 CSS / JS 内联成一个 dist/朗读追踪.html，方便直接 AirDrop 到 iPad 上离线打开。
   用法：node tools/build-single.js */
'use strict';
var fs = require('fs');
var path = require('path');

var root = path.join(__dirname, '..');
var html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, function (_, href) {
  return '<style>\n' + fs.readFileSync(path.join(root, href), 'utf8') + '\n</style>';
});

html = html.replace(/<script src="([^"]+)"><\/script>/g, function (_, src) {
  return '<script>\n' + fs.readFileSync(path.join(root, src), 'utf8') + '\n</script>';
});

// 单文件版没有 manifest / service worker
html = html.replace(/<link rel="manifest"[^>]*>\n?/, '');

var outDir = path.join(root, 'dist');
fs.mkdirSync(outDir, { recursive: true });
var out = path.join(outDir, '朗读追踪.html');
fs.writeFileSync(out, html, 'utf8');
console.log('已生成 ' + out + '（' + Math.round(Buffer.byteLength(html) / 1024) + ' KB）');
