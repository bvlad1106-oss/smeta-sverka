'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const test=require('node:test');
const Smeta=require('../src/engine.js');
const Zip=require('../src/zip.js');
const src=f=>fs.readFileSync(path.join(__dirname,'../src/'+f+'.js'),'utf8');
const {Report,Reader}=vm.runInNewContext(src('read')+'\n'+src('export')+'\n;({Report,Reader})',{Smeta,Zip});
const parse=s=>({...Smeta.parse(Smeta.csv('Код;Наименование;Ед.;Объём;Цена\n'+s)),title:'Тест'});

test('Перевод индексов в адреса Excel',()=>{
  assert.deepEqual([0,25,26,51,255].map(Reader.column),['A','Z','AA','AZ','IV']);
});
test('Четыре листа, явное хранение текста и кэш разницы',async()=>{
  const a=parse('01;=1+2 & <проверка>;шт.;1;1,15');
  const b=parse('01;=1+2 & <проверка>;шт.;2;1,15');
  const zip=Zip.open(await Report.exportDiff(a,b,Smeta.compare(a.rows,b.rows)).arrayBuffer());
  assert.equal((await zip.read('xl/workbook.xml')).match(/<sheet /g).length,4);
  const x=await zip.read('xl/worksheets/sheet2.xml');
  assert.match(x,/<t xml:space="preserve">=1\+2 &amp; &lt;проверка&gt;<\/t>/);
  assert.match(x,/<f>ROUND\(L2-K2,2\)<\/f><v>1.15<\/v>/);
  assert.ok(!x.includes('<f>=1+2'));
});
test('ZIP проверяет целостность и не читает повреждённые записи',async()=>{
  const data=await Zip.pack({'a':'data'}).arrayBuffer();
  const bytes=new Uint8Array(data); bytes[31]^=1;
  await assert.rejects(Zip.open(data).read('a'));
  assert.throws(()=>Zip.open(new ArrayBuffer(10)));
});
test('Нет цены — нет вводящего в заблуждение итога',async()=>{
  const a=parse('01;Мойка;шт.;1;50'), b=parse('01;Мойка;шт.;3;');
  const zip=Zip.open(await Report.exportDiff(a,b,Smeta.compare(a.rows,b.rows)).arrayBuffer());
  const s=await zip.read('xl/worksheets/sheet1.xml');
  assert.ok(s.includes('<c r="B4" s="4"/>'));
  assert.ok(!s.includes('ROUND(B3-B2,2)'));
});
