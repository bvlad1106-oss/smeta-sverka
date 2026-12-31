/* Чтение табличной части XLSX. Формулы не выполняются, используется результат последнего сохранения. */
'use strict';
const Reader = (() => {
  function parseXml(s) {
    if(/<!DOCTYPE|<!ENTITY/i.test(s)) throw Error('Некорректная структура XML в XLSX.');
    const doc=new DOMParser().parseFromString(s,'application/xml');
    if(doc.getElementsByTagNameNS('*','parsererror').length) throw Error('Повреждён XML в книге Excel.');
    return doc;
  }
  const tags=(node,name)=>node.getElementsByTagNameNS('*',name);
  const rich=node=>Array.from(tags(node,'t')).filter(x=>x.parentNode.localName!=='rPh').map(x=>x.textContent).join('');
  function column(n){
    let s='';
    for(n++;n>0;n=Math.floor((n-1)/26)) s=String.fromCharCode(65+(n-1)%26)+s;
    return s;
  }
  function sheet(doc,strings){
    const data=tags(doc,'sheetData')[0];
    const rows=[];
    if(!data) return rows;
    let count=0;
    for(const row of Array.from(tags(data,'row'))){
      const no=Number(row.getAttribute('r')||rows.length+1), values=[];
      if(!Number.isInteger(no)||no<=0||no>30000) throw Error('Оставьте не более 30 000 строк на листе.');
      for(const cell of Array.from(tags(row,'c'))){
        if(++count>260000) throw Error('На листе больше 260 000 ячеек. Удалите пустые столбцы.');
        const kind=cell.getAttribute('t'), pos=cell.getAttribute('r')||'';
        const ref=pos.match(/^[A-Z]+/i)?.[0].toUpperCase();
        const j=ref?[...ref].reduce((v,c)=>v*26+c.charCodeAt(0)-64,0)-1:values.length;
        const val=tags(cell,'v')[0]?.textContent;
        let s=val??'';
        if(kind==='inlineStr') s=rich(cell);
        else if(kind==='s') s=strings[Number(val)]??'';
        else if(kind==='e') s='Ошибка Excel '+s;
        else if((val==null||val==='')&&tags(cell,'f').length) s='Формула без результата';
        if(!s) continue;
        if(j>=256) throw Error('На листе больше 256 столбцов с данными.');
        values[j]=s;
      }
      if(values.length) rows[no-1]=values;
    }
    return rows;
  }
  async function excel(input) {
    const zip=Zip.open(input);
    const book=parseXml(await zip.read('xl/workbook.xml'));
    const rels=parseXml(await zip.read('xl/_rels/workbook.xml.rels'));
    const paths=new Map();
    for(const rel of Array.from(tags(rels,'Relationship'))){
      if(rel.getAttribute('TargetMode')==='External') continue;
      const path=rel.getAttribute('Target')||'';
      paths.set(rel.getAttribute('Id'),path.startsWith('/')?path.slice(1):'xl/'+path.replace(/^\.\//,''));
    }
    const sheets=[];
    for(const item of Array.from(tags(book,'sheet'))) {
      const id=item.getAttribute('r:id')||Array.from(item.attributes).find(a=>a.localName==='id')?.value;
      const target=paths.get(id);
      if(target?.startsWith('xl/worksheets/')&&zip.has(target))
        sheets.push({name:item.getAttribute('name'),target});
    }
    if(!sheets.length) throw Error('Не нашёл листов с данными. Попробуйте сохранить их как CSV.');
    const strings=zip.has('xl/sharedStrings.xml') ?
      Array.from(tags(parseXml(await zip.read('xl/sharedStrings.xml')),'si'),rich) : [];
    return {names:sheets.map(x=>x.name),load:async i=>sheet(parseXml(await zip.read(sheets[i].target)),strings)};
  }
  function text(data) {
    if(data.slice(0,2000).includes('\0')) throw Error('Сохраните таблицу в UTF-8 или вставьте скопированные строки.');
    return {names:['Таблица'],load:async()=>Smeta.csv(data)};
  }
  async function read(file){
    if(file.size>12*1024*1024) throw Error('Файл больше 12 МБ. Разделите его или скопируйте нужные строки.');
    if(/\.xls$/i.test(file.name)) throw Error('Сохраните старый XLS как XLSX или скопируйте строки из Excel.');
    if(!/\.(xlsx|csv|tsv|txt)$/i.test(file.name)) throw Error('Поддерживаются XLSX, CSV, TSV и строки из Excel.');
    const data=await file.arrayBuffer();
    if(/\.xlsx$/i.test(file.name)) return excel(data);
    let s;
    try{s=new TextDecoder('utf-8',{fatal:true}).decode(data);}
    catch{s=new TextDecoder('windows-1251').decode(data);}
    return text(s);
  }
  return {excel,text,read,column};
})();
