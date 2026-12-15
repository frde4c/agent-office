// Baseline diagnostic for v2's current exportRoomMarkdown. No files are exported.
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync(require('node:path').join(__dirname, '..', 'web', 'app.js'), 'utf8');
const body = src.slice(src.indexOf('function exportRoomMarkdown('), src.indexOf('function exportAllMarkdown('));
let result;
const ctx = { project: () => ({name: 'Test'}), msg: () => {}, today: () => '2026-12-15',
  downloadFile: text => {result = text;} };
vm.runInNewContext(body, ctx);
const sample = ['010-1234-5678', 'qa@example.com', '010-7722-1100'];
ctx.exportRoomMarkdown({sensitive:true,title:'test',desc:sample[0],artifacts:[{content:sample[1]}],messages:[{text:sample[2]}]});
if (typeof result !== 'string') throw Error('No automatic export. Check new preview/confirmation flow manually.');
const exposed = ['instructions','latest artifact','recent messages'].filter((_,i)=>result.includes(sample[i]));
console.log('Raw fields in external LLM Markdown:',exposed);
process.exitCode = exposed.length ? 1 : 0;
