// Generates a self-contained interactive HTML demo using the same tested tools.
import {readFile,writeFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const read=name=>readFile(new URL(name,root),'utf8');
const [html,css,app,core,dataset]=await Promise.all(['public/index.html','public/style.css','public/app.js','src/core.mjs','data/sales_demo.csv'].map(read));
const source=core.replace(/export function /g,'function ').replace("Buffer.byteLength(raw,'utf8')",'new TextEncoder().encode(raw).length');
const bridge=`\nconst localCSV=${JSON.stringify(dataset)};\nasync function fetch(url,options){if(url==='/sample.csv')return new Response(localCSV);try{const payload=JSON.parse(options.body);const result=analyzeCSV(payload.csv,payload.filename);return new Response(JSON.stringify(result),{status:200});}catch(e){return new Response(JSON.stringify({error:e.message}),{status:422});}}\n`;
const script=`<script type="module">\n${source}\n${bridge}\n${app}\n</script>`;
const output=html.replace('<link rel="stylesheet" href="/style.css">',`<style>${css}</style>`).replace('<script type="module" src="/app.js"></script>',()=>script);
await writeFile(new URL('docs/demo.html',root),output);
console.log('Generated docs/demo.html');
