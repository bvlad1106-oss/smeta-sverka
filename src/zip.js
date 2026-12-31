/* Небольшой адаптер ZIP для OOXML. Без сетевых зависимостей.
   Чтение STORE и DEFLATE, запись STORE, без ZIP64, шифрования и извлечения на диск. */
'use strict';
const Zip = (() => {
  const encode = s => new TextEncoder().encode(s);
  const decode = b => new TextDecoder().decode(b);
  const table = Uint32Array.from({length:256},(_,x)=>{
    for(let i=0;i<8;i++) x=x&1?(x>>>1)^0xedb88320:x>>>1;
    return x;
  });
  function crc(bytes) {
    let v=-1;
    for(const c of bytes) v=(v>>>8)^table[(v^c)&255];
    return (v^-1)>>>0;
  }
  function block(...fields) {
    const b=new Uint8Array(fields.reduce((n,[size])=>n+size,0)), view=new DataView(b.buffer);
    let at=0;
    for(const [size,v] of fields) {
      if(size===2) view.setUint16(at,v,true); else view.setUint32(at,v,true);
      at+=size;
    }
    return b;
  }
  function pack(files) {
    let offset=0, size=0;
    const entries=Object.entries(files), local=[],central=[];
    for(const [path,content] of entries) {
      const file=encode(path), b=typeof content==='string'?encode(content):content;
      const fields=[[2,20],[2,2048],[2,0],[2,0],[2,33],[4,crc(b)],[4,b.length],[4,b.length],[2,file.length],[2,0]];
      const head=block([4,0x04034b50],...fields);
      const dir=block([4,0x02014b50],[2,20],...fields,[2,0],[2,0],[2,0],[4,0],[4,offset]);
      central.push(dir,file);local.push(head,file,b);
      offset+=head.length+file.length+b.length;size+=dir.length+file.length;
    }
    const tail=block([4,0x06054b50],[2,0],[2,0],[2,entries.length],[2,entries.length],[4,size],[4,offset],[2,0]);
    return new Blob([...local,...central,tail],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  }
  function open(input) {
    const b = new Uint8Array(input), v=new DataView(b.buffer), n=b.length;
    const u16 = p=>v.getUint16(p,true), u32 = p=>v.getUint32(p,true);
    const invalid=()=>{throw Error('Не удалось прочитать XLSX. Проверьте формат и отсутствие пароля.');};
    const large=()=>{throw Error('Слишком большая книга. Сохраните нужный лист отдельно или вставьте строки из Excel.');};
    let p=n-22;
    while(p>=Math.max(0,n-65557) && u32(p)!==0x06054b50) p--;
    if(p<Math.max(0,n-65557)||u16(p+4)||u16(p+6)) invalid();
    const length=u16(p+10), end=p;
    if(length>2000) large();
    p=u32(p+16);
    const directory=new Map();
    for(let i=0;i<length;i++){
      if(p+46>end||u32(p)!==0x02014b50) invalid();
      const nameLen=u16(p+28), name=decode(b.subarray(p+46,p+46+nameLen));
      if(directory.has(name)) invalid();
      directory.set(name,{flag:u16(p+8),method:u16(p+10),check:u32(p+16),size:u32(p+24),compressed:u32(p+20),start:u32(p+42)});
      p+=46+nameLen+u16(p+30)+u16(p+32);
    }
    async function read(name) {
      const item=directory.get(name);
      if(!item) invalid();
      const {flag,method,check,size,compressed,start}=item;
      if(size>24*1024*1024) large();
      if((flag&1)||start+30>end||u32(start)!==0x04034b50) invalid();
      const from=start+30+u16(start+26)+u16(start+28);
      if(from+compressed>end) invalid();
      let bytes=b.subarray(from,from+compressed);
      if(method===8) {
        let stream;
        try {stream=new DecompressionStream('deflate-raw');}
        catch {throw Error('В этом браузере нет распаковки XLSX. Обновите его или вставьте таблицу из Excel.');}
        const reader=new Blob([bytes]).stream().pipeThrough(stream).getReader();
        bytes=new Uint8Array(size);
        let at=0;
        while(true){
          const {value,done}=await reader.read();
          if(done) break;
          if(at+value.length>size) {await reader.cancel(); invalid();}
          bytes.set(value,at); at+=value.length;
        }
        if(at!==size) invalid();
      } else if(method!==0) invalid();
      if(bytes.length!==size||crc(bytes)!==check) invalid();
      return decode(bytes);
    }
    return {read,has:name=>directory.has(name)};
  }
  return {open,pack};
})();
if(typeof module!=='undefined') module.exports=Zip;
