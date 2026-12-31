/* Выгрузка отчёта. Произвольный пользовательский текст записывается только как inlineStr. */
'use strict';
const Report = (() => {
  const N='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const R='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const head='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const xml=s=>String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').slice(0,32000)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const styles=()=>{
    const colors=['172B40','FFFFFF','2D6177','196047','AE3C2E','64748B'];
    const fills=['1B3145','E8EFF5','E8F6F0','FCEEE8','F2F6F9'];
    // формат, шрифт, фон, перенос
    const formats=[[0,0,0,1],[0,1,2,1],[0,2,3,1],[164,0,0,0],[165,0,0,0],[165,3,4,0],[165,4,5,0],[165,2,3,0],[0,5,6,1],[164,2,3,0]];
    return head+'<styleSheet xmlns="'+N+'"><numFmts count="2">'+
      '<numFmt numFmtId="164" formatCode="#,##0.######;[Red](#,##0.######);0"/>'+
      '<numFmt numFmtId="165" formatCode="#,##0.00;[Red](#,##0.00);0.00"/></numFmts>'+
      '<fonts count="'+colors.length+'">'+colors.map((c,i)=>'<font>'+(i>0&&i!==5?'<b/>':'')+'<sz val="10"/><color rgb="FF'+c+'"/><name val="Calibri"/></font>').join('')+'</fonts>'+
      '<fills count="'+(fills.length+2)+'"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+
      fills.map(c=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+c+'"/><bgColor indexed="64"/></patternFill></fill>').join('')+'</fills>'+
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'+
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
      '<cellXfs count="'+formats.length+'">'+formats.map(([num,font,fill,wrap])=>'<xf numFmtId="'+num+'" fontId="'+font+'" fillId="'+fill+'" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="'+wrap+'"/></xf>').join('')+
      '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  };
  const cell=(value,style=0,formula='')=>({value,style,formula});
  const number=(v,d=6,style=d===2?4:3,f='')=>v==null?cell(null,style):cell({n:Smeta.exact(v,d)},style,f);
  const delta=(v,f)=>number(v,2,v>0n?5:v<0n?6:4,f);
  function sheet(widths,rows,frozen=0,filter=false){
    const rowXml=rows.map((entry,i)=>{
      const [height,...cells]=entry;
      return '<row r="'+(i+1)+'" ht="'+height+'" customHeight="1">'+cells.map((c,j)=>{
        if(c==null)return '';
        if(typeof c==='string')c=cell(c);
        const attr=' r="'+Reader.column(j)+(i+1)+'" s="'+c.style+'"';
        if(c.value==null) return '<c'+attr+'/>';
        if(c.value.n!=null) return '<c'+attr+'>'+(c.formula?'<f>'+xml(c.formula)+'</f>':'')+'<v>'+c.value.n+'</v></c>';
        return '<c'+attr+' t="inlineStr"><is><t xml:space="preserve">'+xml(c.value)+'</t></is></c>';
      }).join('')+'</row>';
    }).join('');
    return head+'<worksheet xmlns="'+N+'"><sheetViews><sheetView workbookViewId="0" showGridLines="0">'+
      (frozen?'<pane ySplit="'+frozen+'" topLeftCell="A'+(frozen+1)+'" activePane="bottomLeft" state="frozen"/>':'')+
      '</sheetView></sheetViews><cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+
      '</cols><sheetData>'+rowXml+'</sheetData>'+(filter?'<autoFilter ref="A'+frozen+':'+Reader.column(widths.length-1)+rows.length+'"/>':'')+
      '<pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
  }
  function workbook(sheets) {
    const files={}, entries=Object.entries(sheets), mime='application/vnd.openxmlformats-officedocument.spreadsheetml.';
    const rel=(id,kind,to)=>'<Relationship Id="rId'+id+'" Type="'+R+'/'+kind+'" Target="'+to+'"/>';
    const rels=s=>head+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+s+'</Relationships>';
    const part=(path,kind)=>'<Override PartName="/'+path+'.xml" ContentType="'+mime+kind+'+xml"/>';
    files['[Content_Types].xml']=head+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+
      part('xl/workbook','sheet.main')+part('xl/styles','styles')+entries.map((_,i)=>part('xl/worksheets/sheet'+(i+1),'worksheet')).join('')+'</Types>';
    files['_rels/.rels']=rels(rel(1,'officeDocument','xl/workbook.xml'));
    files['xl/workbook.xml']=head+'<workbook xmlns="'+N+'" xmlns:r="'+R+'"><sheets>'+entries.map(([key],i)=>'<sheet name="'+xml(key)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>';
    files['xl/_rels/workbook.xml.rels']=rels(entries.map((_,i)=>rel(i+1,'worksheet','worksheets/sheet'+(i+1)+'.xml')).join('')+rel(entries.length+1,'styles','styles.xml'));
    files['xl/styles.xml']=styles();
    entries.forEach(([,data],i)=>{files['xl/worksheets/sheet'+(i+1)+'.xml']=data;});
    return Zip.pack(files);
  }
  const header=keys=>[32,...keys.map(k=>cell(k,1))];
  function raw(data,template=false) {
    const rows=[header(['Шифр','Наименование работ','Ед. изм.','Объём','Цена за ед., руб.',...(template?[]:['Сумма, руб.']),'Раздел',...(template?[]:['Строка файла','Проверить'])])];
    for(const x of data) rows.push([Math.min(190,Math.max(32,16*Math.ceil(x.name.length/44),x.flags.length*40)),
      x.code,x.name,x.unit,number(x.qty),number(x.price,6,x.price!=null&&x.price%10000n?3:4),
      ...(template?[]:[number(x.sum,2)]),x.section,...(template?[]:[String(x.no),x.flags.join(' ')])]);
    return sheet(template?[20,54,13,16,20,22]:[20,54,13,16,20,20,22,14,55],rows,1,true);
  }
  function example(a,b) {return workbook({'Исходная':raw(a.rows,true),'Исполнительная':raw(b.rows,true)});}
  const sources=d=>d?d.items.map(x=>x.no).join(', '):'';
  function exportDiff(a,b,comp) {
    const rows=[header(['Статус','Раздел','Шифр','Наименование работ','Ед. изм.','Объём до','Объём после','Разница объёма','Цена до, ₽','Цена после, ₽','Было, ₽','Стало, ₽','Разница, ₽','Строки до','Строки после','Примечание'])];
    comp.lines.forEach(({left:l,right:r,state,name,section,unit,code,flags,dq,ds,changes},i)=>{
      const j=i+2, before=l?.sum,after=r?.sum;
      const note=[...flags];
      if(l&&r&&l.name!==r.name) note.push('Раньше — '+l.name);
      if(l&&r&&l.code!==r.code) note.push('Шифр до — '+l.code);
      if(changes.length)note.push('Изменения — '+changes.join(', ')+'.');
      const info=note.join(' ');
      rows.push([Math.min(235,Math.max(34,16*Math.ceil(info.length/43),16*Math.ceil(name.length/41))),
        cell(Smeta.names[state],2),section,code,name,unit,number(l?.qty),number(r?.qty),number(dq,6,9,'ROUND(G'+j+'-F'+j+',6)'),
        number(l?.price),number(r?.price),number(before,2),number(after,2),delta(ds,'ROUND(L'+j+'-K'+j+',2)'),sources(l),sources(r),info]);
    });
    const last=rows.length;
    const sum=(c,v)=>number(v,2,7,'ROUND(SUM(\'Изменения\'!'+c+'2:'+c+last+'),2)');
    const brief=[header(['СметаСверка','Показатель','Источник и пояснения']),
      [34,'Исходная смета',sum('K',comp.before),a.title],[34,'Исполнительная смета',sum('L',comp.after),b.title],
      [28,cell('Изменение, ₽',2),delta(comp.delta,'ROUND(B3-B2,2)'),'Исполнительная минус исходная'],
      [28,'Рост, ₽',number(comp.growth,2,4,'SUMIF(\'Изменения\'!M2:M'+last+',">0")'),'Положительные изменения по позициям'],
      [28,'Снижение, ₽',number(comp.drop,2,4,'SUMIF(\'Изменения\'!M2:M'+last+',"<0")'),'Отрицательные изменения по позициям'],
      [32,cell('Сопоставление',2),'',comp.rule],
      ...Object.entries(comp.counts).map(([k,n])=>[24,Smeta.labels[k],cell({n:String(n)}),k==='check'?'Позиции с замечаниями также входят в другие группы.':'']),
      [40,'Примечание','',comp.delta===null?'При неполной стоимости общие изменения не вычисляются. Пустая ячейка означает отсутствие данных.':'Сумма из файла имеет приоритет. Если её нет, стоимость каждой строки округляется до копеек.'],
      [40,'Область отчёта','', 'Все принятые позиции независимо от фильтра. Сводные строки и начисления вне позиций в расчёт не входят.'],
      [36,'Пропущенные строки','', 'Исходная — '+(a.skipped||[]).map(x=>x.no).join(', ')+' / Исполнительная — '+(b.skipped||[]).map(x=>x.no).join(', ')]];
    return workbook({
      'Сводка':sheet([30,23,70],brief,1),
      'Изменения':sheet([20,20,21,50,12,16,16,16,18,18,19,19,19,14,14,54],rows,1,true),
      'Исходная':raw(a.rows),'Исполнительная':raw(b.rows)
    });
  }
  return {example,exportDiff};
})();
