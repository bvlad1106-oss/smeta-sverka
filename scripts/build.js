'use strict';
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
function read(name) {return fs.readFileSync(path.join(root,name),'utf8').replace(/\r\n/g,'\n');}
const examples=['01-plan','02-fact'].map(n=>read('examples/'+n+'.csv'));
const js=['engine','zip','read','export','app'].map(n=>read('src/'+n+'.js')).join('\n');
const code='const EXAMPLES='+JSON.stringify(examples).replace(/</g,'\\u003c')+';\n'+js;
const page=read('src/page.html').replace('/*STYLE*/',()=>read('src/style.css')).replace('/*CODE*/',()=>code);
if(process.argv.includes('--check')){
  if(read('index.html')!==page) throw Error('Run npm run build to update index.html');
}else fs.writeFileSync(path.join(root,'index.html'),page);
console.log('index.html · '+Buffer.byteLength(page)+' bytes');
