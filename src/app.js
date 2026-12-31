/* Представление. Данные не покидают вкладку и не сохраняются после перезагрузки. */
'use strict';
(() => {
  const {labels,names,fields,clean,norm,fmt,rub,total,compare,parse,csv,detect,pct}=Smeta;
  const $=id=>document.getElementById(id);
  const esc=x=>String(x??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  const icon=id=>'<svg aria-hidden="true"><use href="#i-'+id+'"/></svg>';
  const badge=s=>'<span class="badge '+s+'">'+names[s]+'</span>';
  const sign=v=>v>0n?'positive':v<0n?'negative':'neutral';
  const examples=EXAMPLES.map((s,i)=>({...parse(csv(s)),title:['Кровля · План','Кровля · Факт'][i]}));
  const titles=['Исходная смета','Исполнительная смета'];
  const count=n=>n+' '+(n%100>=11&&n%100<=14?'позиций':n%10===1?'позиция':[2,3,4].includes(n%10)?'позиции':'позиций');
  const dialog=$('modal');
  let sources=examples.slice(), example=true, mode='auto', result;
  let filter='all',sort='original', asc=true, page=0,limit=40, maxDelta=1n;
  let toastTimer, session=0;
  function show(title,html,wide=false){
    session++;
    $('modal-heading').textContent=title;
    $('content').innerHTML=html;
    dialog.classList.toggle('wide',wide);
    if(!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
  }
  $('close').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{session++;$('content').replaceChildren();});
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) dialog.close();
  });
  function toast(text){
    clearTimeout(toastTimer); $('toast').textContent=text;$('toast').hidden=false;
    toastTimer=setTimeout(()=>$('toast').hidden=true,3750);
  }
  function save(blob,name){
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);link.download=name;
    document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  }
  function downloadExample(){save(Report.example(...examples),'СметаСверка_пример.xlsx');}
  $('template').onclick=downloadExample;
  $('export').onclick=()=>{
    try{save(Report.exportDiff(...sources,result),'СметаСверка_отчёт.xlsx');toast('Отчёт собран по всем позициям. Фильтры относятся только к экрану.');}
    catch(e){toast('Не удалось создать отчёт. '+e.message);}
  };
  function amount(v,signed=false) {
    const s=rub(v,signed);
    return '<span class="amount '+(s.length>17?'long':s.length>12?'smaller':'')+'">'+s+'</span>';
  }
  function refresh(reset=true){
    if(reset){filter='all';$('query').value='';page=0;sort='original';asc=true;}
    result=compare(sources[0].rows,sources[1].rows,mode);
    const {before,after,delta,growth,drop,counts,lines}=result;
    maxDelta=lines.reduce((m,r)=>{const a=r.ds<0n?-r.ds:r.ds;return a>m?a:m;},1n);
    $('subtitle').innerHTML=example?'<span class="tag">'+icon('layers')+'Пример</span> Ремонт кровли':
      '<span>По всем строкам двух таблиц</span>';
    sources.forEach((s,i)=>{
      const v=i?after:before;
      const title=example?count(s.rows.length)+'<span class="demo-file"> · '+esc(s.title)+'</span>':esc(count(s.rows.length)+' · '+s.title);
      $(!i?'a':'b').innerHTML='<div class="summary-label">'+icon(i?'grid':'file')+'<span>'+titles[i].replace(' смета','<span class="extra-title"> смета</span>')+'</span>'+'</div>'+
        '<div class="amount-line">'+(v==null?'<span class="amount smaller">'+count(s.rows.length)+'</span>':amount(v))+'</div>'+
        '<button class="file-line" id="replace'+i+'" title="Заменить · '+esc(s.title)+'" aria-label="Заменить таблицу «'+titles[i]+'»"><span>'+(v==null?esc(s.title):title)+'</span>'+icon('edit')+'</button>';
      $('replace'+i).onclick=()=>begin(i);
    });
    const pc=pct(before,after);
    $('overall').innerHTML=delta===null?
      '<div class="summary-label">Расхождения в позициях</div><div class="amount-line"><span class="amount">'+(counts.all-counts.same)+' из '+counts.all+'</span></div><div class="share">Стоимость указана не везде</div>':
      '<div class="summary-label">Изменение стоимости</div><div class="amount-line">'+amount(delta,true)+
      (pc==null?'':'<span class="percent '+(pc<0n?'minus':'')+'">'+fmt(pc,1,true)+' %</span>')+
      '</div><div class="share"><span class="gain">'+rub(growth,true)+'</span><i></i><span class="loss">'+rub(drop,true)+'</span></div>';
    const warnings=[];
    if(delta==null) warnings.push('В части строк нет цены или суммы. Общую разницу в рублях посчитать нельзя.');
    if(counts.check) warnings.push('Стоит проверить '+count(counts.check)+'.');
    if(sources.some(s=>s.rows.some(r=>r.section))&&!result.sectionMode) warnings.push('Разделы указаны только в одной смете, поэтому они не учитываются.');
    if(mode==='auto'&&!result.codeMode) warnings.push('В одной или обеих таблицах нет шифров. Совпадения найдены по названию и единице.');
    if(counts.added+counts.removed===counts.all)warnings.push('Совпадений нет. Сверьте шифры, названия, разделы и единицы.');
    $('warning').hidden=!warnings.length;
    $('warning').innerHTML=warnings.join(' ')+(counts.check?'<button class="text-btn" id="review">Показать</button>':'');
    if($('review'))$('review').onclick=()=>chooseFilter('check');
    if(!counts[filter])filter='all';
    $('filters').innerHTML=Object.entries(labels).filter(([k])=>k!=='check'||counts.check).map(([k,label])=>
      '<button data-key="'+k+'" aria-pressed="'+(k===filter)+'">'+label+' <span>'+counts[k]+'</span></button>').join('');
    render();
  }
  function chooseFilter(key) {
    filter=key; page=0;
    for(const button of $('filters').children) button.setAttribute('aria-pressed',String(button.dataset.key===key));
    render();
  }
  $('filters').onclick=e=>{const btn=e.target.closest('button');if(btn) chooseFilter(btn.dataset.key);};
  $('query').oninput=()=>{page=0;render();};
  const sortNames={original:'Порядок исходной сметы',name:'Наименование работ',left:'Объём до',right:'Объём после',dq:'Разница объёма',ds:'Разница в рублях',absolute:'Модуль разницы в рублях'};
  function values(row,key){
    if(key==='original')return row.idx;
    if(key==='left'||key==='right')return row[key]?.qty??null;
    if(key==='absolute')return row.ds<0n?-row.ds:row.ds;
    return row[key];
  }
  function by(a,b) {
    const x=values(a,sort), y=values(b,sort);
    if(x===null||y===null) return x===y?0:x===null?1:-1;
    const order=sort==='name'?x.localeCompare(y,'ru'):x<y?-1:x>y?1:0;
    return (asc?1:-1)*order;
  }
  function titleFor(row) {
    const short=[row.code,row.section].filter(Boolean).join(' · ');
    const change=row.changes.filter(x=>x!=='сумма'&&x!=='объём').join(', ');
    const note=[short,change?'Изменения — '+change:''].filter(Boolean).join(' · ');
    return '<span class="work">'+esc(row.name)+'</span>'+(note||row.flags.length?
      '<span class="code">'+(row.flags.length?icon('warn')+' ':'')+esc(note)+'</span>':'');
  }
  function tableRow(r) {
    const w=r.ds?Math.max(2,Math.round(Number(r.ds<0n?-r.ds:r.ds)/Number(maxDelta)*49)):0;
    return '<tr data-id="'+r.idx+'" tabindex="0" aria-label="Подробнее. '+esc(r.name)+'">'+
      '<td>'+titleFor(r)+'</td><td>'+esc(r.unit)+'</td><td class="num">'+fmt(r.left?.qty)+'</td><td class="num">'+fmt(r.right?.qty)+'</td>'+
      '<td class="num '+sign(r.dq)+'">'+fmt(r.dq,6,true)+'</td><td><div class="impact '+sign(r.ds)+'"><span class="bars"><i style="width:'+w+'%"></i></span>'+
      '<span class="num">'+fmt(r.ds,2,true)+'</span></div></td><td>'+badge(r.state)+'</td><td>'+icon('chevron')+'</td></tr>';
  }
  function mobileRow(r){
    const unit=esc(r.unit);
    const difference=r.dq?' <b class="'+sign(r.dq)+'">('+fmt(r.dq,6,true)+')</b>':'';
    return '<button class="mobile-item" data-id="'+r.idx+'"><span>'+titleFor(r)+'</span>'+badge(r.state)+
      '<span class="amounts">'+fmt(r.left?.qty)+' → '+fmt(r.right?.qty)+' '+unit+difference+'</span><span class="impact '+sign(r.ds)+'">'+rub(r.ds,true)+'</span></button>';
  }
  function heading(key,title) {
    return '<th aria-sort="'+(sort===key?(asc?'ascending':'descending'):'none')+'"><button data-sort="'+key+'" aria-pressed="'+(sort===key)+'">'+title+icon('sort')+'</button></th>';
  }
  function render(){
    const tokens=norm($('query').value).split(' ');
    const selected=result.lines.filter(r=>(filter==='all'||filter===r.state||(filter==='check'&&r.flags.length))&&tokens.every(t=>r.search.includes(t)));
    if(sort!=='original'||!asc) selected.sort(by);
    const n=selected.length, pages=Math.ceil(n/limit);
    const view=selected.slice(page*limit,(page+1)*limit);
    $('results').innerHTML=n?
      '<div class="desktop"><table class="list"><thead><tr>'+heading('name','Наименование работ')+'<th>Ед.</th>'+
      heading('left','Было')+heading('right','Стало')+heading('dq','Δ объёма')+heading('ds','Изменение, ₽')+
      '<th>Статус</th><th></th></tr></thead><tbody>'+view.map(tableRow).join('')+'</tbody></table></div><div class="mobile">'+view.map(mobileRow).join('')+'</div>':
      '<div class="empty"><h3>Подходящих работ нет</h3><p>Поменяйте запрос или выберите другой статус.</p><button id="all">Сбросить фильтры</button></div>';
    if($('all'))$('all').onclick=()=>{$('query').value='';chooseFilter('all');};
    $('counter').textContent=(n?'Показано '+(page*limit+1)+'–'+(page*limit+view.length)+' из '+n:'Нет позиций')+
      (n&&selected.every(r=>r.ds!=null)?' · Разница '+rub(selected.reduce((t,r)=>t+r.ds,0n),true):'');
    $('pages').innerHTML=pages<=1?'':'<button id="prev" aria-label="Предыдущая страница" '+(!page?'disabled':'')+'>'+icon('chevron')+'</button>'+(page+1)+' / '+pages+
      '<button id="next" aria-label="Следующая страница" '+(page===pages-1?'disabled':'')+'>'+icon('chevron')+'</button>';
    if(pages>1) for(const [id,n] of [['prev',-1],['next',1]]) $(id).onclick=()=>{page+=n;render();$('positions').scrollIntoView({block:'start'});};
  }
  $('results').onclick=e=>{
    const header=e.target.closest('[data-sort]'), row=e.target.closest('[data-id]');
    if(header){const key=header.dataset.sort;asc=key===sort?!asc:key==='name';sort=key;page=0;render();}
    if(row)detail(result.lines[+row.dataset.id]);
  };
  $('results').onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('tr[data-id]')){e.preventDefault();e.target.click();}};

  function detail(r){
    const row=(k,f)=>'<tr><td>'+k+'</td>'+[r.left,r.right].map(x=>'<td>'+(x?esc(f(x)):'—')+'</td>').join('')+'</tr>';
    const side=(x)=>x.items.map(i=>i.no).join(', ');
    const labels=[r.section,r.code].filter(Boolean).map(esc).join(' · ');
    const flags=r.flags.length?'<div class="notice">'+r.flags.map(esc).join('<br>')+'</div>':'';
    const extra=[r.left,r.right].map((s,i)=>s&&s.items.length>1?'<details><summary>'+titles[i]+' · '+count(s.items.length)+'</summary>'+
      s.items.map(x=>'Строка '+x.no+' — '+fmt(x.qty)+' '+esc(x.unit)+' по '+fmt(x.price)+' ₽, сумма '+rub(x.sum)).join('<br>')+'</details>':'').join('');
    show('Сравнение позиции','<div class="row">'+badge(r.state)+'<span class="small">'+labels+'</span></div><div class="strong">'+esc(r.name)+'</div>'+flags+
      '<div class="scroll"><table class="detail"><thead><tr><th>Показатель</th><th>Было</th><th>Стало</th></tr></thead><tbody>'+
        row('Строка',side)+row('Шифр',x=>x.code||'—')+(r.changes.includes('название')?row('Работа',x=>x.name):'')+
        row('Объём',x=>fmt(x.qty)+' '+x.unit)+row('Цена, ₽',x=>x.mixed?'Несколько':fmt(x.price))+row('Сумма, ₽',x=>fmt(x.sum,2))+
      '</tbody></table></div><div class="row"><span>Разница объёма</span><strong class="'+sign(r.dq)+'">'+fmt(r.dq,6,true)+' '+esc(r.unit)+'</strong></div>'+
      '<div class="row"><span>Разница стоимости</span><strong class="'+sign(r.ds)+'">'+rub(r.ds,true)+'</strong></div>'+extra+
      '<p class="small">Сопоставление по полям — '+esc(result.rule)+'. Прочерк означает, что позиции или значения нет в таблице.</p>');
  }
  $('swap').onclick=()=>{sources.reverse();refresh();toast('Сметы поменялись местами');};
  $('demo').onclick=()=>{
    const apply=()=>{sources=examples.slice();example=true;mode='auto';refresh();window.scrollTo(0,0);};
    if(example) return apply();
    show('Открыть пример?','<p>Загруженные данные исчезнут из вкладки. Исходные файлы останутся на устройстве.</p><div class="row"><button id="leave">Отмена</button><button id="reset" class="primary">Открыть пример</button></div>');
    $('reset').onclick=()=>{dialog.close();apply();};$('leave').onclick=()=>dialog.close();
  };
  function options(entries,value){
    return entries.map(([k,label])=>'<option value="'+esc(k)+'" '+(String(k)===String(value)?'selected':'')+'>'+esc(label)+'</option>').join('');
  }
  $('settings').onclick=()=>{
    show('Параметры сравнения',
      '<label>Сопоставлять работы<select id="rule">'+options([['auto','По шифру, при его отсутствии по названию'],['name','По названию, игнорируя шифр']],mode)+'</select></label>'+
      '<p class="small">Единицы измерения должны совпадать. Если в обеих сметах указаны разделы, они тоже учитываются.</p>'+
      '<label>Сортировка<select id="sorting">'+options(Object.entries(sortNames),sort)+'</select></label><label>Порядок<select id="direction">'+options([['asc','По возрастанию'],['desc','По убыванию']],asc?'asc':'desc')+'</select></label>'+
      '<div class="row right"><button id="set" class="primary">Применить</button></div>');
    $('set').onclick=()=>{mode=$('rule').value;sort=$('sorting').value;asc=$('direction').value==='asc';page=0;dialog.close();refresh(false);};
  };
  $('help').onclick=()=>{
    show('Как пользоваться',
      '<div><h3>Подготовьте две таблицы</h3><p>В каждой нужны названия работ, единицы измерения и объёмы. Для сверки стоимости укажите цену за единицу или сумму. Шифр и раздел помогают различать похожие строки.</p></div>'+
      '<div><h3>Загрузите сметы</h3><p>Выберите XLSX, CSV или вставьте строки из Excel вместе с заголовками. В одной книге можно выбрать два разных листа. Проверьте столбцы и число принятых строк.</p></div>'+
      '<div><h3>Проверьте расхождения</h3><p>Нажмите на позицию, чтобы увидеть расшифровку. Обнулённая работа осталась в таблице с нулевым объёмом. У исключённой работы строки уже нет.</p></div>'+
      '<div><h3>Выгрузите отчёт</h3><p>Кнопка «В Excel» сохраняет сводку, список всех позиций и две таблицы с номерами строк. Фильтры меняют только список на экране.</p></div>'+
      '<details><summary>Как считаются итоги</summary>Берём сумму строки из файла. Если её нет, умножаем объём на цену и округляем до копейки. Стоимость пропущенной работы со стороны, где её нет, равна нулю. При неполных данных о ценах общий итог не рассчитывается. Разница равна исполнительной сумме за вычетом исходной. Для исходной суммы до нуля включительно процент скрыт.</details>'+
      '<details><summary>Какие файлы подходят</summary>Одна строка на позицию, без многоуровневых начислений и расшифровки ресурсов. Выгрузите плоскую таблицу из сметной программы. Формулы Excel нужно пересчитать и сохранить перед загрузкой. Файлы ГРАНД-Сметы в собственном формате, старые XLS и PDF не читаются. Пример содержит условные цены и шифры.</details>'+
      '<div class="box small">Файлы остаются в браузере. После обновления страницы снова откроется пример, поэтому сначала сохраните отчёт.</div>'+
      '<div class="row"><button id="exampleFile">'+icon('download')+'Шаблон Excel</button><button class="primary" id="loadNow">Загрузить сметы</button></div>');
    $('exampleFile').onclick=downloadExample;$('loadNow').onclick=()=>begin();
  };

  // Изменения вступают в силу только после проверки обеих смет.
  function begin(one=null){
    const pair=one==null||example;
    const pending=pair?[null,null]:sources.slice();
    let side=one??0, first=side;
    let shared=null;
    const caption=()=> (pair?(side===first?'1 из 2 · ':'2 из 2 · '):'')+titles[side];
    function pick(){
      const previous=pending[1-side];
      show(caption(),
        (pair&&previous?'<div class="good">'+icon('check')+' '+esc(previous.title)+' · '+count(previous.rows.length)+'</div>':'')+
        (pair&&previous&&shared?.book.names.length>1?'<button id="other">'+icon('grid')+'Выбрать другой лист этой книги</button>':'')+
        '<label id="drop" class="drop">'+icon('upload')+'Выбрать файл или перетащить сюда<span class="small">XLSX, CSV или TSV · до 12 МБ</span><input id="upload" type="file" accept=".xlsx,.csv,.tsv,.txt"></label>'+
        '<label>Или вставьте таблицу с заголовками<textarea id="paste" spellcheck="false" placeholder="Наименование&#9;Ед. изм.&#9;Объём&#9;Цена&#10;Укладка плитки&#9;м²&#9;48&#9;1250"></textarea></label>'+
        '<div id="issue" role="status" hidden></div><div class="row"><button id="download" class="text-btn">'+icon('download')+'Шаблон Excel</button><button class="primary" id="useText" disabled>Проверить строки</button></div>'+
        (pair&&previous?'<button id="back" class="text-btn">Заново выбрать первую таблицу</button>':'')+
        '<p class="small">Нужны наименование, единица и объём. Сметы обрабатываются в этой вкладке.</p>');
      const key=session;
      const message=(s,bad=true)=>{
        if(key!==session||!dialog.open)return;
        $('issue').textContent=s;$('issue').className=bad?'bad':'box';$('issue').hidden=false;
      };
      async function upload(f){
        if(!f)return;
        const el=$('upload');el.disabled=true;message('Читаю файл…',false);
        try{
          const book=await Reader.read(f);
          if(key===session&&dialog.open) await setup(book,f.name,0);
        }catch(e){message(e.message);}
        finally{el.disabled=false;el.value='';}
      }
      $('download').onclick=downloadExample;
      if($('other'))$('other').onclick=()=>setup(shared.book,shared.name,shared.index===0?1:0);
      if($('back'))$('back').onclick=()=>{side=first;pending[0]=pending[1]=null;shared=null;pick();};
      $('paste').oninput=()=>$('useText').disabled=!$('paste').value.trim();
      $('useText').onclick=()=>{try{setup(Reader.text($('paste').value),'Вставка · '+titles[side],0);}catch(e){message(e.message);}};
      $('upload').onchange=e=>upload(e.target.files[0]);
      const drop=$('drop');
      drop.ondragover=e=>{e.preventDefault();drop.classList.add('over');};
      drop.ondragleave=()=>drop.classList.remove('over');
      drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');upload(e.dataTransfer.files[0]);};
    }
    async function setup(book,name,index){
      show(caption(),'<div class="row"><span class="small">'+esc(name)+'</span><button class="text-btn" id="change">Заменить</button></div>'+
        '<div class="fields two"><label>Лист<select id="sheet">'+options(book.names.map((n,i)=>[i,n]),index)+'</select></label>'+
        '<label>Строка заголовков<input type="number" id="header" min="1" step="1" value="1"></label></div>'+
        '<div id="columns" class="fields"></div><div id="validation" role="status">Читаю строки…</div>'+
        '<div id="sample"></div><div class="row"><button id="cancel">Отмена</button><button class="primary" disabled id="accept">'+(pair&&first===side?'Следующая смета':'Сравнить сметы')+'</button></div>',true);
      const key=session;
      $('change').onclick=pick;
      $('cancel').onclick=()=>dialog.close();
      $('sheet').onchange=e=>setup(book,name,+e.target.value);
      let matrix;
      try{matrix=await book.load(index);}
      catch(e){
        if(session!==key)return;
        $('validation').textContent=e.message;$('validation').className='bad';return;
      }
      if(session!==key||!dialog.open)return;
      const mapKeys=['name','unit','qty','code','price','sum','section'];
      const idx=()=>(+$('header').value)-1;
      $('header').max=Math.max(1,matrix.length);
      $('header').value=detect(matrix).header+1;
      let approved;
      function preview(){
        const map={};
        for(const k of mapKeys) if($('col-'+k).value!=='')map[k]=+$('col-'+k).value;
        const parsed=parse(matrix,{map,header:idx()});
        const {rows,errors,notes,skipped}=parsed;
        const price=total(rows);
        const info=count(rows.length)+(price==null?' · Не все суммы известны':' · '+rub(price));
        const notesList=[...notes,...skipped.map(v=>'Строка '+v.no+' пропущена — '+v.name)];
        const label=book.names.length>1?name+' / '+book.names[index]:name;
        approved={...parsed,title:label};
        $('validation').className=errors.length?'bad':notesList.length?'notice':'good';
        $('validation').innerHTML=errors.length?
          '<strong>Проверьте данные</strong><br>'+errors.slice(0,4).map(esc).join('<br>')+
          (errors.length>4?'<br>Ещё ошибок — '+(errors.length-4):'')+'<br>Если в книге есть формулы, пересчитайте и сохраните её в Excel.':
          '<strong>'+info+'</strong>'+(notesList.length?'<details><summary>Замечания и пропущенные строки ('+notesList.length+')</summary>'+notesList.slice(0,25).map(esc).join('<br>')+(notesList.length>25?'<br>Показаны первые 25.':'')+'</details>':'');
        $('sample').innerHTML=rows.length?'<div class="scroll"><table><thead><tr><th>Работа</th><th>Ед.</th><th>Объём</th><th>Цена</th><th>Сумма, ₽</th></tr></thead><tbody>'+
          rows.slice(0,4).map(r=>'<tr><td>'+esc(r.name)+'</td><td>'+esc(r.unit)+'</td><td>'+fmt(r.qty)+'</td><td>'+fmt(r.price)+'</td><td>'+fmt(r.sum,2)+'</td></tr>').join('')+
          '</tbody></table></div><div class="small">Первые позиции. Проверьте столбцы и итог перед сравнением.</div>':'';
        $('accept').disabled=!!errors.length;
      }
      function mapColumns(){
        const h=idx();
        if(!Number.isInteger(h)||h<0||h>=matrix.length){
          $('validation').textContent='Выберите непустой лист и укажите номер строки с заголовками.';
          $('validation').className='bad';$('columns').innerHTML='';$('sample').innerHTML='';$('accept').disabled=true;return;
        }
        const {map}=detect(matrix,h);
        const num=Math.max(0,...matrix.slice(h,h+20).map(row=>row?.length||0).filter(Number.isInteger));
        const opts=Array.from({length:num},(_,i)=>[i,Reader.column(i)+' · '+(clean(matrix[h]?.[i])||'Без названия').slice(0,60)]);
        $('columns').innerHTML=mapKeys.map((k,i)=>'<label>'+fields[k]+(i<3?' *':'')+'<select id="col-'+k+'">'+
          options([['',i<3?'Выберите столбец':'Не использовать'],...opts],map[k]??'')+'</select></label>').join('');
        for(const k of mapKeys)$('col-'+k).onchange=preview;
        preview();
      }
      $('header').oninput=mapColumns;
      $('accept').onclick=()=>{
        if(!approved||approved.errors.length)return;
        pending[side]=approved;
        if(!pending[1-side]){shared={book,name,index};side=1-side;pick();return;}
        sources=pending;example=false;mode='auto';dialog.close();refresh();
        window.scrollTo(0,0);
        toast('Сравнение готово · '+count(result.counts.all));
      };
      mapColumns();
    }
    pick();
  }
  $('start').onclick=()=>begin();
  refresh();
})();
