// Offline demo engine. No external AI or network requests are required.
const missing = v => v == null || /^(?:\s*|na|n\/a|null|nan)$/i.test(String(v).trim());
const num = v => !missing(v) && /^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(String(v).trim()) && Number.isFinite(Number(v));
const round = (v, d=2) => Number(v.toFixed(d));
const mean = a => a.reduce((s,x)=>s+x,0)/a.length;
const quantile = (a,p) => { const s=[...a].sort((x,y)=>x-y), i=(s.length-1)*p, l=Math.floor(i); return s[l]+(s[Math.min(l+1,s.length-1)]-s[l])*(i-l); };

function splitCSV(input, delimiter) {
  const records=[]; let row=[], field='', quoted=false, closed=false;
  const endCell=()=>{row.push(field.trim());field='';closed=false;};
  const endRow=()=>{endCell(); if(row.some(v=>v!=='')) records.push(row);row=[];};
  for(let i=0;i<input.length;i++){
    const ch=input[i];
    if(quoted){if(ch==='"'){if(input[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=ch;continue;}
    if(ch==='"' && field.trim()==='' && !closed){field='';quoted=true;continue;}
    if(ch===delimiter){endCell();continue;}
    if(ch==='\r'||ch==='\n'){if(ch==='\r'&&input[i+1]==='\n')i++;endRow();continue;}
    if(closed && !/\s/.test(ch))throw new Error('CSV invalide : caractères après un champ cité.');
    field+=ch;
  }
  if(quoted)throw new Error('CSV invalide : guillemet non fermé.');
  if(row.length||field.length||closed)endRow();
  return records;
}

export function parseCSV(raw) {
  if(typeof raw!=='string'||!raw.trim())throw new Error('Le fichier CSV est vide.');
  if(Buffer.byteLength(raw,'utf8')>2_000_000)throw new Error('Taille maximale : 2 Mo.');
  raw=raw.replace(/^\uFEFF/,'');
  const candidates=[',',';','\t'].flatMap(d=>{try{return [{d,records:splitCSV(raw,d)}];}catch{return [];}});
  if(!candidates.length)throw new Error('CSV invalide : vérifiez les guillemets et le séparateur.');
  // Prefer a delimiter with the widest header and consistent row sizes.
  candidates.sort((a,b)=>{
    const score=x=>{const n=x.records[0]?.length||0; return n>1 ? n*100 + x.records.filter(r=>r.length===n).length/Math.max(1,x.records.length) : 0;};
    return score(b)-score(a);
  });
  const records=candidates[0].records;
  if(records.length<2)throw new Error('Le CSV doit contenir un en-tête et au moins une ligne.');
  const [header,...rows]=records;
  if(header.length>80||rows.length>25000)throw new Error('Limite : 80 colonnes et 25 000 lignes.');
  if(header.some(v=>!v)||new Set(header).size!==header.length)throw new Error('Les noms de colonnes doivent être non vides et uniques.');
  if(rows.some(r=>r.length!==header.length))throw new Error('Certaines lignes ont un nombre de champs différent de l’en-tête.');
  return {header,rows,delimiter:candidates[0].d};
}

export function profile({header,rows}) {
  let totalMissing=0;
  const columns=header.map((name,i)=>{
    const values=rows.map(row=>row[i]), valid=values.filter(v=>!missing(v));
    const absent=values.length-valid.length;totalMissing+=absent;
    const numeric=valid.length>0&&valid.every(num);
    return {name,type:numeric?'numeric':'categorical',missing:absent,unique:new Set(valid).size,values:numeric?valid.map(Number):valid};
  });
  const duplicates=rows.length-new Set(rows.map(r=>JSON.stringify(r))).size;
  return {columns,totalMissing,duplicates,quality:round(100*(1-totalMissing/(rows.length*header.length)))};
}

function pearson(pairs){
  if(pairs.length<3)return null;
  const x=pairs.map(p=>p[0]),y=pairs.map(p=>p[1]),mx=mean(x),my=mean(y);
  const dx=x.map(v=>v-mx),dy=y.map(v=>v-my);
  const den=Math.sqrt(dx.reduce((s,v)=>s+v*v,0)*dy.reduce((s,v)=>s+v*v,0));
  return den?round(dx.reduce((s,v,i)=>s+v*dy[i],0)/den,3):null;
}

export function analyzeCSV(raw, filename='dataset.csv') {
  const data=parseCSV(raw), p=profile(data), {header,rows}=data;
  const numeric=p.columns.filter(c=>c.type==='numeric');
  const categorical=p.columns.filter(c=>c.type==='categorical');
  const statistics=numeric.map(c=>{
    const a=c.values,q1=quantile(a,.25),q3=quantile(a,.75),iqr=q3-q1,m=mean(a);
    return {name:c.name,count:a.length,mean:round(m),median:round(quantile(a,.5)),min:Math.min(...a),max:Math.max(...a),std:a.length>1?round(Math.sqrt(a.reduce((s,v)=>s+(v-m)**2,0)/(a.length-1))):0,outliers:a.filter(v=>v<q1-1.5*iqr||v>q3+1.5*iqr).length};
  });
  const categoryStats=categorical.map(c=>{
    const counts=new Map();for(const v of c.values)counts.set(v,(counts.get(v)||0)+1);
    return {name:c.name,counts:[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,10).map(([label,value])=>({label,value}))};
  });
  const correlations=[];
  for(let i=0;i<numeric.length;i++)for(let j=i+1;j<numeric.length;j++){
    const a=header.indexOf(numeric[i].name),b=header.indexOf(numeric[j].name);
    const pairs=rows.filter(r=>num(r[a])&&num(r[b])).map(r=>[Number(r[a]),Number(r[b])]);
    const r=pearson(pairs);if(r!==null)correlations.push({x:numeric[i].name,y:numeric[j].name,r,n:pairs.length,points:pairs.slice(0,300)});
  }
  correlations.sort((a,b)=>Math.abs(b.r)-Math.abs(a.r));
  const distributions=numeric.map(c=>{
    const min=Math.min(...c.values),max=Math.max(...c.values),size=max===min?1:(max-min)/8;
    const bins=Array.from({length:max===min?1:8},(_,i)=>({label:max===min?String(min):`${round(min+i*size,1)}–${round(min+(i+1)*size,1)}`,value:0}));
    for(const v of c.values)bins[Math.min(bins.length-1,Math.floor((v-min)/size))].value++;
    return {name:c.name,bins};
  });
  const insights=[{title:'Qualité des données',text:p.totalMissing?`${p.totalMissing} cellule(s) manquante(s). Vérifiez les colonnes concernées avant toute modélisation.`:'Aucune valeur manquante détectée.'},
    {title:'Doublons',text:p.duplicates?`${p.duplicates} ligne(s) identique(s) supplémentaire(s). Vérifiez leur légitimité avant suppression.`:'Aucune ligne dupliquée détectée.'}];
  if(statistics.length){const s=[...statistics].sort((a,b)=>b.outliers-a.outliers)[0];insights.push({title:'Valeurs atypiques',text:s.outliers?`${s.name} présente ${s.outliers} valeur(s) atypique(s) selon la règle IQR (1,5 × IQR).`:'Aucune valeur atypique détectée selon la règle IQR.'});}
  if(correlations.length){const c=correlations[0];insights.push({title:'Relation statistique',text:`La relation linéaire la plus marquée : ${c.x} / ${c.y} (r = ${c.r}, n = ${c.n}). Une corrélation ne prouve pas une causalité.`});}
  if(categoryStats[0]?.counts[0]){const c=categoryStats[0];insights.push({title:'Catégorie dominante',text:`${c.counts[0].label} apparaît ${c.counts[0].value} fois dans ${c.name} (valeurs non manquantes).`});}
  if(!numeric.length)insights.push({title:'Analyse catégorielle',text:'Aucune colonne numérique : le parcours privilégie la fréquence des catégories et la qualité.'});
  return {filename,engine:'node-offline',summary:{rows:rows.length,columns:header.length,numeric:numeric.length,missing:p.totalMissing,duplicates:p.duplicates,quality:p.quality},columns:p.columns.map(({values,...c})=>c),statistics,categoryStats,distributions,correlations:correlations.slice(0,12),insights,preview:{header,rows:rows.slice(0,8)},workflow:['Ingestion','Profilage',numeric.length?'Analyse numérique':'Analyse catégorielle',correlations.length?'Corrélations':'Visualisation','Rapport']};
}
