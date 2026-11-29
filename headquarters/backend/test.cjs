const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),crypto=require('crypto');
const code=fs.readFileSync(__dirname+'/Code.gs','utf8'),html=fs.readFileSync(__dirname+'/HQ.html','utf8');
new vm.Script(code);for(const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);JSON.parse(fs.readFileSync(__dirname+'/appsscript.json'));
const props=new Map([['HQ_ADMIN_PIN','fixture-password']]),cache=new Map(),books=new Map(),state={reads:0};
const context={console,Date,Map,Set,Error,JSON,Number,String,Math,Object,Array,RegExp,isNaN,
 Utilities:{getUuid:()=>crypto.randomUUID(),DigestAlgorithm:{SHA_256:'sha256'},computeDigest:(_,s)=>crypto.createHash('sha256').update(s).digest(),base64EncodeWebSafe:b=>Buffer.from(b).toString('base64url'),formatDate:d=>d.toISOString().slice(0,19).replace('T',' ')},
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)||null,setProperty:(k,v)=>props.set(k,v),deleteProperty:k=>props.delete(k),getProperties:()=>Object.fromEntries(props)})},
 CacheService:{getScriptCache:()=>({get:k=>cache.get(k)||null,put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})},
 LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
 Sheets:{Spreadsheets:{Values:{get:(id,range,options)=>{state.reads++;assert.equal(options.valueRenderOption,'UNFORMATTED_VALUE');assert.equal(options.dateTimeRenderOption,'FORMATTED_STRING');if(!books.has(id))throw Error('source unavailable');return {values:books.get(id).getSheetByName(range.slice(1,-1)).getDataRange().getValues()};}}}}
};vm.createContext(context);vm.runInContext(code,context);const stores=vm.runInContext('HQ_STORES',context);
const orderHeaders=['접수ID','점포ID','주문번호','예약일자','예상총액','상태','접수시간','메뉴제공시간','고객명','연락처뒤4자리','고객요청사항'];
const lineHeaders=['접수ID','메뉴명','수량','금액','순번','옵션JSON'];
const table=(h,objects)=>({getDataRange:()=>({getValues:()=>[h,...objects.map(o=>h.map(k=>o[k]??''))]})});
function fixture(store,orders,lines=[]){books.set(store.book,{getSheetByName:n=>n==='선주문_접수'?table(orderHeaders,orders):n==='선주문_상세'?table(lineHeaders,lines):null});}
stores.forEach(s=>fixture(s,[]));
const a={'접수ID':'a','점포ID':'pangyo','주문번호':'LAG001','예약일자':'2026-11-29','예상총액':200000,'상태':'신규','접수시간':'2026-11-20 11:00:00','고객명':'fixture','연락처뒤4자리':'0042'};
fixture(stores[0],[a,{...a,'접수ID':'deleted','예상총액':999999,'상태':'삭제'},{...a,'접수ID':'foreign','점포ID':'dogok','예상총액':777777},{...a,'접수ID':'checked','예상총액':100000,'상태':'확인'}],[{'접수ID':'a','메뉴명':'fixture-menu','수량':2,'금액':200000,'순번':1,'옵션JSON':JSON.stringify([{name:'fixture-side',groupName:'side',totalQuantity:2}])}]);
fixture(stores[1],[{...a,'접수ID':'b','점포ID':'spc-square','예상총액':500000,'상태':'확인'}]);
const filter={from:'2026-11-01',to:'2026-11-30'};
assert.throws(()=>context.hqDashboard('',filter),/AUTH_REQUIRED/);assert.equal(state.reads,0,'unauthorized request must not read orders');
assert.throws(()=>context.hqSignIn('wrong'),/비밀번호/);const session=context.hqSignIn('fixture-password');assert(session.expiresAt>Date.now()+15*3600000);
let d=context.hqDashboard(session.token,filter);assert.equal(d.summary.amount,800000);assert.equal(d.summary.count,3);assert.equal(d.summary.unread,1);assert.equal(d.summary.average,266667);assert.equal(d.ranking[0].id,'spc-square');assert.equal(d.trend.length,30);assert.equal(d.trend.find(x=>x.date==='2026-11-29').amount,800000);assert.equal(d.summary.invalidAmounts,0);
assert.equal(context.hqDashboard(session.token,{...filter,state:'신규'}).summary.count,1);
assert.equal(context.hqDashboard(session.token,{...filter,store:'pangyo'}).summary.amount,300000);
assert.equal(context.hqDashboard(session.token,{from:'2026-11-20',to:'2026-11-20',basis:'submitted'}).summary.count,3);
assert.equal(context.hqDashboard(session.token,{from:'2026-11-20',to:'2026-11-20'}).summary.count,0);
assert.throws(()=>context.hqDashboard(session.token,{...filter,from:'2026-02-30'}),/日|날짜/);assert.throws(()=>context.hqDashboard(session.token,{...filter,from:'2024-01-01'}),/366/);
const detail=context.hqOrderDetail(session.token,'pangyo','a');assert.equal(detail.lines.length,1);assert.equal(detail.lines[0].options[0].quantity,2);assert.equal(detail.phone,'0042');assert.throws(()=>context.hqOrderDetail(session.token,'dogok','a'),/삭제|조회/);assert.throws(()=>context.hqOrderDetail(session.token,'pangyo','deleted'),/삭제|조회/);
books.delete(stores[2].book);d=context.hqDashboard(session.token,filter);assert.equal(d.failures.length,1);assert.equal(d.failures[0].id,'yangjae');assert.equal(d.loadedStores.length,6);assert.equal(d.summary.amount,800000);
fixture(stores[2],Array.from({length:51},(_,i)=>({...a,'접수ID':'many-'+i,'점포ID':'yangjae','예상총액':1000})));d=context.hqDashboard(session.token,{...filter,store:'yangjae',page:2});assert.equal(d.summary.count,51);assert.equal(d.summary.amount,51000);assert.equal(d.orders.length,1);assert.equal(d.pages,2);
fixture(stores[2],[{...a,'점포ID':'yangjae','예상총액':'broken'}]);d=context.hqDashboard(session.token,{...filter,store:'yangjae'});assert.equal(d.summary.invalidAmounts,1);assert.equal(d.summary.amount,0);assert.equal(d.orders[0].amount,null);
assert.equal(context.hqDashboard(session.token,{from:'2026-01-01',to:'2026-11-30'}).trendUnit,'month');
context.hqSignOut(session.token);assert.throws(()=>context.hqDashboard(session.token,filter),/AUTH_REQUIRED/);
const expired=context.hqSignIn('fixture-password');props.set('HQ_SESSION_'+context.hqHash_(expired.token),String(Date.now()-1));assert.throws(()=>context.hqOrderDetail(expired.token,'pangyo','a'),/AUTH_REQUIRED/);
for(let i=0;i<10;i++)assert.throws(()=>context.hqSignIn('wrong'),/비밀번호/);assert.throws(()=>context.hqSignIn('fixture-password'),/15분/);
assert(!/\.setValues?\(|\.clearContent\(|\.deleteRows?\(|\.appendRow\(/.test(code),'HQ must not mutate store sheets');
console.log('PASS: auth before reads, expiry/logout/lockout, deleted and foreign-store exclusion, amount/count/average/ranking/trend, date validation, date basis, partial failures, details, pagination, invalid amounts, read-only access, syntax');
