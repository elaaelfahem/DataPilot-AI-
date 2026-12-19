import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { analyzeCSV } from './src/core.mjs';

const root=new URL('./',import.meta.url);
const engine=process.env.DATAPILOT_ENGINE||'node';
const files={'/':['public/index.html','text/html; charset=utf-8'],'/style.css':['public/style.css','text/css; charset=utf-8'],'/app.js':['public/app.js','text/javascript; charset=utf-8'],'/sample.csv':['data/sales_demo.csv','text/csv; charset=utf-8']};
export async function pythonAnalyze(csv,filename){
  return new Promise((resolve,reject)=>{
    const child=spawn(process.env.PYTHON_BIN||'python',[fileURLToPath(new URL('src/agent.py',root))],{stdio:['pipe','pipe','pipe'],windowsHide:true});
    let out='',err='';const timer=setTimeout(()=>{child.kill();reject(new Error('Délai maximal du moteur Python dépassé.'));},30000);
    child.on('error',e=>{clearTimeout(timer);reject(new Error(`Moteur Python inaccessible : ${e.message}`));});
    child.stdin.on('error',()=>{});
    child.stdout.on('data',d=>out+=d);child.stderr.on('data',d=>err+=d);
    child.on('close',code=>{clearTimeout(timer);try{const result=JSON.parse(out);if(code||result.error)reject(new Error(result.error||'Erreur du moteur Python.'));else resolve(result);}catch{reject(new Error('Moteur Python indisponible. Vérifiez requirements.txt. '+err.slice(0,400)));}});
    child.stdin.end(JSON.stringify({csv,filename}));
  });
}
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
export function createServer(){return http.createServer(async(req,res)=>{
  try{
    if(req.method==='GET'&&req.url==='/api/health')return json(res,200,{status:'ok',engine});
    if(req.method==='POST'&&req.url==='/api/analyze'){
      const parts=[];let length=0;
      for await(const chunk of req){length+=chunk.length;if(length>2_200_000)return json(res,413,{error:'Fichier trop volumineux.'});parts.push(chunk);}
      let body;try{body=JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{return json(res,400,{error:'JSON invalide.'});}
      try{
        const name=typeof body.filename==='string'?body.filename.slice(0,160):'dataset.csv';
        const result=engine==='python'?await pythonAnalyze(body.csv,name):analyzeCSV(body.csv,name);
        return json(res,200,result);
      }catch(e){return json(res,422,{error:e.message});}
    }
    if(req.method==='GET'&&files[req.url]){const [path,type]=files[req.url];res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});return res.end(await readFile(new URL(path,root)));}
    json(res,404,{error:'Route introuvable.'});
  }catch(e){if(!res.headersSent)json(res,500,{error:'Erreur interne.'});else res.end();}
});}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(!['node','python'].includes(engine))throw new Error('DATAPILOT_ENGINE doit être node ou python.');
  createServer().listen(Number(process.env.PORT||3000),'127.0.0.1',()=>console.log(`DataPilot AI | http://127.0.0.1:${process.env.PORT||3000} | moteur ${engine}`));
}
