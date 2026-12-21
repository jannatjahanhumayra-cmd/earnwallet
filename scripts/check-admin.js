const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync('backend/public/admin.html', 'utf8');
const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)].map((match) => match[1]).filter((code) => code.trim());
if (!scripts.length) throw new Error('No inline Admin Panel script found.');
for (const [index, code] of scripts.entries()) new vm.Script(code, { filename: `admin-inline-${index}.js` });
process.stdout.write(`Checked ${scripts.length} inline Admin Panel script block(s).\n`);
