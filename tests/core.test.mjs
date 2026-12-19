import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {analyzeCSV,parseCSV} from '../src/core.mjs';
import {createServer} from '../server.mjs';

test('sample data: expected shape, missing values and duplicate',async()=>{
  const data=analyzeCSV(await readFile(new URL('../data/sales_demo.csv',import.meta.url),'utf8'));
  assert.deepEqual(data.summary,{rows:32,columns:6,numeric:4,missing:2,duplicates:1,quality:98.96});
  assert.ok(data.correlations.length>=1);assert.ok(data.statistics.find(x=>x.name==='Revenue').outliers>=1);
  assert.equal(data.preview.rows.length,8);assert.equal(data.workflow.at(-1),'Rapport');
  for(const d of data.distributions)assert.equal(d.bins.reduce((s,b)=>s+b.value,0),data.statistics.find(x=>x.name===d.name).count);
});
test('quoted fields and semicolon separators',()=>{const d=parseCSV('name;value\r\n"Paris; centre";10\r\n"quoted ""label""";20');assert.deepEqual(d.rows,[['Paris; centre','10'],['quoted "label"','20']]);});
test('quoted comma, multiline, UTF-8 BOM',()=>{const d=parseCSV('\uFEFFname,value\n"a,b\nc",1\nfoo,2');assert.deepEqual(d.rows,[['a,b\nc','1'],['foo','2']]);});
test('distribution, mean, median, standard deviation and Pearson',()=>{const d=analyzeCSV('x,y\n1,2\n2,4\n3,6\n4,8');const x=d.statistics[0];assert.equal(x.mean,2.5);assert.equal(x.median,2.5);assert.equal(x.std,1.29);assert.equal(d.correlations[0].r,1);assert.equal(d.correlations[0].n,4);});
test('categorical route only',()=>{const d=analyzeCSV('city,channel\nTunis,Online\nSousse,Retail\nTunis,Online');assert.ok(d.workflow.includes('Analyse catégorielle'));assert.deepEqual(d.statistics,[]);assert.equal(d.categoryStats[0].counts[0].label,'Tunis');assert.equal(d.summary.duplicates,1);});
test('missing values pairwise and constant numeric column',()=>{const d=analyzeCSV('x,y,z\n1,2,4\n2,,4\n3,6,4\n4,8,4');assert.equal(d.summary.missing,1);assert.equal(d.correlations.length,1);assert.equal(d.correlations[0].n,3);assert.equal(d.statistics.find(x=>x.name==='z').std,0);});
test('single observation and single-column CSV',()=>{const d=analyzeCSV('value\n42');assert.equal(d.summary.rows,1);assert.equal(d.statistics[0].std,0);assert.equal(d.distributions[0].bins[0].value,1);});
test('reject empty, malformed, duplicate header, invalid quotes, oversized',()=>{for(const value of ['', 'a,b\n1', 'a,a\n1,2', 'a,b\n"hello,2', 'x\n'+'a'.repeat(2_000_000)])assert.throws(()=>parseCSV(value));});
test('server and API integration',async(t)=>{
  const server=createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url=`http://127.0.0.1:${server.address().port}`;
  const health=await fetch(url+'/api/health');assert.equal(health.status,200);assert.equal((await health.json()).engine,'node');
  const home=await fetch(url);assert.equal(home.status,200);assert.match(await home.text(),/DataPilot AI/);
  const sample=await fetch(url+'/sample.csv');assert.equal(sample.status,200);assert.match(await sample.text(),/Region,Channel/);
  const ok=await fetch(url+'/api/analyze',{method:'POST',body:JSON.stringify({csv:'x,y\n1,2\n2,4\n3,6',filename:'test.csv'})});assert.equal(ok.status,200);assert.equal((await ok.json()).correlations[0].r,1);
  const fail=await fetch(url+'/api/analyze',{method:'POST',body:JSON.stringify({csv:'x,y'})});assert.equal(fail.status,422);
  const bad=await fetch(url+'/api/analyze',{method:'POST',body:'not json'});assert.equal(bad.status,400);
  assert.equal((await fetch(url+'/nonexistent')).status,404);
});
