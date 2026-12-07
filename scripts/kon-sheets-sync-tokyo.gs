/**
 * KON CLUB — 20/12 · Klaus + Tokyo Godfathers.
 * Agregar como archivo independiente en el Apps Script de FECHAS.
 * No reemplaza el script de correo ni los triggers de ediciones anteriores.
 * Ejecutar instalarSincronizacionKonTokyo una vez después de guardar
 * KON_TOKYO_SYNC_TOKEN en las propiedades privadas del proyecto.
 */
const KON_TOKYO = Object.freeze({
  api:'https://ogrzuiwlyfobhtknjuzu.supabase.co/functions/v1/kon-tickets',
  spreadsheetId:'1DZ_yhLnzOVMHhBhsI_3x2QlLzcKcceDddyCjDDbGC7o',
  tab:'KON CLUB: (Alimme) 20.12 - Tokyo Godfathers & Klaus',
  headers:['ID_PEDIDO','EMAIL','ESTADO','ORIGEN','ULTIMO_CAMBIO','CODIGO','LLEGO_POR_PUBLICIDAD','ES_PRIMERA_VEZ']
});
function konTokyoSheet_(){
  const s=SpreadsheetApp.openById(KON_TOKYO.spreadsheetId).getSheetByName(KON_TOKYO.tab);
  if(!s)throw new Error('Pestaña no encontrada: '+KON_TOKYO.tab);
  if(s.getRange(1,13,1,8).getValues()[0].some((v,i)=>String(v)!==KON_TOKYO.headers[i]))throw new Error('Encabezados M:T incorrectos');
  return s;
}
function konTokyoApi_(route,payload){
  const token=PropertiesService.getScriptProperties().getProperty('KON_TOKYO_SYNC_TOKEN');
  if(!/^[0-9a-f]{64}$/.test(token||''))throw new Error('Falta KON_TOKYO_SYNC_TOKEN');
  const options={method:payload?'post':'get',headers:{'x-kon-sheet-token':token,'x-kon-sheet-tab':encodeURIComponent(KON_TOKYO.tab)},contentType:'application/json',muteHttpExceptions:true};
  if(payload)options.payload=JSON.stringify(payload);
  const r=UrlFetchApp.fetch(KON_TOKYO.api+'/'+route,options);
  let d;try{d=JSON.parse(r.getContentText())}catch(e){throw new Error('Respuesta inválida de Kon API: '+r.getResponseCode())}
  if(r.getResponseCode()>=300||!d.ok)throw new Error(route+': '+(d.error||r.getResponseCode()));
  return d;
}
function konTokyoText_(v){const t=String(v||'');return /^[=+\-@\t\r\n]/.test(t.trimStart())?"'"+t:t}
function konTokyoState_(v){return ({pending:'PENDIENTE',verified:'VERIFICADO',rejected:'RECHAZADO',cancelled:'CANCELADO',courtesy:'CORTESIA'})[v]||'PENDIENTE'}
function konTokyoAmount_(v){if(typeof v==='number')return Math.round(v);const x=String(v||'').trim().replace(/[^0-9,.-]/g,'');return x?Math.round(Number(x.replace(/\./g,'').replace(',','.'))):null}
function instalarSincronizacionKonTokyo(){
  const s=konTokyoSheet_();const d=konTokyoApi_('sync-export');
  if(d.tab_title!==KON_TOKYO.tab)throw new Error('Destino incorrecto');
  const ss=s.getParent();
  const existing=ScriptApp.getProjectTriggers();
  if(!existing.some(t=>t.getHandlerFunction()==='sincronizarKonTokyo'))ScriptApp.newTrigger('sincronizarKonTokyo').timeBased().everyMinutes(5).create();
  if(!existing.some(t=>t.getHandlerFunction()==='konTokyoOnEdit'))ScriptApp.newTrigger('konTokyoOnEdit').forSpreadsheet(ss).onEdit().create();
  sincronizarKonTokyo();
}
function verificarSincronizacionKonTokyo(){
 const d=konTokyoApi_('sync-export');
 if(d.tab_title!==KON_TOKYO.tab)throw new Error('Destino incorrecto');
 console.log('Conexión OK · pedidos: '+d.orders.length);
}
function sincronizarKonTokyo(){
 const lock=LockService.getScriptLock();if(!lock.tryLock(25000))return;
 try{
  const s=konTokyoSheet_(),d=konTokyoApi_('sync-export');
  if(d.tab_title!==KON_TOKYO.tab)throw new Error('Destino incorrecto');
  const count=s.getMaxRows()-1;
  const left=s.getRange(2,1,count,6).getValues(), meta=s.getRange(2,13,count,8).getValues();
  const map=new Map(), free=[], deleted=new Set(d.deleted_order_ids||[]);
  for(let i=0;i<count;i++){
   const id=String(meta[i][0]||'').trim();
   if(id&&deleted.has(id)){
    if(String(meta[i][3]).toUpperCase()!=='WEB')throw new Error('ID borrado en fila no WEB: '+(i+2));
    s.getRange(i+2,1,1,6).clearContent();s.getRange(i+2,13,1,8).clearContent();free.push(i+2);continue;
   }
   if(id){if(map.has(id))throw new Error('ID duplicado en filas '+map.get(id)+' y '+(i+2));map.set(id,i+2)}
   else if(left[i].every(v=>v===''||v===null)&&meta[i].every(v=>v===''||v===null))free.push(i+2);
  }
  for(const o of d.orders||[]){
   if(!o.id||deleted.has(o.id))continue;
   let row=map.get(o.id);const isNew=!row;
   if(!row){row=free.shift();if(!row){s.insertRowsAfter(s.getMaxRows(),1);row=s.getMaxRows()}map.set(o.id,row)}
   const old=s.getRange(row,1,1,6).getValues()[0];
   const oldMeta=s.getRange(row,13,1,8).getValues()[0];
   const active=!['cancelled','rejected'].includes(o.status);
   const payment=o.received!==null&&o.received!==undefined?Number(o.received):'';
   const vals=[konTokyoText_(o.name),active?(o.tokyo_godfathers||''):'',active?(o.double||''):'',active?(o.post||''):'',active?(o.fanzine||''):'',payment];
   const state=konTokyoState_(o.status);
   const newMeta=[o.id,konTokyoText_(o.email),state,'WEB',oldMeta[4]||new Date(),o.code,o.from_promoted_reel===true?'SÍ':'NO',o.first_time===true?'SÍ':o.first_time===false?'NO':''];
   if(isNew||vals.some((v,i)=>String(v)!==String(old[i]))||newMeta.some((v,i)=>i!==4&&String(v)!==String(oldMeta[i]))){
    newMeta[4]=new Date();
    s.getRange(row,1,1,6).setValues([vals]);s.getRange(row,13,1,8).setValues([newMeta]);s.getRange(row,6).setNumberFormat('"$"#,##0');
   }
   if(o.status!=='cancelled'&&o.sheet_row_key!==KON_TOKYO.tab+':'+row)konTokyoApi_('sync-ack',{order_id:o.id,row});
  }
  // Solo se reportan totales de filas manuales, nunca nombres o emails.
  const a=s.getRange(2,1,s.getMaxRows()-1,6).getValues(),m=s.getRange(2,13,s.getMaxRows()-1,3).getValues();
  const sums={general:0,post:0,fanzine:0,legacy_rows:0};
  a.forEach((v,i)=>{if(!v[0]||m[i][0]||['RECHAZADO','CANCELADO'].includes(String(m[i][2]).toUpperCase()))return;
   const nums=v.slice(1,5).map(x=>x===''?0:Number(x));if(nums.some(x=>!Number.isInteger(x)||x<0||x>100))throw new Error('Cantidad manual inválida en fila '+(i+2));
   sums.general+=nums[0]+nums[1];sums.post+=nums[2];sums.fanzine+=nums[3];sums.legacy_rows++;
  });
  konTokyoApi_('sync-inventory',sums);console.log('KON Tokyo: '+(d.orders||[]).length+' pedidos sincronizados');
 }finally{lock.releaseLock()}
}
function konTokyoOnEdit(e){
 if(!e||!e.range)return;const r=e.range,s=r.getSheet();
 if(s.getName()!==KON_TOKYO.tab||r.getRow()<2||r.getColumn()!==15||r.getNumRows()!==1||r.getNumColumns()!==1)return;
 const id=String(s.getRange(r.getRow(),13).getValue()||'');if(!id)return;
 const status=({VERIFICADO:'verified',RECHAZADO:'rejected',CORTESIA:'courtesy',CANCELADO:'cancelled'})[String(r.getValue()).trim().toUpperCase()];
 if(!status)return;
 const lock=LockService.getScriptLock();if(!lock.tryLock(15000)){r.setValue(e.oldValue||'PENDIENTE');return}
 try{
  const amount=konTokyoAmount_(s.getRange(r.getRow(),6).getValue());
  if(status==='verified'&&(!Number.isInteger(amount)||amount<=0))throw new Error('Completá el importe acreditado en PAGO (F)');
  let actor='';try{actor=e.user?.getEmail()||Session.getActiveUser().getEmail()||''}catch(err){}
  konTokyoApi_('sync-review',{order_id:id,status,amount_received_ars:status==='verified'?amount:null,bank_checked:status==='verified',actor_email:actor,note:''});
  r.clearNote();
 }catch(err){r.setValue(e.oldValue||'PENDIENTE');r.setNote('No sincronizado: '+err.message);throw err}finally{lock.releaseLock()}
}
