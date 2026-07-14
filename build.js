// Build script for Meme短视频生成器
// Usage: node build.js
// Reads source/{pe,pc}-top.txt + meme-app.js + source/bot.txt → writes PE.html / PC.html

const fs = require('fs');
const path = require('path');

const DESKTOP = __dirname;

function build(variant) {
  const topPath = path.join(DESKTOP, 'source', `${variant}-top.txt`);
  const botPath = path.join(DESKTOP, 'source', 'bot.txt');
  const appPath = path.join(DESKTOP, 'meme-app.js');

  if (!fs.existsSync(topPath)) {
    console.error(`Missing: ${topPath}`);
    return;
  }

  const top = fs.readFileSync(topPath, 'utf8');
  const bot = fs.readFileSync(botPath, 'utf8');
  const app = fs.readFileSync(appPath, 'utf8');

  const output = top + '\n' + app + '\n' + bot;
  const outPath = path.join(DESKTOP, `${variant.toUpperCase()}.html`);
  fs.writeFileSync(outPath, output, 'utf8');

  const sizeKB = (Buffer.byteLength(output, 'utf8') / 1024).toFixed(0);
  const sizeMB = (Buffer.byteLength(output, 'utf8') / 1024 / 1024).toFixed(1);
  console.log(`Built ${outPath} (${sizeKB} KB / ${sizeMB} MB)`);
}

build('pe');
build('pc');
console.log('Done.');
