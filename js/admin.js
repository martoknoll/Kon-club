(()=>{
"use strict";
const config=window.KON_SUPABASE;
const authLib=window.supabase;
const $=(id)=>document.getElementById(id);
if(!config||!authLib){
 $("loginMessage").textContent="No pudimos cargar la conexión de Supabase. Recargá la página.";
 return;
}
const client=authLib.createClient(config.url,config.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
let session=null;
let orders=[];
$("environmentFilter").value=new URL(window.location.href).searchParams.get("environment")==="test"?"test":"real";
const EDITION_LABELS={"tokyo-godfathers-klaus":"KLAUS × TOKYO GODFATHERS · 20/12","snatch-trainspotting":"SNATCH × TRAINSPOTTING · 06/12",primetime:"PRIMETIME × TONY · 22/11"};
const currentEdition=()=>String($("eventFilter").value||"tokyo-godfathers-klaus");
const editionQuery=()=>"?event="+encodeURIComponent(currentEdition());
$("eventFilter").value=Object.hasOwn(EDITION_LABELS,new URL(location.href).searchParams.get("event"))?new URL(location.href).searchParams.get("event"):"tokyo-godfathers-klaus";
let extraSelection=null;
let selection=null;
let deleteSelection=null;
let busy=false;
const currency=(n)=>"$"+Number(n||0).toLocaleString("es-AR");
const date=(s)=>s?new Intl.DateTimeFormat("es-AR",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(s)):"—";
const label=(status)=>({pending:"PENDIENTE",verified:"VERIFICADO",rejected:"RECHAZADO",courtesy:"CORTESÍA",cancelled:"CANCELADO"})[status]||status;
function notice(message){
 $("notification").textContent=message;
 $("notification").hidden=false;
 window.setTimeout(()=>$("notification").hidden=true,4700);
}
function el(name,text,cls){
 const e=document.createElement(name);
 if(text!==undefined&&text!==null)e.textContent=String(text);
 if(cls)e.className=cls;
 return e;
}
async function call(path,options={}){
 if(!session?.access_token)throw new Error("Sesión no iniciada.");
 const response=await fetch(config.functionUrl+"/"+path,{
  ...options,
  headers:{apikey:config.publishableKey,Authorization:"Bearer "+session.access_token,...(options.headers||{})}
 });
 let data;
 try{data=await response.json()}catch(_err){throw new Error("Respuesta inválida del servidor.");}
 if(!response.ok||!data.ok){
  if(response.status===401)throw new Error("Tu cuenta todavía no tiene permiso para administrar Kon Club.");
  throw new Error(data.error||"No se pudo completar la operación.");
 }
 return data;
}
function konLocalDate(iso){
 if(!iso)return null;
 const date=new Date(iso);
 if(!Number.isFinite(date.getTime()))return null;
 const parts=new Intl.DateTimeFormat("en-GB",{
  timeZone:"America/Argentina/Buenos_Aires",year:"numeric",month:"2-digit",day:"2-digit"
 }).formatToParts(date);
 const get=t=>parts.find(p=>p.type===t)?.value||"";
 return get("year")+"-"+get("month")+"-"+get("day");
}
function plannedDateText(value){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
 const d=new Date(value+"T12:00:00Z");
 return new Intl.DateTimeFormat("es-AR",{
  timeZone:"UTC",weekday:"long",day:"numeric",month:"long",year:"numeric"
 }).format(d);
}
async function loadPlannedDates(){
 const list=$("plannedDates");
 if(!list)return;
 try{
  const response=await call("planned-dates");
  list.replaceChildren();
  const dates=Array.isArray(response.planned_dates)?response.planned_dates:[];
  if(!dates.length){
   list.appendChild(el("p","Todavía no hay fechas registradas.","empty"));
  }
  dates.forEach(item=>{
   const card=el("article",null,"planned-card");
   block(card,"small","FECHA RESERVADA · SIN PUBLICAR");
   block(card,"h3",plannedDateText(item.event_date));
   block(card,"p",item.film_title||"PELÍCULA POR DEFINIR");
   block(card,"p",item.starts_at?
     "Horario: "+new Intl.DateTimeFormat("es-AR",{timeZone:"America/Argentina/Buenos_Aires",hour:"2-digit",minute:"2-digit"}).format(new Date(item.starts_at)):
     "HORARIO PENDIENTE");
   block(card,"p",item.flyer_url?"FLYER ASIGNADO":"FLYER PENDIENTE");
   list.appendChild(card);
  });
  const active=response.current_event;
  const realDate=konLocalDate(active?.starts_at);
  const note=$("plannedConflict");
  if(note){
   note.hidden=!realDate;
   if(realDate){
    note.textContent="EDICIÓN EN CURSO · "+
      plannedDateText(realDate)+
      ": las entradas se venden mediante el formulario anterior de Kon Club. "+
      "Esta función se gestiona por separado de las fechas tentativas que aparecen arriba. "+
      "El checkout nuevo sigue cerrado y no se enviarán recordatorios desde este sistema a los compradores del formulario anterior.";
   }
  }
 }catch(err){
  list.replaceChildren(el("p",
   "No se pudieron consultar las próximas fechas. "+
   (err instanceof Error?err.message:"Reintentá más tarde."),"empty"));
 }
}
async function loadInventorySummary(){
 const target=$("inventoryCards");
 if(!target)return;
 try{
  const response=await call("inventory-summary"+editionQuery());
  target.replaceChildren();
  const clock=response.legacy_last_synced_at?
   date(response.legacy_last_synced_at):"AÚN NO RECIBIDA";
  const state=$("inventorySyncState");
  state.textContent=response.web_only
    ?"CUPOS CONTROLADOS EN SUPABASE · SIN FORMULARIO PARALELO"
    :(response.legacy_fresh
    ?"SINCRONIZACIÓN ACTIVA · "+clock
    :"SINCRONIZACIÓN PENDIENTE / ANTIGUA · "+clock);
  if(response.web_only&&currentEdition()==="primetime"){
    const room=el("article",null,"inventory-card");
    block(room,"small","SALA / CAPACIDAD COMPARTIDA");
    block(room,"strong",String(response.shared_room_remaining||0)+" LUGARES LIBRES");
    block(room,"p","Las entradas individuales y dobles comparten un máximo de 100 asistentes, con 2 lugares de margen preventivo.");
    target.appendChild(room);
  }
  (response.products||[]).forEach(p=>{
   const card=el("article",null,"inventory-card");
   block(card,"small",p.label);
   block(card,"strong",p.remaining===null?"CAPACIDAD PENDIENTE":String(p.remaining)+" DISPONIBLES");
   block(card,"p","Formulario anterior: "+p.legacy);
   block(card,"p","Checkout nuevo: "+p.web);
   block(card,"p","Margen preventivo: "+(p.buffer||0));
   block(card,"p","Capacidad total: "+(p.capacity===null?"SIN CONFIGURAR":p.capacity));
   target.appendChild(card);
  });
  if((!response.web_only&&!response.legacy_fresh)||!response.inventory_configured){
   const warning=el("p","CHECKOUT NUEVO BLOQUEADO · "+
     (!response.web_only&&!response.legacy_fresh?"Actualizá la sincronización real de Sheets. ":"")+
     (!response.inventory_configured?"Falta establecer los cupos totales.":""),
    "inventory-warning");
   target.appendChild(warning);
  }
 }catch(err){
  target.replaceChildren(el("p",
   "No se pudo consultar el inventario. "+
   (err instanceof Error?err.message:"Reintentá más tarde."),"inventory-warning"));
  $("inventorySyncState").textContent="NO DISPONIBLE";
 }
}
async function loadOrders(){
 $("orders").replaceChildren(el("p","Cargando pedidos...","empty"));
 try{
  const data=await call("orders?environment="+encodeURIComponent($("environmentFilter").value)+"&event="+encodeURIComponent(currentEdition()));
  orders=Array.isArray(data.orders)?data.orders:[];
  $("signin").hidden=true;
  $("dashboard").hidden=false;
  draw();
  void loadPlannedDates();
  void loadInventorySummary();
 }catch(err){
  $("dashboard").hidden=true;
  $("signin").hidden=false;
  $("loginMessage").textContent=err instanceof Error?err.message:"No se pudo ingresar.";
  notice("No se pudo cargar el panel.");
 }
}
async function updateSession(){
 const result=await client.auth.getSession();
 session=result.data.session;
 if(session){await loadOrders()}
 else{$("signin").hidden=false;$("dashboard").hidden=true}
}
let magicLinkLocked=false;
$("loginForm").addEventListener("submit",async(event)=>{
 event.preventDefault();
 if(magicLinkLocked)return;
 const button=$("loginForm").querySelector("button");
 const email=String(new FormData(event.currentTarget).get("email")||"").trim();
 if(!email)return;
 button.disabled=true;
 $("loginMessage").textContent="Enviando enlace de acceso...";
 try{
  // Reuse an existing authenticated session instead of consuming another OTP.
  const {data:{session:existing}}=await client.auth.getSession();
  if(existing?.access_token){
   session=existing;
   await loadOrders();
   return;
  }
  const redirectTo=new URL("admin.html",window.location.href).href;
  const {error}=await client.auth.signInWithOtp({email,options:{emailRedirectTo:redirectTo,shouldCreateUser:true}});
  if(error)throw error;
  $("loginMessage").textContent="Revisá tu email: ya enviamos el enlace. No hace falta pedir otro.";
  magicLinkLocked=true;
  button.textContent="ENLACE SOLICITADO ✓";
 }catch(err){
  const message=err instanceof Error?err.message:"No pudimos enviar el email.";
  const limited=String(message).toLowerCase().includes("rate limit")||
    String(err?.status)==="429"||String(err?.code).includes("over_email_send_rate_limit");
  if(limited){
   $("loginMessage").textContent="Supabase alcanzó el límite de correos. No solicites más enlaces por ahora; intentá nuevamente en aproximadamente una hora. Si ya ingresaste, usá el mismo navegador donde tenés la sesión abierta.";
   magicLinkLocked=true;
   button.textContent="LÍMITE DE CORREOS ALCANZADO";
  }else{
   $("loginMessage").textContent=message;
  }
 }finally{button.disabled=magicLinkLocked}
});
$("signout").addEventListener("click",async()=>{
 await client.auth.signOut();
 session=null;
 $("dashboard").hidden=true;
 $("signin").hidden=false;
 $("loginMessage").textContent="Sesión cerrada.";
});
$("refresh").addEventListener("click",()=>loadOrders());
$("openTestCheckout").addEventListener("click",()=>window.location.assign("./checkout-test.html"));
$("statusFilter").addEventListener("change",draw);
$("environmentFilter").addEventListener("change",()=>{ $("statusFilter").value="all"; loadOrders(); });
$("eventFilter").addEventListener("change",()=>{ $("statusFilter").value="all";history.replaceState(null,"",location.pathname+"?event="+encodeURIComponent(currentEdition()));loadOrders(); });
function block(parent,tag,text,cls){
 const e=el(tag,text,cls);parent.append(e);return e;
}
function draw(){
 const isTest=$("environmentFilter").value==="test";
 $("adminContext").textContent=isTest?"MODO PRUEBA · PEDIDOS FICTICIOS":"PEDIDOS REALES · "+EDITION_LABELS[currentEdition()];
 $("syncHint").textContent=isTest?"Sincronización aislada: solo la copia de prueba":"Sincronización con Kon Club: FECHAS";
 const shown=orders.filter(o=>$("statusFilter").value==="all"||o.status===$("statusFilter").value);
 $("statTotal").textContent=String(orders.length);
 $("statPending").textContent=String(orders.filter(o=>o.status==="pending").length);
 $("statVerified").textContent=String(orders.filter(o=>o.status==="verified").length);
 $("statRevenue").textContent=currency(orders.filter(o=>o.status==="verified").reduce((sum,o)=>sum+Number(o.amount_received_ars||0),0));
 const list=$("orders");list.replaceChildren();
 if(!shown.length){
  list.appendChild(el("p",orders.length?"No hay pedidos con este estado.":"Todavía no hay pedidos registrados.","empty"));
  return;
 }
 shown.forEach(order=>{
  const card=el("article",null,"order");
  const buyer=el("div");
  block(buyer,"small",order.order_code+" · "+date(order.created_at));
  block(buyer,"h3",order.full_name);
  block(buyer,"p",order.email);
  block(buyer,"p",order.instagram||"");
  const types=el("div");
  block(types,"small","TU PEDIDO");
  const details=Array.isArray(order.kon_order_lines)?order.kon_order_lines:[];
  details.forEach(line=>{
   block(types,"p",String(line.quantity)+" × "+(line.kon_products?.label||"Producto"));
  });
  const cost=el("div");
  block(cost,"small","IMPORTE");
  block(cost,"strong",currency(order.amount_expected_ars));
  cost.appendChild(el("div",label(order.status),"status "+order.status));
  if(order.amount_received_ars!==null)block(cost,"p","Acreditado: "+currency(order.amount_received_ars));
  const actions=el("div");
  if(order.proof_received_at){
   const proof=el("button","VER COMPROBANTE ↗");
   proof.type="button";
   proof.addEventListener("click",()=>openProof(order.id));
   actions.appendChild(proof);
  }else block(actions,"small","SIN COMPROBANTE");
  if(order.status==="pending"){
   const review=el("button","REVISAR PAGO →");
   review.type="button";
   review.addEventListener("click",()=>openReview(order));
   actions.appendChild(review);
  }
  if(!isTest&&["snatch-trainspotting","tokyo-godfathers-klaus"].includes(currentEdition())&&
    ["pending","verified","courtesy"].includes(order.status)&&
    (order.kon_order_lines||[]).some(l=>["double","trainspotting","tokyo-godfathers","post"].includes(l.kon_products?.slug))){
   const add=el("button","SUMAR ENTRADAS +");
   add.type="button";
   add.addEventListener("click",()=>openExtra(order));
   actions.appendChild(add);
  }
  if(order.source==="web"){
    const remove=el("button","ELIMINAR RESERVA","delete-order-btn");
    remove.type="button";
    remove.addEventListener("click",()=>openDelete(order));
    actions.appendChild(remove);
  }
  card.append(buyer,types,cost,actions);
  list.appendChild(card);
 });
}
function openExtra(order){
 extraSelection=order;
 $("extraTitle").textContent="SUMAR ENTRADAS · "+order.order_code;
 $("extraDetails").replaceChildren(
  reviewText("Comprador",order.full_name),
  reviewText("Importe original (sin cambios)",currency(order.amount_expected_ars))
 );
 const select=$("extraProduct");
 select.replaceChildren();
 (order.kon_order_lines||[]).forEach(line=>{
  const slug=line.kon_products?.slug;
  if(!["double","trainspotting","tokyo-godfathers","post"].includes(slug))return;
  const option=document.createElement("option");
  option.value=slug;
  option.textContent=(line.kon_products?.label||slug)+" · "+line.quantity+" actuales";
  select.appendChild(option);
 });
 $("extraQuantity").value="1";
 updateExtraPreview();
 $("extraDialog").showModal();
}
function closeExtra(){
 $("extraDialog").close();
 extraSelection=null;
}
function updateExtraPreview(){
 const line=(extraSelection?.kon_order_lines||[]).find(l=>l.kon_products?.slug===$("extraProduct").value);
 const extra=Number($("extraQuantity").value);
 $("extraPreview").textContent=line&&Number.isInteger(extra)&&extra>0&&extra<=20
  ?"Esta entrada pasa de "+line.quantity+" a "+(line.quantity+extra)+" para esta persona."
  :"Ingresá una cantidad entre 1 y 20.";
}
$("closeExtra").addEventListener("click",closeExtra);
$("cancelExtra").addEventListener("click",closeExtra);
$("extraProduct").addEventListener("change",updateExtraPreview);
$("extraQuantity").addEventListener("input",updateExtraPreview);
$("extraForm").addEventListener("submit",async(event)=>{
 event.preventDefault();
 if(busy||!extraSelection||!$("extraForm").reportValidity())return;
 const slug=$("extraProduct").value;
 const line=(extraSelection.kon_order_lines||[]).find(l=>l.kon_products?.slug===slug);
 const qty=Number($("extraQuantity").value);
 if(!line||!Number.isInteger(qty)||qty<1||qty>20)return;
 busy=true;$("saveExtra").disabled=true;
 try{
  const response=await call("admin-add-tickets",{
   method:"POST",headers:{"Content-Type":"application/json"},
   body:JSON.stringify({
    order_id:extraSelection.id,event:currentEdition(),environment:$("environmentFilter").value,
    product_slug:slug,extra_qty:qty,expected_quantity:line.quantity
   })
  });
  closeExtra();
  notice(qty+" entrada"+(qty===1?"":"s")+" adicional"+(qty===1?"":"es")+" registrada"+(qty===1?"":"s")+". Se actualizará la planilla con la próxima sincronización.");
  await loadOrders();
 }catch(error){
  const msg=String(error?.message||"");
  notice(({not_enough_capacity:"No quedan cupos suficientes.",stale_quantity:"La cantidad del pedido cambió. Actualizá el panel e intentá de nuevo.",order_not_editable:"Este pedido ya no permite agregar entradas.",order_expired:"El pedido está vencido.",quantity_limit:"Supera el límite de entradas por producto."})[msg]||msg||"No se pudieron sumar entradas.");
 }finally{busy=false;$("saveExtra").disabled=false;}
});
function canConfirmDelete(){
 return Boolean(deleteSelection&&!busy&&$("deleteChecked").checked&&
  $("deleteCode").value.trim().toUpperCase()===deleteSelection.order_code);
}
function updateDeleteState(){$("confirmDelete").disabled=!canConfirmDelete();}
function openDelete(order){
 deleteSelection=order;
 $("deleteChecked").checked=false;
 $("deleteCode").value="";
 $("deleteCode").placeholder=order.order_code;
 $("deletePaidWarning").hidden=order.status!=="verified"&&Number(order.amount_received_ars||0)===0;
 updateDeleteState();
 $("deleteDetails").replaceChildren(
  reviewText("Código",order.order_code),
  reviewText("Comprador",order.full_name),
  reviewText("Entradas",(order.kon_order_lines||[]).map(l=>l.quantity+" × "+(l.kon_products?.label||"Producto")).join(" · ")||"Sin productos"),
  reviewText("Estado",label(order.status)),
  reviewText("Importe marcado como recibido",currency(order.amount_received_ars))
 );
 $("deleteDialog").showModal();
}
function closeDelete(){
 $("deleteDialog").close();
 deleteSelection=null;
}
$("closeDelete").addEventListener("click",closeDelete);
$("cancelDelete").addEventListener("click",closeDelete);
$("deleteChecked").addEventListener("change",updateDeleteState);
$("deleteCode").addEventListener("input",updateDeleteState);
$("confirmDelete").addEventListener("click",async()=>{
 if(!canConfirmDelete())return;
 const target=deleteSelection;
 busy=true;
 updateDeleteState();
 try{
  const response=await call("delete-order",{method:"POST",headers:{"Content-Type":"application/json"},
   body:JSON.stringify({
    order_id:target.id,environment:$("environmentFilter").value,event:currentEdition(),
    confirmation:true,reason:"test_record",confirm_code:target.order_code,
    confirm_no_real_payment:true
   })});
  closeDelete();
  notice(response.sheet_cleanup_pending?"Test eliminado; la planilla se limpiará al sincronizar.":"Test eliminado.");
  await loadOrders();
 }catch(error){notice(error instanceof Error?error.message:"No se pudo eliminar esta reserva.");}
 finally{busy=false;updateDeleteState();}
});
async function openProof(id){
 try{
  const response=await call("proof-link?order_id="+encodeURIComponent(id)+"&environment="+encodeURIComponent($("environmentFilter").value)+"&event="+encodeURIComponent(currentEdition()));
  const parsed=new URL(response.url);
  if(parsed.protocol!=="https:"||parsed.hostname!==new URL(config.url).hostname)throw new Error("URL del comprobante no válida.");
  window.open(response.url,"_blank","noopener,noreferrer");
 }catch(err){notice(err instanceof Error?err.message:"No se pudo abrir el comprobante.")}
}
function reviewText(label,value){
 const p=el("p");
 p.append(el("strong",label+": "),document.createTextNode(String(value)));
 return p;
}
function openReview(order){
 selection=order;
 $("reviewTitle").textContent=($("environmentFilter").value==="test"?"PRUEBA · ":"PEDIDO ")+order.order_code;
 const isTest=$("environmentFilter").value==="test";
 $("reviewAction").querySelector('[value="verified"]').disabled=isTest;
 $("reviewAction").value=isTest?"courtesy":"verified";
 $("receivedAmount").value=String(order.amount_expected_ars);
 $("reviewNote").value="";
 $("bankChecked").checked=false;
 const box=$("reviewDetails");box.replaceChildren();
 box.append(reviewText("Comprador",order.full_name));
 box.append(reviewText("Esperado",currency(order.amount_expected_ars)));
 box.append(reviewText("Comprobante",order.proof_received_at?"Subido; verificalo y revisá el banco":"No recibido"));
 box.append(reviewText("Estado actual",label(order.status)));
 updateReviewForm();
 $("reviewDialog").showModal();
}
function updateReviewForm(){
 const verified=$("reviewAction").value==="verified" && $("environmentFilter").value!=="test";
 $("receivedLabel").hidden=!verified;
 $("receivedAmount").required=verified;
 $("bankChecked").required=verified;
 $("bankChecked").parentElement.hidden=!verified;
}
$("reviewAction").addEventListener("change",updateReviewForm);
function closeReview(){$("reviewDialog").close();selection=null}
$("closeDialog").addEventListener("click",closeReview);
$("cancelReview").addEventListener("click",closeReview);
$("reviewForm").addEventListener("submit",async(event)=>{
 event.preventDefault();
 if(busy||!selection)return;
 if(!$("reviewForm").reportValidity())return;
 const action=$("reviewAction").value;
 if(action==="verified"&&$("environmentFilter").value==="test"){
  notice("Los pedidos ficticios no se marcan como pagados. Elegí CORTESÍA.");
  return;
 }
 if(action==="verified"&&!$("bankChecked").checked){notice("Tenés que verificar la acreditación antes de aprobar.");return;}
 const amount=Number($("receivedAmount").value);
 const payload={order_id:selection.id,status:action,note:$("reviewNote").value,environment:$("environmentFilter").value,event:currentEdition()};
 if(action==="verified"){payload.amount_received_ars=amount;payload.bank_checked=$("bankChecked").checked;}
 busy=true;$("saveReview").disabled=true;
 try{
  const result=await call("review"+editionQuery(),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  closeReview();
  if(["verified","courtesy"].includes(action)){
   notice(result.email_queued
    ? "Pedido aprobado. Confirmación en cola: el servicio de correo la enviará automáticamente."
    : "Pedido actualizado. Esta edición no tiene un correo de confirmación programado.");
  }else notice("Pedido actualizado.");
  await loadOrders();
 }catch(err){notice(err instanceof Error?err.message:"No se pudo actualizar el pedido.");}
 finally{busy=false;$("saveReview").disabled=false;}
});

let pairingMode="real";
function openPairDialog(mode){
 pairingMode=mode;
 const test=mode==="test";
 $("pairTitle").textContent=test?"PRUEBA DE GOOGLE SHEETS":"CONECTAR GOOGLE SHEETS";
 $("pairDescription").textContent=test
  ?"Este token SOLO conecta la copia de prueba: nunca modifica Kon Club: FECHAS. Guardalo como KON_TEST_SYNC_TOKEN en las Propiedades de secuencia de comandos del Apps Script de la COPIA."
  :"Este token conecta la edición seleccionada en Kon Club: FECHAS. Generar una nueva clave invalida la sincronización de esa edición hasta actualizar Apps Script.";
 $("pairScriptLink").href=test
  ?"https://github.com/martoknoll/Kon-club/blob/feature/checkout-transferencias/scripts/kon-sheets-test.gs"
  :"https://github.com/martoknoll/Kon-club/blob/main/scripts/kon-sheets-sync.gs";
 $("pairScriptLink").textContent=test?"script AISLADO de prueba":"script de Google Sheets";
 $("pairToken").value="";
 $("copyPair").disabled=true;
 $("pairDialog").showModal();
}
$("pairSheets").addEventListener("click",()=>openPairDialog("real"));
$("pairTestSheets").addEventListener("click",()=>openPairDialog("test"));
$("closePair").addEventListener("click",()=>$("pairDialog").close());
$("generatePair").addEventListener("click",async()=>{
 const b=$("generatePair");
 const target=pairingMode==="test"?"la copia de prueba":"la planilla REAL";
 if(!window.confirm("¿Generar una nueva clave para "+target+"? Si había una clave anterior para este entorno, dejará de funcionar. La otra planilla no se afecta."))return;
 b.disabled=true;
 try{
  const r=await call("sync-pair",{
   method:"POST",headers:{"Content-Type":"application/json"},
   body:JSON.stringify({environment:pairingMode,event:currentEdition()})
  });
  $("pairToken").value=r.sync_token;
  $("copyPair").disabled=false;
  notice("Nueva clave de "+(pairingMode==="test"?"prueba":"producción")+" generada. Guardala solo en el Apps Script correspondiente.");
 }catch(error){
  notice(error instanceof Error?error.message:"No se pudo generar el token.");
 }finally{b.disabled=false;}
});
$("copyPair").addEventListener("click",async()=>{
 const token=$("pairToken").value;
 if(!token)return;
 try{await navigator.clipboard.writeText(token);notice("Clave copiada.");}
 catch(_err){$("pairToken").focus();$("pairToken").select();notice("Copiá el texto seleccionado.");}
});

$("manageEditions").addEventListener("click",()=>window.location.assign("ediciones.html"));
$("pairMail").addEventListener("click",()=>{
 $("mailToken").value="";
 $("copyMailToken").disabled=true;
 $("mailDialog").showModal();
});
$("closeMail").addEventListener("click",()=>$("mailDialog").close());
$("generateMailToken").addEventListener("click",async()=>{
 if(!window.confirm("¿Generar una clave NUEVA para los emails de Kon Club? No modifica Google Sheets ni activa envíos. Si ya había una clave de email, la anterior se invalida."))return;
 const button=$("generateMailToken");
 button.disabled=true;
 try{
  const response=await call("mail-pair",{method:"POST"});
  $("mailToken").value=response.sync_token;
  $("copyMailToken").disabled=false;
  notice("Conexión preparada. Los correos reales siguen DESACTIVADOS.");
 }catch(error){
  notice(error instanceof Error?error.message:"No se pudo configurar el correo.");
 }finally{button.disabled=false;}
});
$("copyMailToken").addEventListener("click",async()=>{
 const token=$("mailToken").value;
 if(!token)return;
 try{
  await navigator.clipboard.writeText(token);
  notice("Clave de correo copiada. Guardala solo en las propiedades del script.");
 }catch(_err){
  $("mailToken").focus();$("mailToken").select();
  notice("Seleccioná y copiá la clave.");
 }
});

client.auth.onAuthStateChange((_event,newSession)=>{
 if(newSession?.access_token!==session?.access_token){
  session=newSession;
  if(newSession)window.setTimeout(loadOrders,0);
  else{$("signin").hidden=false;$("dashboard").hidden=true}
 }
});
updateSession();
})();