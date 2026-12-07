/** Headquarters preorder reporting. Reads store spreadsheets; never writes orders. */
const HQ_STORES = [
 {id:'pangyo',name:'판교점',book:'1_e-pykxxQZQx9RecVSJuecst7Uqmq98fGHc5yqB4m6A'},
 {id:'spc-square',name:'SPC스퀘어점',book:'1uxKRixNS-PdmX4mBE4FJZYnE9cDDyfx9vclUl7dT35s'},
 {id:'yangjae',name:'양재점',book:'1frhHHbYWRBAuBO4PrMw4UN0cKcfilMWQF49fr5atlGI'},
 {id:'gongdeok',name:'공덕점',book:'1QovwwcSvJecpq8v6Wys_hWTattgRhfwbMOd5OljgCig'},
 {id:'cheonho',name:'천호점',book:'1YQZ0rKUI10Yk6qSxv3xyFiLjJoU3ntsASArfKtT3ubw'},
 {id:'garden-five',name:'가든파이브점',book:'1-YGMd5A3J1JU4tBqBX5p1jE6m-AGDsg2lFhUgC92b9E'},
 {id:'dogok',name:'도곡점',book:'1cEaYue3kThV80LZKjLGbLNvzyENN6IZnjWYZmY80QXs'}
];
function doGet(){return HtmlService.createHtmlOutputFromFile('HQ').setTitle('LAGRILLIA · 본사 선주문 대시보드').addMetaTag('viewport','width=device-width,initial-scale=1');}
function hqHash_(text){return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(text)));}
function hqSignIn(pin){
 const lock=LockService.getScriptLock();if(!lock.tryLock(5000))throw Error('로그인 처리 중입니다. 잠시 후 다시 시도해 주세요.');
 try{
  const props=PropertiesService.getScriptProperties(),cache=CacheService.getScriptCache(),key='hq-login-attempts',attempts=Number(cache.get(key)||0);
  if(attempts>=10)throw Error('로그인 시도가 많습니다. 15분 후 다시 시도해 주세요.');
  const expected=props.getProperty('HQ_ADMIN_PIN');
  if(!expected)throw Error('본사 관리자 비밀번호가 아직 설정되지 않았습니다.');
  if(typeof pin!=='string'||pin.length>200||hqHash_(pin)!==hqHash_(expected)){cache.put(key,String(attempts+1),900);throw Error('비밀번호가 일치하지 않습니다.');}
  cache.remove(key);
  const now=Date.now();Object.entries(props.getProperties()).forEach(([k,v])=>{if(k.startsWith('HQ_SESSION_')&&Number(v)<=now)props.deleteProperty(k);});
  const token=Utilities.getUuid()+Utilities.getUuid(),expiresAt=now+16*60*60*1000;
  props.setProperty('HQ_SESSION_'+hqHash_(token),String(expiresAt));return {token,expiresAt};
 }finally{lock.releaseLock();}
}
function hqRequire_(token){if(typeof token!=='string'||token.length>100||Number(PropertiesService.getScriptProperties().getProperty('HQ_SESSION_'+hqHash_(token))||0)<=Date.now())throw Error('AUTH_REQUIRED: 본사 관리자 로그인이 필요합니다.');}
function hqSignOut(token){hqRequire_(token);PropertiesService.getScriptProperties().deleteProperty('HQ_SESSION_'+hqHash_(token));return true;}
function hqDate_(v){if(!/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))||isNaN(Date.parse(v))||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v)throw Error('조회 날짜를 확인해 주세요.');return v;}
function hqFilter_(input){
 const f=input||{},from=hqDate_(f.from),to=hqDate_(f.to);
 if(to<from||(Date.parse(to)-Date.parse(from))/86400000>365)throw Error('조회 기간은 최대 366일입니다.');
 const store=String(f.store||''),state=String(f.state||''),basis=String(f.basis||'reservation');
 if(store&&!HQ_STORES.some(s=>s.id===store))throw Error('등록되지 않은 점포입니다.');
 if(state&&!['신규','확인'].includes(state))throw Error('주문 상태를 확인해 주세요.');
 if(!['reservation','submitted'].includes(basis))throw Error('조회 기준을 확인해 주세요.');
 return {from,to,store,state,basis,page:Math.max(1,Math.floor(Number(f.page)||1))};
}
function preNormalizeOrderCell_(header,value,display,zone){
  const time=header==='메뉴제공시간', date=header==='예약일자', stamp=['접수시간','확인시간','삭제시간'].includes(header);
  if(value==null||value==='')return '';
  if(!time&&!date&&!stamp)return value instanceof Date?value.toISOString():value;
  const pattern=time?'HH:mm':date?'yyyy-MM-dd':'yyyy-MM-dd HH:mm:ss';
  function clock(s){
    const m=String(s||'').trim().match(/^(?:(오전|오후|AM|PM)\s*)?(\d{1,2}):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?(?:\s*(오전|오후|AM|PM))?$/i);
    if(!m)return null;
    let h=Number(m[2]);const mer=(m[1]||m[4]||'').toUpperCase();
    if(mer){if(h<1||h>12)return null;h=h%12+(['오후','PM'].includes(mer)?12:0);}
    if(h>23)return null;
    return String(h).padStart(2,'0')+':'+m[3];
  }
  if(typeof value==='number'&&Number.isFinite(value)){
    if(value<0||value>2958465)return String(value);
    const d=new Date(Date.UTC(1899,11,30)+Math.round(value*86400000));
    const iso=d.toISOString();
    return time?iso.slice(11,16):date?iso.slice(0,10):iso.slice(0,19).replace('T',' ');
  }
  if(time&&!(value instanceof Date)){
    const t=clock(value);if(t!==null)return t;
  }
  if(value instanceof Date||(/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(String(value)))){
    const d=value instanceof Date?value:new Date(value);
    if(isNaN(d.getTime()))return String(value);
    if(time){
      const shown=clock(display);if(shown!==null)return shown;
      // Sheets time-only cells use the 1899-12-30 epoch. Seoul's
      // historical offset was +08:27:52, not the modern +09:00.
      if(zone==='Asia/Seoul'&&d.getUTCFullYear()===1899&&d.getUTCMonth()===11&&d.getUTCDate()>=29){
        return new Date(d.getTime()+30472000).toISOString().slice(11,16);
      }
    }
    return Utilities.formatDate(d,date||time?zone:'Asia/Seoul',pattern);
  }
  const s=String(value).trim();
  if(date&&/^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/.test(s))return s.slice(0,10);
  if(stamp&&/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?$/.test(s))return s.replace('T',' ')+(s.length===16?':00':'');
  return s;
}
function hqRows_(book,name){
 const response=Sheets.Spreadsheets.Values.get(book,"'"+name+"'",{valueRenderOption:'UNFORMATTED_VALUE',dateTimeRenderOption:name==='선주문_접수'?'SERIAL_NUMBER':'FORMATTED_STRING'});
 const values=response.values||[],headers=values[0]||[];
 const required=name==='선주문_접수'?['접수ID','점포ID','주문번호','예약일자','예상총액','상태']:name==='메뉴_DB'?['메뉴ID','메뉴명','카테고리']:['접수ID','메뉴명','수량','금액'];
 if(required.some(k=>!headers.includes(k)))throw Error('주문 시트 형식이 다릅니다.');
 return values.slice(1).filter(r=>r.some(v=>v!=='')).map(r=>Object.fromEntries(headers.map((h,i)=>[h,name==='선주문_접수'?preNormalizeOrderCell_(h,r[i],null,'Asia/Seoul'):r[i] instanceof Date?Utilities.formatDate(r[i],'Asia/Seoul',h==='메뉴제공시간'?'HH:mm':'yyyy-MM-dd HH:mm:ss'):r[i]])));
}
function hqOrder_(r,s){
 const raw=r['예상총액'],amount=Number(raw),amountValid=raw!==''&&raw!=null&&Number.isSafeInteger(amount)&&amount>=0;
 return {id:String(r['접수ID']),storeId:s.id,storeName:s.name,number:String(r['주문번호']||''),date:String(r['예약일자']||'').slice(0,10),submittedAt:String(r['접수시간']||''),serveTime:String(r['메뉴제공시간']||''),name:String(r['고객명']||''),phone:String(r['연락처뒤4자리']||'').padStart(4,'0'),state:String(r['상태']||''),amount:amountValid?amount:null,checkedAt:String(r['확인시간']||'')};
}
function hqAggregate_(orders,stores,f){
 const amountOrders=orders.filter(o=>o.amount!==null),amount=amountOrders.reduce((sum,o)=>sum+o.amount,0),ranking=stores.map(s=>{const rows=orders.filter(o=>o.storeId===s.id),valid=rows.filter(o=>o.amount!==null);return {id:s.id,name:s.name,count:rows.length,amount:valid.reduce((n,o)=>n+o.amount,0),unread:rows.filter(o=>o.state==='신규').length};}).sort((a,b)=>b.amount-a.amount||b.count-a.count||a.name.localeCompare(b.name));
 const monthly=(Date.parse(f.to)-Date.parse(f.from))/86400000>62,points=new Map();
 for(let ts=Date.parse(f.from+'T00:00:00Z');ts<=Date.parse(f.to+'T00:00:00Z');ts+=86400000){const date=new Date(ts).toISOString().slice(0,10),key=monthly?date.slice(0,7):date;if(!points.has(key))points.set(key,{date:key,count:0,amount:0});}
 let invalidDates=0;orders.forEach(o=>{const date=(f.basis==='submitted'?o.submittedAt:o.date).slice(0,10),key=monthly?date.slice(0,7):date,p=points.get(key);if(p){p.count++;p.amount+=o.amount||0;}else invalidDates++;});
 const sorted=orders.slice().sort((a,b)=>b.date.localeCompare(a.date)||b.serveTime.localeCompare(a.serveTime)||b.submittedAt.localeCompare(a.submittedAt)||a.storeId.localeCompare(b.storeId)||b.number.localeCompare(a.number,undefined,{numeric:true}));
 const pageSize=50,pages=Math.max(1,Math.ceil(sorted.length/pageSize)),page=Math.min(f.page,pages);
 return {summary:{count:orders.length,amount,average:amountOrders.length?Math.round(amount/amountOrders.length):0,unread:orders.filter(o=>o.state==='신규').length,invalidAmounts:orders.length-amountOrders.length,invalidDates},ranking,trend:[...points.values()],trendUnit:monthly?'month':'day',orders:sorted.slice((page-1)*pageSize,page*pageSize),page,pages,pageSize};
}
function hqLoadOrders_(f){
 const stores=HQ_STORES.filter(s=>!f.store||s.id===f.store),all=[],failures=[],loaded=[];
 for(const s of stores){try{const rows=hqRows_(s.book,'선주문_접수');loaded.push(s);for(const r of rows){if(!r['접수ID']||r['점포ID']!==s.id||r['상태']==='삭제')continue;all.push(hqOrder_(r,s));}}catch(error){failures.push({id:s.id,name:s.name,message:'점포 데이터 조회 실패'});console.error(s.id+': '+error.message);}}
 if(!loaded.length)throw Error('점포 데이터를 불러오지 못했습니다. 잠시 후 다시 조회해 주세요.');
 const orders=all.filter(o=>{const date=(f.basis==='submitted'?o.submittedAt:o.date).slice(0,10);try{hqDate_(date);}catch(_){return false;}return date>=f.from&&date<=f.to&&(!f.state||o.state===f.state);});
 return {orders,all,failures,loaded};
}
function hqDashboard(token,input){
 hqRequire_(token);const f=hqFilter_(input),r=hqLoadOrders_(f);
 return {...hqAggregate_(r.orders,r.loaded,f),filter:f,failures:r.failures,loadedStores:r.loaded.map(s=>({id:s.id,name:s.name})),alerts:hqAlertAggregate_(r.all,input,r.failures),updatedAt:Utilities.formatDate(new Date(),'Asia/Seoul','yyyy-MM-dd HH:mm:ss')};
}
function hqOrderDetail(token,storeId,id){
 hqRequire_(token);const s=HQ_STORES.find(s=>s.id===storeId);if(!s||typeof id!=='string'||id.length>100)throw Error('조회할 주문을 확인해 주세요.');
 const book=s.book,r=hqRows_(book,'선주문_접수').find(r=>String(r['접수ID'])===id&&r['점포ID']===s.id&&r['상태']!=='삭제');
 if(!r)throw Error('주문이 삭제되었거나 조회할 수 없습니다. 목록을 새로고침해 주세요.');
 const lines=hqRows_(book,'선주문_상세').filter(l=>String(l['접수ID'])===id).sort((a,b)=>Number(a['순번'])-Number(b['순번'])).map(l=>{let options=[];try{options=JSON.parse(l['옵션JSON']||'[]');}catch(_){}return {name:String(l['메뉴명']||''),quantity:Number(l['수량'])||0,amount:Number(l['금액'])||0,options:Array.isArray(options)?options.map(o=>({groupName:String(o.groupName||''),name:String(o.name||''),quantity:Number(o.totalQuantity??o.quantity)||0})):[]};});
 return {...hqOrder_(r,s),note:String(r['고객요청사항']||''),lines};
}
/** Authorized editor diagnostic. Logs counts only, never customer information or passwords. */
function checkHeadquartersConnections(){
 for(const s of HQ_STORES){const rows=hqRows_(s.book,'선주문_접수');console.log(s.name+' 연결 정상 · 주문 '+rows.filter(r=>r['접수ID']&&r['점포ID']===s.id&&r['상태']!=='삭제').length+'건');}
 console.log('본사 비밀번호 설정 여부: '+Boolean(PropertiesService.getScriptProperties().getProperty('HQ_ADMIN_PIN')));
}
