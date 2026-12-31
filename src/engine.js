/* Сопоставление смет. В расчётах используются целые числа, без двоичных дробей. */
'use strict';
const Smeta = (() => {
  const scale = 1000000n; // миллионные доли единицы и рубля
  const factor = scale * scale / 100n;
  const labels = {
    all:'Все', changed:'Изменены', added:'Добавлены', removed:'Исключены',
    zero:'Обнулены', same:'Без изменений', check:'Проверить'
  };
  const names = {changed:'Изменено',added:'Добавлено',removed:'Исключено',zero:'Обнулено',same:'Без изменений'};
  const fields = {code:'Шифр',name:'Наименование работ',unit:'Ед. изм.',qty:'Объём',price:'Цена за ед.',sum:'Сумма',section:'Раздел'};
  const clean = v => String(v ?? '').trim().replace(/\s+/g,' ');
  const norm = v => clean(v).toLowerCase().replace(/ё/g,'е').replace(/[‐‑‒–—−]/g,'-');
  function unitKey(v) {
    const s = norm(v).replace(/[\s.]/g,'').replace(/²/g,'2').replace(/³/g,'3').replace(/[m]/g,'м');
    return s.replace(/квм$|м\^2$/,'м2').replace(/кубм$|м\^3$/,'м3').replace(/штук[аи]?$|единиц[аы]?$/,'шт');
  }
  function round(x, d) {
    if (d <= 0n) throw Error('Нулевой делитель');
    return x < 0n ? -round(-x,d) : (x + d/2n) / d;
  }
  function decimal(raw, money = false) {
    let v = clean(raw).replace(/−/g,'-');
    if (money) v = v.replace(/\s*(?:₽|руб(?:ля|лей)?\.?|р\.|RUB)$/iu,'').trim();
    if (/^\(.*\)$/.test(v)) v = '-'+v.slice(1,-1).trim();
    if (v.length>42 || !/^[+-]?(?:(?:\d{1,3}(?: \d{3})+|\d+)(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d{1,2})?$/i.test(v))
      throw Error('ожидается число');
    const [main,e='0'] = v.replace(/ /g,'').replace(',','.').toLowerCase().split('e');
    const [int,frac=''] = main.replace(/^[+-]/,'').split('.');
    const shift = 6 + Number(e) - frac.length;
    const digits = BigInt((int||'0')+frac);
    const div = shift<0 ? 10n**BigInt(-shift) : 1n;
    if (digits % div) throw Error('допустимо до 6 знаков после запятой');
    const value = digits / div * (shift>0 ? 10n**BigInt(shift) : 1n);
    if(value>999999999999n*scale) throw Error('слишком большое значение');
    return main[0]==='-' ? -value : value;
  }
  function exact(n,places=6) {
    const s = (n<0n?-n:n).toString().padStart(places+1,'0');
    const f = places ? s.slice(-places).replace(/0+$/,'') : '';
    return (n<0n?'-':'') + (places?s.slice(0,-places):s) + (f?'.'+f:'');
  }
  function fmt(n,places=6,signed=false) {
    if(n==null) return '—';
    const [i,f] = exact(n,places).split('.');
    return (signed&&n>0n?'+':'')+i.replace('-','−').replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+
        (f?','+(places===2?f.padEnd(2,'0'):f):'');
  }
  const rub = (n,signed=false) => n==null ? '—' : fmt(n,2,signed)+'\u00a0₽';
  const pct = (a,b) => a==null||a<=0n||b==null ? null : round((b-a)*1000n,a);

  // CSV из Excel бывает с точкой с запятой. В кавычках допустимы и разделители, и переносы.
  function csv(text, sep) {
    const s = text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
    if(s.length>8000000) throw Error('Разделите таблицу на файлы до 8 МБ.');
    if(!sep) {
      const match = /^sep=([;\t,|])\n/i.exec(s);
      if(match) return [[],...csv(s.slice(match[0].length),match[1])];
      const lines = s.split('\n',35);
      const score = d => lines.reduce((n,line)=>n+Math.min(5,line.replace(/"(?:[^"]|"")*"/g,'').split(d).length-1),0);
      sep = ['\t',';',',','|'].sort((a,b)=>score(b)-score(a))[0];
    }
    const rows = [];
    let line=[],value='',q=false, count=0;
    for(let i=0;i<=s.length;i++) {
      const ch = s[i];
      if(q) {
        if(ch==='"' && s[i+1]==='"') {value+='"'; i++;}
        else if(ch==='"') q=false;
        else if(ch===undefined) throw Error('Не закрыты кавычки в CSV.');
        else value+=ch;
      } else if(ch==='"' && !value) q=true;
      else if(ch===sep||ch==='\n'||ch===undefined) {
        line.push(value); value='';
        if(line.length>256||++count>260000) throw Error('Слишком много столбцов или ячеек. Оставьте столбцы со сметой.');
        if(ch!==sep){rows.push(line);line=[];}
      } else value+=ch;
    }
    return rows;
  }
  function guess(value){
    const s=norm(value).replace(/[.,₽:()/_-]/g,' ').replace(/\s+/g,' ').trim();
    if(/^(обоснован|шифр|код\b|код($| )|расценка$|артикул|id$)/.test(s)) return 'code';
    if(/^(раздел|глава|этап|объект)/.test(s)) return 'section';
    if(/^(наимен|описание работ|вид работ|работы$|работа$|назван|номенклат)/.test(s)) return 'name';
    if(/^(ед изм|единиц[аы] измер|ед$|изм$|единица$)/.test(s)) return 'unit';
    if(/^(колич|объем|кол во|кол$|qty$|колво)/.test(s)) return 'qty';
    if(/(общая стоимость|сумма|итого|всего|стоимость всего|стоимость работ|^стоимость$|^стоимость руб$)/.test(s)) return 'sum';
    if(/^(цена|стоимость (за |на )?ед|единичная|тариф|расценка за)/.test(s)) return 'price';
    return '';
  }
  function detect(matrix, fixedIndex) {
    let best={score:0,header:0,map:{}};
    const start=fixedIndex??0, end=fixedIndex==null ? Math.min(matrix.length,100) : start+1;
    for(let i=start;i<end;i++){
      const map={};
      (matrix[i]||[]).forEach((x,j)=>{const k=guess(x);if(k && map[k]==null) map[k]=j;});
      const score=Object.keys(map).length+['qty','unit','name'].filter(k=>map[k]!=null).length;
      if(score>best.score||i===start) best={score,header:i,map};
    }
    return best;
  }
  const present = s => !['','-','—','–'].includes(clean(s));
  function parse(matrix,config=detect(matrix)) {
    const {header,map}=config;
    const rows=[],errors=[],skipped=[],notes=[];
    const fail = msg=>({rows,errors:[msg],skipped,notes});
    for(const k of ['name','unit','qty']) if(map[k]==null) return fail('Укажите столбец «'+fields[k]+'».');
    const indexes=Object.values(map).filter(j=>j!=null);
    if(new Set(indexes).size!==indexes.length) return fail('Выберите отдельный столбец для каждого поля.');
    if(matrix.length>30000) return fail('В таблице больше 30 000 строк. Разделите файл по разделам.');
    for(let i=header+1;i<matrix.length;i++) {
      const cells=matrix[i]||[];
      const get=k=>map[k]==null?'':clean(cells[map[k]]);
      const name=get('name'), code=get('code'), unit=get('unit'), section=get('section');
      const qtyS=get('qty'), priceS=get('price'), sumS=get('sum');
      if(![name,code,unit,section,qtyS,priceS,sumS].some(Boolean)) continue;
      const no=i+1;
      const first=norm(cells.find(c=>clean(c)));
      const meta= /^(итого|всего|подытог|в т\. ?ч\.|раздел \d+|ндс|накладные расходы|сметная прибыль)(?:\s|:|$)/;
      if ((guess(name)==='name' && guess(qtyS)==='qty') ||
          ((!unit||!present(qtyS)) && [norm(name),first].some(v=>meta.test(v))) ||
          (!unit && !present(qtyS)&&!present(sumS)&&!present(priceS)&&!code&&name)) {
        skipped.push({no,name:name||first});continue;
      }
      if(!name||!unit||!present(qtyS)) {errors.push('Строка '+no+' — нужны название, единица и объём.');continue;}
      if([code,unit,name,section].some(s=>s.length>2000)){errors.push('Строка '+no+' — слишком длинное текстовое поле.');continue;}
      let field='Объём';
      try {
        const qty=decimal(qtyS);
        field='Цена';
        const price=present(priceS)?decimal(priceS,true):null;
        const calculated=price===null?null:round(qty*price,factor);
        field='Сумма';
        const provided=present(sumS)?round(decimal(sumS,true),10000n):null;
        const sum=provided??calculated;
        if(sum!=null && (sum>999999999999999n || sum< -999999999999999n)) throw Error('слишком большая сумма');
        const flags=[];
        if(provided!=null&&calculated!=null&&provided!==calculated)
          flags.push('Сумма из файла отличается от объёма × цены. Использована сумма из файла.');
        if(qty===0n&&sum) flags.push('При нулевом объёме стоит ненулевая сумма.');
        if(qty<0n||price<0n||sum<0n) flags.push('Отрицательное значение. Проверьте корректировку.');
        if(sum===null && (map.price!=null||map.sum!=null)) flags.push('Нет стоимости позиции.');
        if(flags.length) notes.push('Строка '+no+' — '+flags.join(' '));
        rows.push({no,name,code,unit,section,qty,price,sum,flags});
      } catch(e) {errors.push('Строка '+no+', «'+field+'» — '+e.message+'.');}
    }
    if(!rows.length&&!errors.length) errors.push('Не найдено ни одной позиции. Проверьте строку заголовков.');
    if(rows.length>10000) errors.push('Допускается до 10 000 позиций в одной смете.');
    return {rows,errors,notes,skipped};
  }
  function total(rows) {
    return rows.some(r=>r.sum===null) ? null : rows.reduce((v,r)=>v+r.sum,0n);
  }
  function combine(group){
    if(!group) return null;
    const first=group[0], prices=new Set(group.map(x=>x.price));
    return {...first,items:group,qty:group.reduce((v,r)=>v+r.qty,0n),sum:total(group),
      price:prices.size===1 ? first.price:null,mixed:prices.size>1};
  }
  function compare(a,b,mode='auto') {
    const codeMode=mode!=='name' && a.some(r=>r.code) && b.some(r=>r.code);
    const sectionMode=a.some(r=>r.section)&&b.some(r=>r.section);
    const ids=new Map(), units=new Map(), all=new Map();
    function key(r) {
      const id=JSON.stringify([sectionMode?norm(r.section):'',codeMode&&r.code?'#'+norm(r.code):'~'+norm(r.name)]);
      const unit=unitKey(r.unit);
      const pair=JSON.stringify([id,unit]);
      return {id,unit,pair};
    }
    // Один шифр может обозначать несколько разных работ. Уточняем совпадение названием.
    for(const side of [a,b]) {
      const titles=new Map();
      for(const row of side) {
        const {id,unit,pair}=key(row);
        if(!units.has(id)) units.set(id,new Set());
        units.get(id).add(unit);
        if(!titles.has(pair)) titles.set(pair,new Set());
        titles.get(pair).add(norm(row.name));
        if(titles.get(pair).size>1) ids.set(pair,true);
      }
    }
    for(const [which,rows] of [['a',a],['b',b]]) {
      for(const row of rows) {
        const {id,unit,pair}=key(row);
        const k=JSON.stringify([pair,ids.has(pair)?norm(row.name):'']);
        if(!all.has(k)) all.set(k,{id,unit,pair});
        const entry=all.get(k);
        (entry[which]??=[]).push(row);
      }
    }
    const lines=[];
    for(const e of all.values()) {
      const left=combine(e.a), right=combine(e.b), target=right||left;
      const dq=(right?.qty??0n)-(left?.qty??0n);
      const ds=left?.sum===null||right?.sum===null?null:(right?.sum??0n)-(left?.sum??0n);
      const flags=new Set(),changes=[];
      if(units.get(e.id).size>1) flags.add('Разные единицы по одному ключу. Объёмы разделены без пересчёта.');
      if(ids.has(e.pair)) flags.add('Шифр повторяется у разных работ. Сопоставление уточнено по названию.');
      for(const r of [left,right]) if(r) {
        if(r.items.length>1) flags.add('Одинаковые позиции объединены. Сверьте строки исходных таблиц.');
        if(r.mixed) flags.add('В группе несколько цен за единицу.');
        for(const x of r.items) x.flags.forEach(n=>flags.add(n));
      }
      if(left && right) {
        if(dq) changes.push('объём');
        if(left.price!=null && right.price!=null && left.price!==right.price) changes.push('цена');
        if(ds) changes.push('сумма');
        if(norm(left.name)!==norm(right.name)) {changes.push('название');flags.add('При одном шифре названия различаются.');}
        if(norm(left.code)!==norm(right.code)) {changes.push('шифр');flags.add('У совпавших по названию работ различаются шифры.');}
        if((left.sum===null)!==(right.sum===null)) flags.add('Стоимость указана только с одной стороны.');
      }
      const state=!left?'added':!right?'removed':left.qty!==0n&&right.qty===0n?'zero':changes.length?'changed':'same';
      lines.push({idx:lines.length,left,right,dq,ds,state,changes,flags:[...flags],name:target.name,unit:target.unit,
        code:target.code,section:target.section,search:norm([left?.name,left?.code,right?.name,right?.code,target.section].join(' '))});
    }
    const before=total(a), after=total(b);
    const delta=before==null||after==null?null:after-before;
    const growth=delta===null?null:lines.reduce((v,r)=>v+(r.ds>0n?r.ds:0n),0n);
    const counts={all:lines.length,changed:0,added:0,removed:0,zero:0,same:0,check:0};
    for(const row of lines){counts[row.state]++; if(row.flags.length) counts.check++;}
    const rule=(sectionMode?'раздел, ':'')+(codeMode?'шифр (если пусто — название)':'название')+' и единица измерения';
    return {lines,counts,before,after,delta,growth,drop:delta===null?null:delta-growth,rule,codeMode,sectionMode};
  }
  return {labels,names,fields,clean,norm,unitKey,decimal,exact,round,fmt,rub,pct,csv,guess,detect,parse,total,compare};
})();
if(typeof module!=='undefined') module.exports=Smeta;
