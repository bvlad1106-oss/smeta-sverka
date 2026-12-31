'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const S=require('../src/engine.js');
const head='Код;Наименование;Ед. изм.;Объем;Цена;Сумма;Раздел\n';
function rows(s) {
  const d=S.parse(S.csv(head+s));
  assert.deepEqual(d.errors,[]);
  return d.rows;
}
function diff(x,y,mode){return S.compare(rows(x),rows(y),mode);}
test('Демонстрационные сметы — суммы и расхождения по всем группам',()=>{
  const ex=['01-plan','02-fact'].map(n=>S.parse(S.csv(fs.readFileSync(path.join(__dirname,'../examples',n+'.csv'),'utf8'))));
  assert.equal(ex[0].rows.length,10);
  assert.equal(ex[1].rows.length,11);
  const a=S.compare(...ex.map(x=>x.rows));
  assert.deepEqual([a.before,a.after,a.growth,a.drop,a.delta],[126307000n,134156000n,15533000n,-7684000n,7849000n]);
  assert.equal(S.pct(a.before,a.after),62n);
  assert.deepEqual(a.counts,{all:12,changed:5,added:2,removed:1,zero:1,same:3,check:0});
  assert.equal(a.lines.find(x=>x.code==='КР-03').ds,4206000n);
});
test('Разделитель, кавычки, пробелы, знак и перенос в названии',()=>{
  const m=S.csv('\uFEFFОбъём;Ед. изм.;Наименование работ;Цена за ед.\r\n1,5;м²;"Окраска; ""люкс""\nфасад";"1\u202f200,50 ₽"');
  const data=S.parse(m);
  assert.equal(data.rows[0].sum,180075n);
  assert.equal(data.rows[0].name,'Окраска; "люкс" фасад');
  assert.equal(S.decimal('(0,125)'),-125000n);
  assert.equal(S.decimal('1.2e-2'),12000n);
  assert.throws(()=>S.csv('a;"b;c'));
});
test('Не принимаем выражения и повреждённые числа',()=>{
  for(const s of ['1 5','13,000.5','2+2','NaN','0.0000001','=2*8','2%','1-2','-']) assert.throws(()=>S.decimal(s));
  assert.match(S.parse(S.csv(head+'01;Пол;м;три;440')).errors[0],/Строка 2/);
});
test('Округление до копеек на каждой строке в обе стороны',()=>{
  const parsed=rows('1;Тест;т;0,005;1\n2;Тест;т;-0,005;1\n3;Тест;т;1;1.005');
  assert.deepEqual(parsed.map(r=>r.sum),[1n,-1n,101n]);
  assert.equal(S.total(parsed),101n);
  assert.equal(S.rub(-105n),'−1,05 ₽');
  assert.equal(S.pct(0n,100n),null);
});
test('Обнуление отличается от удаления и добавления',()=>{
  const d=diff('01;Монтаж;шт;6;100\n02;Вывоз;т;0;0','01;Монтаж;шт.;0;100\n03;Чистка;м;4;100');
  assert.deepEqual(d.lines.map(r=>r.state),['zero','removed','added']);
  assert.equal(d.delta,-20000n);
});
test('Приоритет суммы из файла с понятным предупреждением',()=>{
  const d=diff('А;Разборка;м2;10;50;520','А;Разборка;м²;10;50;500');
  assert.equal(d.delta,-2000n);assert.equal(d.counts.check,1);assert.equal(d.counts.changed,1);
});
test('Пропущенные цены не становятся нулями',()=>{
  const d=diff('А;Разборка;м2;10;50','А;Разборка;кв. м;12');
  assert.deepEqual([d.delta,d.after,d.lines[0].ds],[null,null,null]);
  assert.equal(d.lines[0].dq,2000000n);
  assert.equal(d.counts.check,1);
});
test('Ведомость без стоимости и шифра допускает различия в записи единиц',()=>{
  const m=S.parse(S.csv('Ведомость\nНаименование\tЕд. изм.\tОбъём\nБетон\tм³\t0,4'));
  const r=S.parse(S.csv('Название;Ед.;Количество\nБЕТОН;куб.м;0,50'));
  const d=S.compare(m.rows,r.rows);
  assert.equal(d.counts.changed,1);
  assert.equal(d.delta,null);assert.equal(d.lines[0].dq,100000n);
});
test('Масштаб единиц не теряется',()=>{
  const d=diff('01;Стены;100 м²;1;32000','01;Стены;м²;100;320');
  assert.equal(d.counts.all,2);assert.equal(d.counts.check,2);
});
test('Совпадение по названию при разных шифрах требует выбора режима',()=>{
  const pair=['А;Окна;шт;2;80','Б;Окна;шт;4;80'];
  assert.equal(diff(...pair).counts.all,2);
  const r=diff(...pair,'name');
  assert.equal(r.counts.all,1);assert.equal(r.counts.check,1);
});
test('Дубли с разными ценами сохраняют построчные суммы и номера',()=>{
  const d=diff('01;Откос;м;3;150\n01;Откос;м;1;300','01;Откос;м;5;160');
  assert.equal(d.counts.all,1);assert.equal(d.lines[0].ds,5000n);
  assert.deepEqual(d.lines[0].left.items.map(x=>x.no),[2,3]);assert.equal(d.counts.check,1);
});
test('Разные названия для одного кода и независимые разделы',()=>{
  const d=diff('01;Откос;м;3;150\n01;Порог;м;1;300','01;Откос;м;5;160');
  assert.equal(d.counts.all,2);assert.equal(d.counts.removed,1);
  const split=diff('01;Откос;м;3;150;;Дом А','01;Откос;м;1;300;;Дом Б');
  assert.equal(split.counts.all,2);
});
test('Служебные строки не увеличивают итог, повторное назначение столбца запрещено',()=>{
  const m=S.csv(head+'01;Труба;м;3;150\n;Итого;;;;450');
  assert.equal(S.total(S.parse(m).rows),45000n);assert.equal(S.parse(m).skipped.length,1);
  assert.match(S.parse(m,{header:0,map:{qty:1,name:1,unit:2}}).errors[0],/отдельный/);
});
test('При перестановке смет знак меняется, разности сходятся до копейки',()=>{
  const a=rows('01;Плинтус;м;18,318;37,4\n02;Труба;м;2;40\n03;Стена;м²;10;42');
  const b=rows('01;Плинтус;м;12,318;37,3\n03;Стена;м²;10;43\n04;Дверь;шт.;1;81,70');
  const d=S.compare(a,b);
  assert.equal(d.delta,-S.compare(b,a).delta);
  assert.equal(d.delta,d.growth+d.drop);
  assert.equal(d.delta,d.lines.reduce((t,r)=>t+r.ds,0n));
});
