/** HQ-only reporting and classification. No store spreadsheet writes. */
function hqThreshold_(input){const n=Number(input?.threshold??10);if(![5,10,20,30,60].includes(n))throw Error('경고 기준 시간을 확인해 주세요.');return n;}
function hqTimestamp_(text){const v=String(text||'').trim();if(!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?$/.test(v))return NaN;try{hqDate_(v.slice(0,10));}catch(_){return NaN;}const h=Number(v.slice(11,13)),m=Number(v.slice(14,16)),sec=Number(v.slice(17,19)||0);if(h>23||m>59||sec>59)return NaN;return Date.parse(v.replace(' ','T')+(v.length===16?':00':'')+'+09:00');}
function hqAlertAggregate_(all,input,failures){
 const threshold=hqThreshold_(input),now=Date.now(),today=Utilities.formatDate(new Date(now),'Asia/Seoul','yyyy-MM-dd');let invalidTimes=0;
 const pending=all.filter(o=>o.state==='신규'),rows=pending.map(o=>{const ts=hqTimestamp_(o.submittedAt);if(!Number.isFinite(ts)||ts>now){invalidTimes++;return null;}return {...o,elapsed:Math.floor((now-ts)/60000)};}).filter(o=>o&&o.elapsed>=threshold);
 const priority=o=>o.date===today?0:o.date>today?1:2;rows.sort((a,b)=>priority(a)-priority(b)||b.elapsed-a.elapsed||a.storeId.localeCompare(b.storeId)||a.id.localeCompare(b.id));
 const pageSize=20,pages=Math.max(1,Math.ceil(rows.length/pageSize)),page=Math.min(pages,Math.max(1,Math.floor(Number(input?.alertPage)||1)));
 return {count:rows.length,pending:pending.length,today:rows.filter(o=>o.date===today).length,invalidTimes,threshold,page,pages,pageSize,orders:rows.slice((page-1)*pageSize,page*pageSize),stores:HQ_STORES.map(s=>({name:s.name,count:rows.filter(o=>o.storeId===s.id).length})).filter(s=>s.count),failures,updatedAt:Utilities.formatDate(new Date(now),'Asia/Seoul','yyyy-MM-dd HH:mm:ss')};
}
function hqAlerts(token,input){hqRequire_(token);const store=String(input?.store||'');if(store&&!HQ_STORES.some(s=>s.id===store))throw Error('등록되지 않은 점포입니다.');hqThreshold_(input);const r=hqLoadOrders_({store,from:'0000-01-01',to:'9999-12-31',basis:'reservation',state:''});return hqAlertAggregate_(r.all,input,r.failures);}
function hqKindKey_(storeId,menuId){return 'HQ_KIND_'+storeId+'_'+hqHash_(menuId);}
function hqMenuKind_(s,menuId,menu,props){const override=props[hqKindKey_(s.id,menuId)]||'';return {override,kind:override==='set'||override==='other'?override:menu&&String(menu['카테고리']).trim()==='세트'?'set':'unknown',source:override?'본사 지정':menu&&String(menu['카테고리']).trim()==='세트'?'세트 카테고리':'분류 필요'};}
function hqSaveMenuKind(token,input){
 hqRequire_(token);const s=HQ_STORES.find(s=>s.id===input?.storeId),id=String(input?.menuId||''),kind=String(input?.kind||''),expected=String(input?.expected||'');
 if(!s||!id||id.length>100||!['set','other',''].includes(kind)||!['set','other',''].includes(expected))throw Error('분류할 메뉴를 확인해 주세요.');
 const exists=hqRows_(s.book,'메뉴_DB').some(m=>String(m['메뉴ID'])===id)||hqRows_(s.book,'선주문_상세').some(m=>String(m['메뉴ID'])===id);if(!exists)throw Error('해당 점포 메뉴를 찾을 수 없습니다.');
 const lock=LockService.getScriptLock();if(!lock.tryLock(5000))throw Error('저장 중입니다. 잠시 후 다시 시도해 주세요.');
 try{hqRequire_(token);const props=PropertiesService.getScriptProperties(),key=hqKindKey_(s.id,id);if((props.getProperty(key)||'')!==expected)throw Error('다른 관리자가 분류를 변경했습니다. 다시 조회해 주세요.');if(kind)props.setProperty(key,kind);else props.deleteProperty(key);return true;}finally{lock.releaseLock();}
}
function hqPositive_(v){return v!==''&&v!=null&&Number.isSafeInteger(Number(v))&&Number(v)>0;}
function hqMoney_(v){return v!==''&&v!=null&&Number.isSafeInteger(Number(v))&&Number(v)>=0;}
function hqSelection_(input){const q=input?.selection;if(!q)return null;if(!['menu','option'].includes(q.type)||typeof q.name!=='string'||!q.name||q.name.length>500||(q.type==='option'&&(typeof q.group!=='string'||q.group.length>500)))throw Error('조회할 항목을 확인해 주세요.');return {type:q.type,name:q.name,group:q.group||''};}
function hqAnalyze_(token,input,detailOnly){
 hqRequire_(token);const f=hqFilter_(input),selection=hqSelection_(input),r=hqLoadOrders_(f),props=PropertiesService.getScriptProperties().getProperties();
 const menus=new Map(),options=new Map(),classified=new Map(),included=[],analysisFailures=[],classFailures=[],matched=new Set();let invalidLines=0,invalidOptions=0,reconciliation=0;
 for(const s of r.loaded){const orders=r.orders.filter(o=>o.storeId===s.id);if(!orders.length)continue;let lines,catalog=new Map();
  try{lines=hqRows_(s.book,'선주문_상세');}catch(_){analysisFailures.push({id:s.id,name:s.name,message:'주문 상세 조회 실패'});continue;}
  try{catalog=new Map(hqRows_(s.book,'메뉴_DB').filter(m=>m['메뉴ID']).map(m=>[String(m['메뉴ID']),m]));}catch(_){classFailures.push(s.name);}
  const byOrder=new Map(orders.map(o=>[o.id,{order:o,lines:[],hasSet:false,unknown:false,valid:true}]));
  for(const l of lines){const order=byOrder.get(String(l['접수ID']));if(!order)continue;const quantity=Number(l['수량']),amount=Number(l['금액']),id=String(l['메뉴ID']||''),name=String(l['메뉴명']||'').trim();
   if(!name||!hqPositive_(l['수량'])||!hqMoney_(l['금액'])){invalidLines++;order.valid=false;continue;}
   const kind=hqMenuKind_(s,id,catalog.get(id),props);if(kind.kind==='set')order.hasSet=true;else if(kind.kind==='unknown')order.unknown=true;
   order.lines.push({name,quantity,amount,kind:kind.kind});
   if(id){const key=s.id+'|'+id;if(!classified.has(key))classified.set(key,{storeId:s.id,storeName:s.name,menuId:id,name,category:String(catalog.get(id)?.['카테고리']||'과거/삭제 메뉴'),...kind,quantity:0});classified.get(key).quantity+=quantity;}
   const key=JSON.stringify([name]);if(!menus.has(key))menus.set(key,{name,quantity:0,amount:0,orderIds:new Set(),setQuantity:0});const m=menus.get(key);m.quantity+=quantity;m.amount+=amount;m.orderIds.add(s.id+'|'+order.order.id);if(kind.kind==='set')m.setQuantity+=quantity;
   if(selection?.type==='menu'&&selection.name===name)matched.add(s.id+'|'+order.order.id);
   let opts;try{opts=JSON.parse(l['옵션JSON']||'[]');if(!Array.isArray(opts))throw Error();}catch(_){invalidOptions++;continue;}
   for(const o of opts){const group=String(o.groupName||'').trim(),oname=String(o.name||'').trim(),total=o.totalQuantity??(hqPositive_(o.quantity)?Number(o.quantity)*quantity:null);
    if(!oname||!hqPositive_(total)||!hqMoney_(o.extra)){invalidOptions++;continue;}const extra=Number(o.extra);if(extra===0)continue;
    const key=JSON.stringify([group,oname]);if(!options.has(key))options.set(key,{name:oname,group,quantity:0,amount:0,orderIds:new Set()});const p=options.get(key);p.quantity+=Number(total);p.amount+=Number(total)*extra;p.orderIds.add(s.id+'|'+order.order.id);
    if(selection?.type==='option'&&selection.name===oname&&selection.group===group)matched.add(s.id+'|'+order.order.id);
   }
  }
  for(const o of byOrder.values()){if(!o.lines.length)o.valid=false;if(o.order.amount===null||o.lines.reduce((n,l)=>n+l.amount,0)!==o.order.amount){reconciliation++;o.valid=false;}included.push(o);}
 }
 if(detailOnly){if(!selection)throw Error('항목을 선택해 주세요.');const orders=r.orders.filter(o=>matched.has(o.storeId+'|'+o.id));return {...hqAggregate_(orders,r.loaded,f),filter:f,failures:[...r.failures,...analysisFailures],selection};}
 const valid=included.filter(o=>o.valid),set=valid.filter(o=>o.hasSet),other=valid.filter(o=>!o.hasSet&&!o.unknown),unknown=valid.filter(o=>!o.hasSet&&o.unknown),denominator=set.length+other.length;
 const summarize=rows=>({count:rows.length,amount:rows.reduce((n,o)=>n+o.order.amount,0),average:rows.length?Math.round(rows.reduce((n,o)=>n+o.order.amount,0)/rows.length):null});
 const rank=(map)=>[...map.values()].map(({orderIds,...x})=>({...x,orders:orderIds.size,share:included.length?orderIds.size/included.length*100:0})).sort((a,b)=>b.quantity-a.quantity||b.amount-a.amount||a.name.localeCompare(b.name));
 const menuRank=rank(menus),optionRank=rank(options),setLines=valid.flatMap(o=>o.lines.filter(l=>l.kind==='set'));
 return {filter:f,summary:{set:summarize(set),other:summarize(other),unknown:unknown.length,excluded:included.length-valid.length,denominator,setShare:denominator?set.length/denominator*100:null,setQuantity:setLines.reduce((n,l)=>n+l.quantity,0),setAmount:setLines.reduce((n,l)=>n+l.amount,0),analyzedOrders:included.length,paidOptionAmount:optionRank.reduce((n,o)=>n+o.amount,0)},stores:r.loaded.map(s=>{const a=valid.filter(o=>o.order.storeId===s.id),sets=a.filter(o=>o.hasSet),non=a.filter(o=>!o.hasSet&&!o.unknown),den=sets.length+non.length;return {id:s.id,name:s.name,setCount:sets.length,denominator:den,unknown:a.length-den,setShare:den?sets.length/den*100:null,setAmount:sets.flatMap(o=>o.lines.filter(l=>l.kind==='set')).reduce((n,l)=>n+l.amount,0),average:summarize(a).average};}),menus:menuRank,options:optionRank,classifications:[...classified.values()].sort((a,b)=>(a.kind!=='unknown')-(b.kind!=='unknown')||b.quantity-a.quantity||a.storeId.localeCompare(b.storeId)||a.menuId.localeCompare(b.menuId)),failures:[...r.failures,...analysisFailures],classFailures,invalidLines,invalidOptions,reconciliation,updatedAt:Utilities.formatDate(new Date(),'Asia/Seoul','yyyy-MM-dd HH:mm:ss')};
}
function hqAnalysis(token,input){return hqAnalyze_(token,input,false);}
function hqAnalysisOrders(token,input){return hqAnalyze_(token,input,true);}
