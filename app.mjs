import {newVault,sealState,openState} from './vault.mjs';
import {l,switchLanguage} from './language.mjs';
import {forecastView} from './charts.mjs';
import {reconcileBalance,balanceCheck,monthlySpending,fillBills,startBillSeries,id,today,next,cycle,metrics,migrateLayout,fresh,sum,occurrences,diff,monthDate} from './engine.mjs';
const $=s=>document.querySelector(s), out=$('#content'), modal=$('#modal');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const gb=n=>new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(n/100);
const date=s=>new Date(s+'T12:00:00').toLocaleDateString(l('pl-PL',"en-GB"),{day:'numeric',month:'short',year:'numeric'});
const btn=(label,act,key='',cls='')=>'<button type="button" class="'+cls+'" data-act="'+act+'" data-key="'+esc(key)+'">'+label+'</button>';
const options=a=>a.map(x=>'<option value="'+esc(x)+'">'+esc(x)+'</option>').join('');
const field=(label,name,type,val='',attrs='')=>'<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(val)+'" '+attrs+'></label>';
const money=(label,name,n=0,signed=false)=>field(label+' (£)',name,'number',n===null?'':n/100,'required step=".01" '+(signed?'':'min="0"')+' max="999999999"');
const select=(label,name,values,v)=>'<label>'+label+'<select name="'+name+'">'+Object.entries(values).map(([k,t])=>'<option value="'+esc(k)+'" '+(k===v?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
const named=(label,val='')=>field(label,'name','text',val,'required maxlength="80"');
const cents=s=>Math.round(Number(s)*100), last=a=>a[a.length-1], total=(a)=>sum(a,x=>x.amount);
const tabs=[l('Pulpit',"Dashboard"),l('Wydatki',"Spending"),l('Rachunki',"Bills"),l('Oszczędności',"Savings"),l('Kalendarz',"Calendar"),l('Raporty',"Reports"),l('Ustawienia',"Settings")];
let db,state,revision=0,tab=l('Pulpit',"Dashboard"),daily=false,hist='',reportMonth='',cal='',drag='',saveForm,busy=false,timer;
const languageButton=$('#language-switch');
$('#lock-now').onclick=lockApp;
$('#lock-now').textContent=l('Zablokuj','Lock');
document.documentElement.lang=l('pl','en');
languageButton.textContent=l('EN','PL');
languageButton.setAttribute('aria-label',l('Switch to English','Zmień język na polski'));
$('#profile-label').textContent=l('Profil','Profile');
$('#profile option[value="Żona"]').textContent=l('Żona','Wife');
$('#nav').setAttribute('aria-label',l('Nawigacja','Navigation'));
$('#cancel').setAttribute('aria-label',l('Zamknij','Close'));
try{
 const position=sessionStorage.getItem('payday-switch-tab');
 if(position!==null){tab=tabs[Number(position)]||tabs[0];sessionStorage.removeItem('payday-switch-tab')}
}catch{}
languageButton.onclick=()=>{
 if(busy)return;
 try{sessionStorage.setItem('payday-switch-tab',String(tabs.indexOf(tab)));switchLanguage()}
 catch{toast(l('Nie udało się zapisać języka.','Could not save the language preference.'))}
};
const displayProfile=()=>state.active==='Żona'?l('Żona','Wife'):state.active;
const req=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const p=()=>state.profiles[state.active],cur=()=>last(p().cycles);
function toast(s){$('#toast').textContent=s;clearTimeout(timer);timer=setTimeout(()=>$('#toast').textContent='',3500)}
let vault=null,lockPending=false,idleTimer;
const privacyChannel=typeof BroadcastChannel==='function'?new BroadcastChannel('payday-privacy'):null;
privacyChannel?.addEventListener('message',()=>{if(!busy)location.reload();else lockPending=true});
async function storeRecord(draft,protection=vault){
 const payload=protection?{encrypted:await sealState(draft,protection)}:{state:draft};
 const tx=db.transaction('budget','readwrite'),st=tx.objectStore('budget');
 await new Promise((ok,no)=>{const r=st.get(1);r.onsuccess=()=>{if((r.result?.revision??0)!==revision){tx.abort();return}st.put({revision:revision+1,...payload},1)};tx.oncomplete=ok;tx.onabort=()=>no(Error(l('Dane zmieniły się. Odśwież aplikację.','Data changed. Refresh the app.')));tx.onerror=()=>no(tx.error)});
 revision++;
}
async function write(change){
 if(busy||!state)return;busy=true;
 try{const draft=structuredClone(state);change(draft,draft.profiles[draft.active],last(draft.profiles[draft.active].cycles));await storeRecord(draft);state=draft;render();return true}
 finally{busy=false;if(lockPending){lockPending=false;location.reload()}}
}
function lockApp(){
 if(!vault)return;
 if(busy){lockPending=true;return}
 vault=null;state=null;clearTimeout(idleTimer);modal.close();$('#fields').replaceChildren();saveForm=null;$('#toast').textContent='';showUnlock();
}
function activity(){clearTimeout(idleTimer);if(vault)idleTimer=setTimeout(lockApp,300000)}
document.addEventListener('pointerdown',activity);document.addEventListener('keydown',activity);
document.addEventListener('visibilitychange',()=>{if(document.hidden)lockApp()});
function showUnlock(){
 $('#nav').replaceChildren();$('#profile').disabled=true;$('#lock-now').hidden=true;
 out.innerHTML='<section class="lock-card"><div class="brand"><i>≋</i> Payday</div><h1>'+l('Twój budżet jest zamknięty','Your budget is locked')+'</h1><p>'+l('Wpisz PIN, aby odszyfrować dane na tym urządzeniu.','Enter your PIN to decrypt data on this device.')+'</p><form id="unlock-form"><label>PIN<input name="pin" type="password" inputmode="numeric" pattern="[0-9]{6,12}" minlength="6" maxlength="12" autocomplete="current-password" required autofocus></label><button class="primary">'+l('Odblokuj','Unlock')+'</button><p id="unlock-error" role="alert"></p></form><small>'+l('Nie przechowujemy PIN-u. Jeśli go zapomnisz, potrzebna będzie wcześniej wyeksportowana kopia danych.','Your PIN is not stored. If you forget it, you will need a previously exported backup.')+'</small></section>';
 $('#unlock-form').onsubmit=async e=>{
  e.preventDefault();const button=e.target.querySelector('button');if(button.disabled)return;button.disabled=true;
  const pin=e.target.elements.pin.value;e.target.elements.pin.value='';
  try{const saved=await req(db.transaction('budget').objectStore('budget').get(1));
   if(!saved?.encrypted){location.reload();return}
   const opened=await openState(saved.encrypted,pin);if(document.hidden)return;
   state=migrateLayout(opened.state);vault=opened.vault;revision=saved.revision;$('#profile').disabled=false;render();activity();
  }catch{$('#unlock-error').textContent=l('Nieprawidłowy PIN lub uszkodzone dane.','Incorrect PIN or damaged data.');await new Promise(r=>setTimeout(r,1000))}
  finally{button.disabled=false}
 };
}
function pinSettings(remove=false){
 const pinField=(title,name)=>field(title,name,'password','','required inputmode="numeric" pattern="[0-9]{6,12}" minlength="6" maxlength="12" autocomplete="new-password"');
 dialog(remove?l('Wyłącz PIN','Disable PIN'):l('Zabezpieczenie PIN','PIN protection'),
 empty(l('PIN szyfruje lokalne dane. Użyj 6–12 cyfr, unikaj prostych kombinacji. Zapisz kopię JSON przed zmianą; bez PIN-u nie odzyskamy danych. Kopie JSON nie są szyfrowane.','A PIN encrypts local data. Use 6–12 digits and avoid simple combinations. Export a JSON backup first; we cannot recover a forgotten PIN. JSON backups are not encrypted.'))+
 (vault?pinField(l('Obecny PIN','Current PIN'),'current'):'')+(!remove?pinField(l('Nowy PIN','New PIN'),'pin')+pinField(l('Powtórz PIN','Repeat PIN'),'repeat'):''),async v=>{
 if(!remove&&v.pin!==v.repeat)throw Error(l('PIN-y nie są identyczne.','PINs do not match.'));
 busy=true;
 try{
 if(vault){const saved=await req(db.transaction('budget').objectStore('budget').get(1));try{await openState(saved.encrypted,v.current)}catch{throw Error(l('Obecny PIN jest nieprawidłowy.','Current PIN is incorrect.'))}}
 const protection=remove?null:await newVault(v.pin);await storeRecord(state,protection);vault=protection;privacyChannel?.postMessage('changed');render();activity();toast(l('Zapisano zabezpieczenia.','Security settings saved.'));
 }finally{busy=false;if(lockPending){lockPending=false;location.reload()}}
 });
}
function dialog(title,html,fn,submit=l('Zapisz',"Save")){ $('#title').textContent=title;$('#fields').innerHTML=html;$('#error').textContent='';$('#form .primary').textContent=submit;saveForm=fn;modal.showModal()}
$('#cancel').onclick=()=>modal.close();
$('#form').onsubmit=async e=>{e.preventDefault();if(busy)return;try{const r=await saveForm(Object.fromEntries(new FormData(e.target)));if(r!==false)modal.close()}catch(err){$('#error').textContent=err.message}};
const row=(name,detail,value,actions='',style='')=>'<div class="row '+style+'"><div><b>'+esc(name)+'</b><small>'+esc(detail)+'</small></div><div class="actions"><b>'+esc(value)+'</b>'+actions+'</div></div>';
const panel=(name,html)=>'<article><h2>'+name+'</h2>'+html+'</article>';
const empty=s=>'<p class="muted">'+s+'</p>';
const risk=n=>n>30000?l('Zielony',"Green"):n>=10000?l('Bursztynowy',"Amber"):l('Czerwony',"Red");
const top=(title,action='')=>'<div class="line"><h1>'+title+'</h1><div class="actions">'+action+'</div></div>';
const editBtns=(type,x)=>btn(l('Edytuj',"Edit"),type,x.id)+btn(l('Usuń',"Delete"),'del-'+type,x.id);
function hero(title,n,footer){return '<section class="hero"><b>'+title+'</b><div class="money">'+gb(n)+'</div><p>'+footer+'</p></section>'}
function cards(m,order){const labels={daily:l('Na dzień',"Daily allowance"),days:l('Dni do wypłaty',"Days to payday")},values={daily:gb(m.daily),days:m.days};return '<div class="grid">'+order.map(k=>'<div class="card" draggable="true" data-widget="'+k+'"><span>'+labels[k]+'</span><strong>'+values[k]+'</strong></div>').join('')+'</div>'}
function monthReport(profile){
 const months=monthlySpending(profile.cycles);
 if(!months.length)return '';
 const current=today().slice(0,7);
 const title=key=>new Intl.DateTimeFormat(l('pl-PL',"en-GB"),{month:'long',year:'numeric'}).format(new Date(key+'-15T12:00:00'));
 const selected=months.find(m=>m.key===reportMonth)||months.find(m=>m.key===current)||months[0];
 const total=m=>m.expenses+m.bills;
 const heading=m=>title(m.key)+(m.key===current?l(' · w toku'," · in progress"):'');
 const visible=months.slice(0,12).reverse(),max=Math.max(1,...visible.map(total));
 const bars=visible.map(m=>'<button type="button" class="month-bar" data-act="chart-month" data-key="'+m.key+'" aria-pressed="'+(m.key===selected.key)+'"><span>'+heading(m)+'</span><span class="bar-track"><i style="width:'+100*m.expenses/max+'%"></i><i style="width:'+100*m.bills/max+'%"></i></span><b>'+gb(total(m))+'</b></button>').join('');
 const chart=panel(l('Porównanie wydatków',"Spending comparison"),l('<p class="chart-key">■ Wydatki　<span>■ Opłacone rachunki</span></p>',"<p class=\"chart-key\">■ Spending　<span>■ Paid bills</span></p>")+bars);
 const rows=months.map((m,i)=>{
  const prior=months[i+1],change=prior?total(m)-total(prior):null;
  return '<tr><th scope="row">'+heading(m)+'</th><td>'+gb(m.salary+m.income)+'</td><td>'+gb(total(m))+'</td><td>'+(change===null?'—':(change>0?'+':'')+gb(change))+'</td></tr>';
 }).join('');
 const table=l('<div class="months-scroll"><table class="months"><thead><tr><th>Miesiąc</th><th>Wypłaty i inne wpływy</th><th>Wydano łącznie</th><th>Zmiana wydatków m/m</th></tr></thead><tbody>',"<div class=\"months-scroll\"><table class=\"months\"><thead><tr><th>Month</th><th>Pay and other income</th><th>Total spent</th><th>Monthly spending change</th></tr></thead><tbody>")+rows+'</tbody></table></div>';
 const selector=l('<label>Miesiąc <select id="report-month">',"<label>Month <select id=\"report-month\">")+months.map(m=>'<option value="'+m.key+'" '+(m===selected?'selected':'')+'>'+heading(m)+'</option>').join('')+'</select></label>';
 const categories=new Map();
 for(const item of selected.items)categories.set(item.category,(categories.get(item.category)||0)+item.amount);
 const breakdown=[...categories].sort((a,b)=>b[1]-a[1]).map(([name,amount])=>row(name,'',gb(amount))).join('');
 const items=selected.items.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(e=>row(e.name,date(e.date)+' · '+e.category,gb(e.amount))).join('');
 return chart+panel(l('Miesiąc po miesiącu',"Month by month"),empty(l('Miesiące kalendarzowe według dat wpisów. Suma obejmuje wydatki i opłacone rachunki. Zmiana pokazuje różnicę względem poprzedniego miesiąca.',"Calendar months are based on entry dates. Totals include expenses and paid bills. Changes are compared with the previous month."))+table)+panel(l('Szczegóły miesiąca',"Month details"),selector+row(l('Wydatki',"Spending"),l('Bez rachunków',"Excluding bills"),gb(selected.expenses))+row(l('Opłacone rachunki',"Paid bills"),l('Według daty rachunku',"By bill date"),gb(selected.bills))+(items?l('<h3>Kategorie</h3>',"<h3>Categories</h3>")+breakdown+l('<details><summary>Lista płatności (',"<details><summary>Payments (")+selected.items.length+')</summary>'+items+'</details>':empty(l('Brak zapisanych płatności w tym miesiącu.',"No payments recorded this month."))));
}
function estimateStatus(bill,day=today()){
 if(!bill.estimated||bill.paid)return null;
 const late=diff(bill.date,day);
 if(late>0)return {style:'estimate-late',label:l('Potwierdź kwotę · ',"Confirm amount · ")+late+(late===1?l(' dzień'," day"):l(' dni'," days"))+l(' po terminie'," overdue")};
 if(late===0)return {style:'estimate-today',label:l('Termin dziś · potwierdź kwotę',"Due today · confirm amount")};
 return {style:'estimate-future',label:l('Kwota szacunkowa',"Estimated amount")};
}
function confirmationPanel(upcoming){
 const pending=upcoming.filter(bill=>bill.estimated&&!bill.paid);
 if(!pending.length)return '';
 const lines=pending.map(bill=>{
  const status=estimateStatus(bill);
  return row(bill.name,status.label+' · '+date(bill.date),l('Szacunek ',"Estimate ")+gb(bill.amount),btn(l('Potwierdź kwotę',"Confirm amount"),'bill',bill.id),status.style);
 }).join('');
 return l('<section class="confirm-panel" aria-labelledby="confirm-heading"><h2 id="confirm-heading">Kwoty do potwierdzenia <span>',"<section class=\"confirm-panel\" aria-labelledby=\"confirm-heading\"><h2 id=\"confirm-heading\">Amounts to confirm <span>")+pending.length+l('</span></h2><p>Te kwoty są już zarezerwowane. Gdy otrzymasz zestawienie, potwierdź lub popraw kwotę.</p>',"</span></h2><p>These amounts are already reserved. Confirm or update each amount when your statement arrives.</p>")+lines+'</section>';
}
function compareBalance(c,m){
 const check=balanceCheck(c,m);
 const open=btn(c.actual===null?l('Sprawdź saldo',"Check balance"):l('Aktualizuj saldo',"Update balance"),'balance');
 if(!check)return row(l('Kontrola salda',"Balance check"),c.actual===null?l('Porównaj wpisy z saldem w banku.',"Compare your records with your bank balance."):l('Potwierdź aktualny stan konta, aby odświeżyć porównanie.',"Enter your current bank balance to refresh the comparison."),c.actual===null?'':l('Ostatni wpis: ',"Last entry: ")+gb(c.actual),open);
 const delta=check.difference;
 const message=delta===0?l('Saldo się zgadza',"Your balance matches"):gb(Math.abs(delta))+(delta<0?l(' mniej na koncie'," less in your account"):l(' więcej na koncie'," more in your account"));
 const alert=check.available<0?l('Po uwzględnieniu rachunków i planów brakuje ',"After allowing for bills and plans, the shortfall is ")+gb(-check.available)+'.':delta<0?l('Sprawdź, czy wszystkie płatności są wpisane.',"Check whether you have recorded every payment."):'';
 return row(l('Saldo według wpisów',"Recorded balance"),l('Wypłata i saldo początkowe po zaksięgowanych operacjach.',"Pay and opening balance after recorded transactions."),gb(m.expected))+row(check.confirmed?l('Saldo w banku','Bank balance'):l('Saldo po kolejnych wpisach','Balance after subsequent entries'),l('Ostatnie sprawdzenie: ','Last checked: ')+date(c.checkedOn)+' · '+message,gb(check.balance),open+(delta&&today()>=c.start&&today()<c.end?btn(delta<0?l('Zapisz jako nierozliczony wydatek','Record unaccounted expense'):l('Zapisz jako dodatkowy wpływ','Record additional income'),'reconcile') :''))+row(l('Do dyspozycji według konta',"Available based on bank balance"),l('Po odjęciu nieopłaconych rachunków i pozostałych planów.',"After unpaid bills and remaining spending plans."),gb(check.available))+(alert?'<p class="warn" role="status">'+alert+'</p>':'');
}
const paydaySeen=new Set();
function paydayPrompt(){
 if(!state||document.hidden||modal.open||busy)return;
 const c=cur();if(!c||today()<c.end)return;
 const key=state.active+'|'+c.end+'|'+today();if(paydaySeen.has(key))return;
 paydaySeen.add(key);
 dialog(l('Czy wypłata już wpłynęła?','Has your pay arrived?'),empty(displayProfile()+' · '+date(c.end))+empty(l('Wpisz faktycznie otrzymaną kwotę. Poprzednia wypłata nie zostanie skopiowana automatycznie.','Enter the amount actually received. Your previous salary will not be copied automatically.'))+btn(l('Jeszcze nie wpłynęła','Not received yet'),'payday-later'),()=>{modal.close();scheduleForm('roll');return false},l('Wpisz nową wypłatę','Enter new pay'));
}
let renderedDate=today();
function render(){
 if(!state)return;
 $('#lock-now').hidden=!vault;
 setTimeout(paydayPrompt,0);
 renderedDate=today();
 const pr=p(),c=cur();$('#profile').value=state.active;$('#nav').hidden=daily;$('#nav').style.display=daily?'none':'';$('#nav').innerHTML=tabs.map(n=>btn(n,'tab',n,tab===n?'active':'')).join('');
 if(!c&&tab!==l('Ustawienia',"Settings")){out.innerHTML=top(l('Twój budżet',"Your budget"))+l('<section class="hero setup"><b>Profil ',"<section class=\"hero setup\"><b>Profile ")+esc(displayProfile())+l('</b><h1>Pierwszy cykl wypłaty</h1><p>Podaj kwotę ostatniej wypłaty. Budżet obejmie okres do dnia przed następną wypłatą.</p>',"</b><h1>First pay cycle</h1><p>Enter your latest take-home pay. Your budget runs until the day before your next payday.</p>")+btn(l('Wpisz pierwszą wypłatę',"Enter first pay"),'setup','','primary')+'</section>';return}
 const m=c&&metrics(c);
 const basis=c&&Number.isSafeInteger(c.actual)&&Number.isSafeInteger(c.checkedExpected)?l(' · Na podstawie salda z ',' · Based on balance checked ')+date(c.checkedOn):l(' · Na podstawie wpisów',' · Based on recorded transactions');
 if(daily){out.innerHTML='<section class="daily">'+top('Daily Check',btn(l('Zamknij',"Close"),'daily'))+hero(l('Wolne środki',"Free money"),m.free,date(c.start)+l(' – do wypłaty '," – next payday ")+date(c.end)+basis)+cards(m,['daily','days'])+btn(l('Dodaj wydatek',"Add expense"),'expense','','primary')+'</section>';return}
 const expRows=a=>a.map(x=>row(x.name,x.cat+' · '+date(x.date),gb(x.amount),editBtns('expense',x))).join('');
 const bills=(items,edit,archive=false)=>items.map(x=>{
  const status=archive?null:estimateStatus(x);
  const detail=status?status.label:x.paid?l('Opłacony',"Paid"):x.date<today()?l('Po terminie',"Overdue"):l('Do zapłaty',"To pay");
  const actions=!edit?'':status?btn(l('Potwierdź kwotę',"Confirm amount"),'bill',x.id,'confirm-action')+btn(l('Usuń',"Delete"),'del-bill',x.id):btn(x.paid?l('Cofnij wpłatę',"Undo payment"):l('Opłacony',"Paid"),'paid',x.id)+editBtns('bill',x);
  return row(x.name,date(x.date)+' · '+detail,gb(x.amount),actions,status?.style||'');
 }).join('');
 if(tab===l('Pulpit',"Dashboard")){const upcoming=c.bills.filter(x=>!x.paid).sort((a,b)=>a.date.localeCompare(b.date));
 out.innerHTML=top(l('Przegląd cyklu',"Cycle overview"),btn('Daily Check','daily')+btn(l('+ Dodaj wydatek',"+ Add expense"),'expense','','primary'))+hero(l('Wolne środki',"Free money"),m.free,l('Od ',"From ")+date(c.start)+l(' · Następna wypłata '," · Next payday ")+date(c.end)+basis)+cards(m,pr.order)+confirmationPanel(upcoming)+'<div class="columns">'+panel(l('Budżet do wypłaty',"Budget until payday"),row(l('Wypłata netto',"Take-home pay"),date(c.start),gb(c.salary),btn(l('Zmień kwotę',"Change amount"),'salary'))+(c.carry?row(l('Przeniesione z poprzedniego cyklu',"Carried forward"),'',gb(c.carry)):'')+(m.income?row(l('Dodatkowe wpływy','Additional income'),'',gb(m.income)):'')+row(l('Wydane i opłacone',"Spent and paid"),'',gb(m.spent+m.paid))+row(l('Pozostałe rachunki',"Unpaid bills"),'',gb(m.due))+row(l('Pozostałe plany',"Remaining spending plans"),'',gb(m.remaining))+row(l('Odłożone oszczędności',"Savings set aside"),'',gb(c.saved)))+panel(l('Najbliższe rachunki',"Upcoming bills"),bills(upcoming.slice(0,3),false)||empty(l('Brak oczekujących rachunków.',"No outstanding bills.")))+'</div>'+panel(l('Saldo i prognoza',"Balance and outlook"),compareBalance(c,m)+row(l('Ryzyko do wypłaty',"Payday risk"),l('Na podstawie wolnych środków',"Based on available funds"),risk(balanceCheck(c,m)?.available??m.free),btn('What If?','whatif')))+(!m.days?panel(l('Cykl dobiegł końca',"Your cycle has ended"),btn(l('Wpisz nową wypłatę',"Enter new pay"),'roll','','primary')):'');}
 if(tab===l('Pulpit',"Dashboard"))out.innerHTML+=panel(l('Saldo na koniec cyklu',"End-of-cycle balance"),forecastView(c,gb,date));
 if(tab===l('Pulpit',"Dashboard")&&c.expenses.length){
 const elapsed=Math.max(1,Math.min(diff(c.start,c.end),diff(c.start,today())+1)),previous=pr.cycles.at(-2);
 let insights='';
 for(const plan of c.plans){const used=m.used(plan.cat),left=plan.amount-used;if(used&&left>=0&&left/(used/elapsed)<m.days)insights+=row(plan.cat,l('Szacowany czas do wyczerpania limitu',"Estimated time until the budget runs out"),Math.ceil(left/(used/elapsed))+l(' dni'," days"))}
 if(previous){const days=Math.min(elapsed,diff(previous.start,previous.end)),periodSpend=x=>sum(x.expenses.filter(e=>diff(x.start,e.date)<days),e=>e.amount),before=periodSpend(previous);if(before)insights+=row(l('Zmiana wydatków',"Spending change"),l('Pierwsze ',"First ")+days+l(' dni obu cykli'," days of both cycles"),Math.round((periodSpend(c)/before-1)*100)+'%')}
 if(insights)out.innerHTML+=panel(l('Tempo wydatków',"Spending pace"),insights)}
 if(tab===l('Wydatki',"Spending"))out.innerHTML=top(l('Wydatki',"Spending"),btn(l('+ Plan kategorii',"+ Category budget"),'plan')+btn(l('+ Wydatek',"+ Expense"),'expense','','primary'))+panel(l('Planowane wydatki',"Planned spending"),c.plans.map(x=>row(x.cat,l('Wydano ',"Spent ")+gb(m.used(x.cat))+(m.reserved(x.cat)?l(' · Zarezerwowano '," · Reserved ")+gb(m.reserved(x.cat)):'')+l(' · Pozostało '," · Remaining ")+gb(Math.max(0,x.amount-m.used(x.cat)-m.reserved(x.cat))),gb(x.amount),editBtns('plan',x))).join('')||empty(l('Dodaj budżet dla kategorii, np. Food.',"Add a category budget, such as Food.")))+(c.bills.some(x=>x.cat&&!x.paid)?panel(l('Płatności do zapłaty',"Upcoming payments"),bills(c.bills.filter(x=>x.cat&&!x.paid).sort((a,b)=>a.date.localeCompare(b.date)),true)):'')+panel(l('Historia wydatków',"Spending history"),(expRows([...c.expenses].sort((a,b)=>b.date.localeCompare(a.date)))+bills(c.bills.filter(x=>x.cat&&x.paid),true))||empty(l('Brak wydatków w tym cyklu.',"No expenses in this cycle.")));
 if(tab===tabs[1]&&(c.incomes||[]).length)out.innerHTML+=panel(l('Dodatkowe wpływy','Additional income'),c.incomes.map(x=>row(x.name,date(x.date),gb(x.amount),editBtns('income',x))).join(''));
 if(tab===l('Rachunki',"Bills"))out.innerHTML=top(l('Rachunki',"Bills"),btn(l('+ Rachunek',"+ Bill"),'bill','','primary'))+panel(l('W tym cyklu',"This cycle"),bills([...c.bills].sort((a,b)=>a.date.localeCompare(b.date)),true)||empty(l('Dodaj pierwszy rachunek lub Direct Debit.',"Add your first bill or Direct Debit.")))+panel(l('Miesięczne Direct Debits',"Monthly Direct Debits"),row(l('Łącznie miesięcznie','Monthly total'),l('Kwoty zmienne według ostatniego szacunku','Variable amounts use the latest estimate'),gb(total(pr.rules)))+row(l('Stałe opłaty','Fixed bills'),'',gb(total(pr.rules.filter(r=>!r.variable))))+row(l('Zmienne opłaty · szacunek','Variable bills · estimate'),'',gb(total(pr.rules.filter(r=>r.variable))))+pr.rules.map(x=>row(x.name,l('Dzień miesiąca: ',"Day of month: ")+x.day+(x.variable?l(' · Zmienna kwota (szacunek)'," · Variable amount (estimate)"):l(' · Stała kwota'," · Fixed amount")),gb(x.amount),editBtns('rule',x))).join('')||empty(l('Cykliczne rachunki pojawią się w odpowiednich cyklach.',"Recurring bills appear in the relevant cycles.")));
 if(tab===l('Oszczędności',"Savings"))out.innerHTML=top(l('Cele oszczędnościowe',"Savings goals"),btn(l('+ Nowy cel',"+ New goal"),'goal','','primary'))+pr.goals.map(x=>panel(esc(x.name),row(l('Odłożono',"Saved"),l('Cel ',"Target ")+gb(x.target),gb(x.balance),btn(l('Przelew',"Transfer"),'fund',x.id)+editBtns('goal',x))+'<div class="bar"><i style="width:'+Math.min(100,100*x.balance/x.target)+'%"></i></div>')).join('')+(pr.goals.length?'':empty(l('Dodaj cel, aby śledzić oszczędności.',"Add a goal to track your savings.")));
 if(tab===l('Raporty',"Reports")){const closed=pr.cycles.slice(0,-1),a=pr.cycles.slice(-12),r=a.map(x=>metrics(x)),salaries=sum(a,x=>x.salary),spent=sum(r,x=>x.spent+x.paid),savings=sum(a,x=>x.saved+(x.closingSaved||0)),group={};const transactions=x=>[...x.expenses,...x.bills.filter(b=>b.cat&&b.paid)];a.forEach(x=>transactions(x).forEach(e=>group[e.cat]=(group[e.cat]||0)+e.amount));const largest=a.flatMap(transactions).sort((a,b)=>b.amount-a.amount)[0],sc=c.plans.length?Math.round(100*c.plans.filter(x=>m.used(x.cat)<=x.amount).length/c.plans.length):null;
 const older=closed.find(x=>x.start===hist)||last(closed);out.innerHTML=top(l('Raporty',"Reports"))+monthReport(pr)+panel(l('Ostatnie ',"Last ")+a.length+l(' cykli · z bieżącym'," cycles · including the current cycle"),row(l('Średnia wypłata',"Average pay"),'',gb(salaries/a.length))+row(l('Średnie wydatki z rachunkami',"Average spending including bills"),'',gb(spent/a.length))+row(l('Średnie saldo końcowe',"Average closing balance"),l('Zamknięte cykle z tego okresu',"Closed cycles in this period"),a.filter(x=>x.closed).length?gb(sum(a.filter(x=>x.closed),x=>x.closingBalance)/a.filter(x=>x.closed).length):'—')+row(l('Stopa oszczędności',"Savings rate"),l('Odłożone środki / wypłaty',"Savings divided by pay"),salaries?(100*savings/salaries).toFixed(1)+'%':'—')+row(l('Największy wydatek',"Largest expense"),largest?.name||'—',largest?gb(largest.amount):'—'))+panel(l('Wydatki według kategorii',"Spending by category"),Object.entries(group).sort((a,b)=>b[1]-a[1]).map(([k,n])=>row(k,'',gb(n))+'<div class="bar"><i style="width:'+100*n/Math.max(1,...Object.values(group))+'%"></i></div>').join('')||empty(l('Brak danych.',"No data yet.")))+panel('Spending Score',row(l('Kategorie w budżecie',"Categories within budget"),l('Odsetek planów, których limit nie został przekroczony.',"Percentage of category budgets within their limit."),sc===null?'—':sc+'/100')+c.plans.filter(x=>m.used(x.cat)>x.amount).map(x=>row(x.cat,l('Ponad plan',"Over budget"),gb(m.used(x.cat)-x.amount))).join(''))+panel(l('Archiwum cykli',"Cycle archive"),older?l('<label>Cykl <select id="history">',"<label>Cycle <select id=\"history\">")+closed.map(x=>'<option '+(x===older?'selected':'')+' value="'+x.start+'">'+date(x.start)+'</option>').join('')+'</select></label>'+row(l('Wypłata netto',"Take-home pay"),date(older.start),gb(older.salary))+row(l('Dodatkowe wpływy','Additional income'),'',gb(metrics(older).income))+row(l('Saldo zamknięcia',"Closing balance"),'',gb(older.closingBalance))+row(l('Przeniesiono',"Carried forward"),'',gb(older.closingBalance-older.closingSaved))+row(l('Na oszczędności',"To savings"),'',gb(older.closingSaved))+older.expenses.map(x=>row(x.name,date(x.date),gb(x.amount))).join('')+bills(older.bills,false,true):empty(l('Tutaj pojawią się rozliczone cykle.',"Your closed cycles will appear here.")));}
 if(tab===l('Kalendarz',"Calendar")){cal=cal||today().slice(0,7);const [y,mo]=cal.split('-').map(Number),offset=(new Date(Date.UTC(y,mo-1,1)).getUTCDay()+6)%7,events={};function add(d,t){(events[d]??=[]).push(t)}pr.cycles.forEach(x=>{add(x.start,l('Wypłata ',"Pay ")+gb(x.salary));[...x.bills,...x.expenses].forEach(b=>add(b.date,b.name+' '+gb(b.amount)))});add(c.end,l('Następna wypłata',"Next payday"));out.innerHTML=top(l('Kalendarz',"Calendar"),l('<input aria-label="Miesiąc" id="month" type="month" value="',"<input aria-label=\"Month\" id=\"month\" type=\"month\" value=\"")+cal+'">')+'<article><div class="calendar">'+[l('Pn',"Mon"),l('Wt',"Tue"),l('Śr',"Wed"),l('Cz',"Thu"),l('Pt',"Fri"),l('So',"Sat"),l('Nd',"Sun")].map(x=>'<b>'+x+'</b>').join('')+'<div></div>'.repeat(offset)+Array.from({length:new Date(Date.UTC(y,mo,0)).getUTCDate()},(_,i)=>'<div class="day">'+(i+1)+(events[cal+'-'+String(i+1).padStart(2,'0')]||[]).map(e=>'<small>'+esc(e)+'</small>').join('')+'</div>').join('')+'</div></article>'}
 if(tab===l('Ustawienia',"Settings"))out.innerHTML=top(l('Ustawienia',"Settings"))+panel(l('Cykl profilu ',"Pay cycle for ")+esc(displayProfile()),c?row(l('Następna wypłata',"Next payday"),date(c.end),pr.freq==='monthly'?l('Co miesiąc',"Monthly"):pr.freq==='weekly'?l('Co tydzień',"Weekly"):l('Własna data',"Custom date"),btn(l('Edytuj cykl',"Edit cycle"),'schedule'))+btn(l('Rozlicz i rozpocznij nowy cykl',"Close cycle and start a new one"),'roll'):btn(l('Ustaw pierwszy cykl',"Set up first cycle"),'setup'))+panel(l('Kategorie',"Categories"),pr.cats.map(esc).join(' · ')+'<p></p>'+btn(l('Dodaj kategorię',"Add category"),'category'))+panel(l('Układ pulpitu',"Dashboard layout"),empty(l('Przeciągnij karty na pulpicie lub przesuń pierwszą kartę na koniec.',"Drag the dashboard cards or move the first card to the end."))+btn(l('Przesuń pierwszą kartę',"Move first card"),'rotate'))+((navigator.standalone||matchMedia('(display-mode: standalone)').matches)?'':panel(l('Instalacja na iPhonie',"Install on iPhone"), l('<p>Otwórz Payday w Safari. W menu Udostępnij wybierz „Do ekranu początkowego”. Jeśli pojawi się opcja otwierania jako aplikacja, włącz ją i stuknij „Dodaj”.</p>',"<p>Open Payday in Safari. Tap Share, then Add to Home Screen. If prompted, turn on Open as Web App and tap Add.</p>")))+panel(l('Kopia danych',"Data backup"),empty(l('Oba profile są zapisane na tym urządzeniu. Kopia JSON zawiera oba budżety i nie jest szyfrowana, nawet przy włączonym PIN-ie.',"Both profiles are stored on this device. JSON backups contain both budgets and are not encrypted, even with a PIN."))+btn(l('Eksportuj JSON',"Export JSON"),'export')+' '+btn(l('Importuj JSON',"Import JSON"),'import')+' '+btn(l('Importuj z tekstu','Import from text'),'import-text'));
 if(tab===tabs[6]&&c)out.innerHTML+=panel(l('Przypomnienie o wypłacie','Payday reminder'),empty(l('W dniu wypłaty aplikacja zapyta o nową kwotę po otwarciu lub odblokowaniu. Plik kalendarza dodaje osobne przypomnienie o 09:00 na najbliższy termin. Po zmianie daty trzeba poprawić wpis w kalendarzu. Powiadomienia push przy zamkniętej aplikacji nie są włączone.','On payday the app asks for your new pay when opened or unlocked. The calendar file adds a separate reminder at 09:00 for the next payday. If the date changes, update the calendar event. Push notifications while the app is closed are not enabled.'))+btn(l('Dodaj do kalendarza','Add to calendar'),'payday-calendar'));
 if(tab===tabs[6])out.innerHTML+=panel(l('Prywatność i PIN','Privacy and PIN'),empty(vault?l('PIN włączony. Blokada po schowaniu aplikacji lub 5 minutach bezczynności.','PIN enabled. Locks when hidden or after 5 minutes of inactivity.'):l('PIN wyłączony. Dane lokalne bez szyfrowania.','PIN disabled. Local data is not encrypted.'))+btn(vault?l('Zmień PIN','Change PIN'):l('Włącz PIN','Enable PIN'),'pin')+(vault?' '+btn(l('Wyłącz PIN','Disable PIN'),'pin-remove'):''));
 if(tab===tabs[6])out.innerHTML+=panel(l('Reset danych','Reset data'),btn(l('Usuń wszystkie dane','Delete all data'),'reset-all','','reset-data'));

}
const modes={monthly:l('Co miesiąc',"Monthly"),weekly:l('Co tydzień',"Weekly"),custom:l('Własna data',"Custom date")};
function scheduleForm(mode){
 const pr=p(),old=cur(),now=today(),newStart=mode==='roll'?old.end:mode==='schedule'?old.start:now.slice(0,8)+'01';
 if(mode==='roll'&&today()<old.end){toast(l('Rozliczenie będzie dostępne w dniu wypłaty. Datę możesz zmienić w ustawieniach.',"You can close this cycle on payday. Change the date in Settings if needed."));return}
 const startInput=mode==='setup'?field(l('Data ostatniej wypłaty',"Last payday"),'start','date',newStart,'required max="'+now+'"'):empty(l('Początek cyklu: ',"Cycle starts: ")+date(newStart));
 const initialEnd=mode==='schedule'?old.end:next(newStart,pr.freq,pr.day);
 dialog(mode==='roll'?l('Rozlicz cykl',"Close cycle"):mode==='setup'?l('Pierwsza wypłata',"First pay"):l('Edytuj cykl',"Edit cycle"),startInput+(mode==='schedule'?'':money(l('Otrzymana wypłata netto',"Take-home pay received"),'salary',null))+select(l('Częstotliwość',"Frequency"),'freq',modes,pr.freq)+field(l('Dzień miesiąca',"Day of month"),'day','number',pr.day,'min="1" max="31" required')+field(l('Data następnej wypłaty',"Next payday"),'end','date',initialEnd,'required')+(mode==='roll'?empty(l('Saldo po uwzględnieniu ostatniej kontroli: ',"Closing balance including the last balance check: ")+gb(metrics(old).balance)+l('. Nieopłacone rachunki przejdą do nowego cyklu.',". Unpaid bills will carry over to the next cycle."))+select(l('Pozostałe środki',"Remaining funds"),'split',{carry:l('Przenieś do nowego cyklu',"Carry forward"),save:l('Odłóż całość',"Save all"),split:l('Podziel',"Split")},'carry')+money(l('Kwota do odłożenia przy podziale',"Amount to save when splitting"),'part',0)+select(l('Cel oszczędności',"Savings goal"),'goal',Object.fromEntries([['',l('Rezerwa',"Reserve")],...pr.goals.map(x=>[x.id,x.name])]),''):''),
 async v=>{const start=v.start||newStart,end=v.end;if(end<=start||diff(start,end)>730)throw Error(l('Koniec cyklu musi przypadać po początku, w ciągu dwóch lat.',"The cycle must end after the start date and within two years."));if(mode!=='schedule'&&(!v.salary||!Number.isSafeInteger(cents(v.salary))||cents(v.salary)<0))throw Error(l('Sprawdź kwotę.',"Check the amount."));
 return write((s,q,c)=>{q.freq=v.freq;q.day=Number(v.day||pr.day);let n;
 if(mode==='schedule'){if([...c.expenses,...c.bills.filter(x=>x.paid||(!x.rule&&!x.cat))].some(x=>x.date>=end))throw Error(l('W cyklu są wpisy z późniejszą datą. Najpierw popraw ich daty.',"Some entries fall after that date. Edit those entries first."));n=c;n.end=end;n.bills=n.bills.filter(x=>x.date<end||(!x.rule&&x.cat&&!x.paid))}
 else {let carry=0;if(mode==='roll'){const balance=metrics(c).balance,save=v.split==='save'?Math.max(balance,0):v.split==='split'?cents(v.part):0;if(save>Math.max(balance,0))throw Error(l('Kwota przekracza saldo.',"The amount exceeds your balance."));carry=balance-save;c.closed=true;c.closingBalance=balance;c.closingSaved=save;if(save){let goal=q.goals.find(x=>x.id===v.goal)||q.goals.find(x=>x.reserve);if(!goal){goal={id:id(),name:l('Rezerwa',"Reserve"),balance:0,target:save,reserve:true};q.goals.push(goal)}goal.balance+=save}}
 n=cycle(start,cents(v.salary),q.freq,q.day,carry);n.end=end;if(mode==='roll'){n.plans=c.plans.map(x=>({...x,id:id()}));n.bills=c.bills.filter(x=>!x.paid).map(x=>({...x,id:id(),rule:x.rule||null}))}q.cycles.push(n)}
 q.rules.forEach(r=>fillBills(n,r));
 })});
 const f=$('#form'),sync=(recalc)=>{let freq=f.elements.freq.value;f.elements.day.parentNode.hidden=freq!=='monthly';f.elements.day.parentNode.style.display=freq==='monthly'?'':'none';f.elements.end.readOnly=freq!=='custom';if(recalc&&freq!=='custom')f.elements.end.value=next(f.elements.start?.value||newStart,freq,Number(f.elements.day.value)||1);if(f.elements.split)f.elements.part.parentNode.style.display=f.elements.split.value==='split'?'':'none'};
 ['freq','day','start','split'].forEach(k=>{if(f.elements[k])f.elements[k].onchange=()=>sync(k!=='split')});sync(false)
}
const repeats={once:l('Jednorazowo',"One-off"),monthly:l('Co miesiąc · stała kwota',"Monthly · fixed amount"),variable:l('Co miesiąc · zmienna kwota',"Monthly · variable amount")};
const lists={expense:'expenses',bill:'bills',plan:'plans',goal:'goals',rule:'rules',income:'incomes'};
function entry(type,key){
 const c=cur(),pr=p(),arr=(['goal','rule'].includes(type)?pr:c)[lists[type]],x=arr.find(x=>x.id===key),catSelect=()=>select(l('Kategoria',"Category"),'cat',Object.fromEntries(pr.cats.map(k=>[k,k])),x?.cat||pr.cats[0]);
 let html='';if(type==='expense'||type==='bill')html=named(l('Nazwa',"Name"),x?.name)+money(l('Kwota',"Amount"),'amount',x?.amount??null)+field(type==='bill'?l('Termin',"Due date"):l('Data',"Date"),'date','date',x?.date||[c.start,today(),new Date(Date.parse(c.end)-86400000).toISOString().slice(0,10)].sort()[1],'required')+(type==='expense'?catSelect():'');
 if(type==='expense'||(type==='bill'&&!x?.rule))html+=select(l('Powtarzanie',"Repeat"),'repeat',repeats,'once');
 if(type==='bill'&&x?.estimated)html+=empty(l('Podaj kwotę z bieżącego zestawienia. Zapis potwierdzi kwotę dla tego terminu.',"Enter the amount on this statement. Saving confirms the amount for this payment."));
 if(type==='expense')html+=empty(l('Przyszła data rezerwuje kwotę do zapłaty.',"A future date reserves the amount for payment."));
 if(type==='bill'&&x?.cat)html+=catSelect();
 if(type==='plan')html=catSelect()+money(l('Limit na cykl',"Budget for this cycle"),'amount',x?.amount??null);
 if(type==='income')html=named(l('Nazwa','Name'),x.name)+money(l('Kwota','Amount'),'amount',x.amount)+field(l('Data','Date'),'date','date',x.date,'required');
 if(type==='goal')html=named(l('Nazwa celu',"Goal name"),x?.name)+money(l('Kwota docelowa',"Target amount"),'target',x?.target??null);
 if(type==='rule')html=select(l('Powtarzanie',"Repeat"),'mode',{monthly:repeats.monthly,variable:repeats.variable},x.variable?'variable':'monthly')+empty(l('Zmiana dotyczy kolejnych cykli. Bieżący rachunek możesz edytować osobno.',"Changes apply to future cycles. You can edit the current bill separately."))+named(l('Nazwa',"Name"),x.name)+money(l('Kwota',"Amount"),'amount',x.amount)+field(l('Dzień miesiąca',"Day of month"),'day','number',x.day,'min="1" max="31" required');
 dialog(({income:l('Dodatkowy wpływ','Additional income'),expense:l('Wydatek',"Expense"),bill:l('Rachunek',"Bill"),plan:l('Plan kategorii',"Category budget"),rule:l('Cykliczny rachunek',"Recurring bill"),goal:l('Cel oszczędnościowy',"Savings goal")})[type],html,v=>write((s,q,n)=>{
 const a=(['goal','rule'].includes(type)?q:n)[lists[type]],item=a.find(t=>t.id===key)||{id:id()};const vAmt=cents(v.amount||v.target);
 if(vAmt<=0)throw Error(l('Podaj kwotę większą od zera.',"Enter an amount greater than zero."));if(v.name!==undefined&&!v.name.trim())throw Error(l('Podaj nazwę.',"Enter a name."));
 const futureExpense=type==='expense'&&v.date>today();
 const oneOff=futureExpense||(type==='bill'&&x?.cat&&!x.rule);
 if(v.date&&((v.date<n.start&&!(type==='bill'&&x&&x.date<n.start))||(v.date>=n.end&&!oneOff)||(type==='income'&&v.date>today())))throw Error(l('Wybierz datę z bieżącego cyklu.',"Choose a date in the current cycle."));
 const recurring=v.repeat==='monthly'||v.repeat==='variable';
 if(type==='expense'&&(futureExpense||recurring)){
  if(key)n.expenses.splice(n.expenses.indexOf(item),1);
  const bill={id:item.id,name:v.name.trim(),amount:vAmt,date:v.date,cat:v.cat,paid:!futureExpense};
  n.bills.push(bill);
  if(recurring)startBillSeries(q,n,bill,v.repeat);
  return;
 }
 if(type==='plan'&&a.some(t=>t.cat===v.cat&&t.id!==key))throw Error(l('Ta kategoria ma już plan.',"This category already has a budget."));
 if(type==='goal')Object.assign(item,{name:v.name.trim(),balance:item.balance||0,target:vAmt});else{item.amount=vAmt;if(v.name)item.name=v.name.trim();if(v.date)item.date=v.date;if(v.cat)item.cat=v.cat;if(v.day)item.day=Number(v.day);if(type==='bill')item.paid=item.paid||false}
 if(!key)a.push(item);
 if(type==='rule')item.variable=v.mode==='variable';
 if(type==='bill'){
  item.estimated=false;
  const rule=q.rules.find(r=>r.id===item.rule);
  if(rule?.variable){
   if(!rule.lastConfirmed||rule.lastConfirmed<=item.date){
    rule.lastConfirmed=item.date;rule.amount=item.amount;
    for(const later of n.bills)if(later.rule===rule.id&&later.estimated&&later.date>item.date)later.amount=item.amount;
   }
  }else if(recurring&&!item.rule)startBillSeries(q,n,item,v.repeat);
 }
 if(type==='bill'&&x&&x.rule&&!item.scheduled)item.scheduled=x.date
 }))
}
async function action(act,key){
 if(!state)return;
 if(act==='payday-later'){modal.close();return}
 if(act==='payday-calendar'){
  const stamp=cur().end.replaceAll('-','');
  const content=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Payday//Budget//EN','BEGIN:VEVENT','UID:'+id()+'@payday.local','DTSTAMP:'+new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,''),'DTSTART:'+stamp+'T090000','DTEND:'+stamp+'T091000','SUMMARY:Payday - '+l('wpisz nową wypłatę','enter new pay'),'BEGIN:VALARM','TRIGGER:PT0M','ACTION:DISPLAY','DESCRIPTION:Payday','END:VALARM','END:VEVENT','END:VCALENDAR'].join('\r\n')+'\r\n';
  const url=URL.createObjectURL(new Blob([content],{type:'text/calendar;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='Payday-reminder.ics';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);toast(l('Otwórz pobrany plik w kalendarzu i zatwierdź przypomnienie.','Open the downloaded file in your calendar and confirm the reminder.'));return;
 }
 if(act==='pin')return pinSettings();
 if(act==='pin-remove')return pinSettings(true);
 const c=cur(),pr=p();
 if(act==='chart-month'){reportMonth=key;render();$('#report-month')?.scrollIntoView({block:'center'});$('#report-month')?.focus({preventScroll:true});return}
 if(act==='tab'){tab=key;render();return}
 if(act==='salary'){
  return dialog(l('Wypłata za bieżący cykl',"Pay for this cycle"),empty(l('Data wypłaty: ',"Payday: ")+date(c.start))+money(l('Otrzymana wypłata netto',"Take-home pay received"),'salary',c.salary),v=>write((s,q,n)=>{
   const amount=cents(v.salary);
   if(!v.salary||!Number.isSafeInteger(amount)||amount<0)throw Error(l('Sprawdź kwotę wypłaty.',"Check the pay amount."));
   n.salary=amount;
  }));
 }
 if(['setup','schedule','roll'].includes(act))return scheduleForm(act);
 if(lists[act])return entry(act,key);
 if(act.startsWith('del-')){const t=act.slice(4);return dialog(l('Usunąć wpis?',"Delete this entry?"),empty(t==='rule'?l('Dotychczasowe rachunki pozostaną w historii.',"Existing bills will remain in your history."):l('Usunięcie przeliczy odpowiednie zestawienia.',"Deleting this entry will update your totals.")),()=>write((s,q,n)=>{const a=(['goal','rule'].includes(t)?q:n)[lists[t]],i=a.findIndex(x=>x.id===key);if(t==='goal'&&a[i].balance)throw Error(l('Cel z odłożonymi środkami można edytować.',"You can edit a goal with funds already saved."));if(t==='bill'&&a[i].rule)(n.skipped??=[]).push(a[i].rule+'@'+(a[i].scheduled||a[i].date));a.splice(i,1)}),l('Usuń',"Delete"))}
 if(act==='daily'){daily=!daily;render();return}
 if(act==='paid')return write((s,q,n)=>{const x=n.bills.find(x=>x.id===key);if(x.estimated)throw Error(l('Najpierw potwierdź kwotę z zestawienia.',"Confirm the amount on your statement first."));if(x.cat&&!x.paid&&x.date>=n.end)throw Error(l('Jeśli kwotę pobrano wcześniej, zmień datę na dzień pobrania.',"If the payment was taken earlier, change the date to the payment date."));x.paid=!x.paid});
 if(act==='reconcile'){
  const check=balanceCheck(c);
  if(!check?.difference)return;
  const difference=check.difference;
  dialog(l('Rozlicz różnicę salda','Reconcile balance difference'),
   named(l('Nazwa wpisu','Entry name'),difference<0?l('Nierozliczony wydatek','Unaccounted expense'):l('Nierozliczony wpływ','Unaccounted income'))+
   empty(gb(Math.abs(difference)))+
   empty(l('Najpierw sprawdź opłacone rachunki. Jeśli później rozpoznasz wydatek, edytuj ten wpis lub usuń go przed dodaniem właściwej płatności.','Check paid bills first. If you identify the expense later, edit this entry or remove it before adding the actual payment.')),
   v=>write((s,q,n)=>{
    if(balanceCheck(n)?.difference!==difference||!v.name.trim()||!reconcileBalance(n,q,v.name.trim()))throw Error(l('Saldo się zmieniło. Sprawdź je ponownie.','The balance has changed. Check it again.'));
   }));
  return;
 }
 if(act==='balance'){
  const first=pr.cycles.length===1;
  const opening=first?money(l('Saldo tuż przed pierwszą wypłatą',"Balance just before your first pay"),'opening',c.carry,true):'';
  return dialog(l('Kontrola salda',"Balance check"),opening+field(l('Aktualne saldo w banku (£) · puste przywraca obliczenia z wpisów',"Current bank balance (£) · leave blank to use recorded transactions"),'value','number',c.actual===null?'':c.actual/100,'step=".01"')+empty(l('Porównuj saldo tego samego konta. Przed wpisaniem salda oznacz pobrane rachunki jako opłacone. Późniejsze wpisy zmieniają saldo obliczeniowe; kwota nie jest pobierana automatycznie z banku.',"Use the balance from the same account. Before entering the balance, mark withdrawn bills as paid. Subsequent entries adjust the calculated balance; there is no live bank connection.")),v=>write((s,q,n)=>{
   if(first)n.carry=cents(v.opening);
   n.actual=v.value===''?null:cents(v.value);
   n.checkedOn=today();
   n.checkedExpected=metrics(n).expected;
  }));
 }

 if(act==='category')return dialog(l('Nowa kategoria',"New category"),named(l('Nazwa',"Name")),v=>write((s,q)=>{const k=v.name.trim();if(!k||q.cats.some(x=>x.toLowerCase()===k.toLowerCase()))throw Error(l('Wybierz nową nazwę.',"Choose a new name."));q.cats.push(k)}));
 if(act==='rotate')return write((s,q)=>q.order.push(q.order.shift()));
 if(act==='fund')return dialog(l('Przelew na cel',"Transfer to goal"),money(l('Kwota',"Amount"),'amount',null),v=>write((s,q,n)=>{const a=cents(v.amount);if(a<=0||a>metrics(n).free)throw Error(l('Podaj kwotę w granicach wolnych środków.',"Enter an amount within your available funds."));q.goals.find(x=>x.id===key).balance+=a;n.saved+=a}));
 if(act==='whatif'){const m=metrics(c),check=balanceCheck(c,m),base=check?.available??m.free;dialog('What If?',l('<p>Sprawdź dodatkowy, nieplanowany zakup.</p>',"<p>Try an extra, unplanned purchase.</p>")+money(l('Cena zakupu',"Purchase price"),'amount',0)+'<div id="scenario"></div>',()=>true,l('Zamknij',"Close"));const calc=()=>{const cost=cents($('#form').elements.amount.value),after=base-cost;$('#scenario').innerHTML=row(check?l('Do dyspozycji według konta',"Available based on bank balance"):l('Wolne środki',"Free money"),l('Przed: ',"Before: ")+gb(base),gb(after))+row(l('Na dzień',"Daily allowance"),l('Przed: ',"Before: ")+(m.days?gb(Math.floor(base/m.days)):'—'),m.days?gb(Math.floor(after/m.days)):'—')+row(l('Ryzyko',"Risk"),l('Po zakupie',"After purchase"),risk(after))+(after<0?l('<p class="warn">Po tym zakupie zabraknie ',"<p class=\"warn\">This purchase would leave a shortfall of ")+gb(-after)+l(' na zaplanowane płatności.</p>'," for planned payments.</p>"):'')};$('#form').elements.amount.oninput=calc;calc();return}
 if(act==='export'){
  const json=JSON.stringify(state,null,2),filename='PaydayBudget-'+today()+'.json';
  dialog(l('Zapisz kopię danych','Save a backup'),
   empty(l('Kopia zawiera oba profile. Wybierz sposób zapisania i sprawdź, czy plik pojawił się w Pobranych lub Plikach.','The backup contains both profiles. Choose how to save it, then check Downloads or Files.'))+
   '<div class="actions"><button type="button" id="backup-download">'+l('Pobierz plik JSON','Download JSON')+'</button><button type="button" id="backup-copy">'+l('Kopiuj dane','Copy data')+'</button><button type="button" id="backup-share">'+l('Udostępnij / zapisz','Share / save')+'</button></div>'+
   '<p id="backup-status" role="status"></p><label>'+l('Treść kopii · możesz zaznaczyć i skopiować ręcznie','Backup contents · you can select and copy manually')+'<textarea id="backup-text" readonly rows="8"></textarea></label>',()=>true,l('Zamknij','Close'));
  const text=$('#backup-text'),status=$('#backup-status');
  text.value=json;
  $('#backup-download').onclick=()=>{
   const url=URL.createObjectURL(new Blob([json],{type:'application/json'})),link=document.createElement('a');
   link.href=url;link.download=filename;document.body.appendChild(link);link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),60000);
   status.textContent=l('Wysłano żądanie pobrania. Sprawdź folder Pobrane. Jeśli pliku nie ma, wybierz Kopiuj dane lub Udostępnij / zapisz.','Download requested. Check Downloads. If the file is missing, choose Copy data or Share / save.');
  };
  $('#backup-copy').onclick=async()=>{
   try{await navigator.clipboard.writeText(json);status.textContent=l('Skopiowano kopię obu profili. Wklej ją do pliku tekstowego lub do Importuj z tekstu w docelowej aplikacji.','Copied both profiles. Paste into a text file or into Import from text in the destination app.')}
   catch{text.focus();text.select();status.textContent=l('Zaznaczono dane. Użyj Kopiuj w menu przeglądarki lub Ctrl+C.','Backup selected. Use Copy in the browser menu or Ctrl+C.')}
  };
  const file=new File([json],filename,{type:'application/json'});
  $('#backup-share').hidden=!navigator.canShare?.({files:[file]});
  $('#backup-share').onclick=async()=>{
   try{await navigator.share({files:[file],title:'Payday Budget Pro'});status.textContent=l('Zakończono udostępnianie. Sprawdź wybrane miejsce zapisu.','Sharing completed. Check your chosen save location.')}
   catch(error){status.textContent=error.name==='AbortError'?l('Anulowano udostępnianie.','Sharing cancelled.'):l('Udostępnianie się nie udało. Użyj Kopiuj dane.','Sharing failed. Use Copy data.')}
  };
  return;
 }
 if(act==='import-text'){
  dialog(l('Importuj z tekstu','Import from text'),'<label>JSON<textarea name="json" required rows="10"></textarea></label>'+empty(l('Przywrócenie zastąpi dane obu profili na tym urządzeniu.','Restoring replaces both profiles on this device.')),v=>{
   if(v.json.length>20000000)throw Error(l('Kopia jest za duża.','Backup is too large.'));
   const imported=migrateLayout(JSON.parse(v.json));
   if(!valid(imported))throw Error(l('Nieprawidłowa kopia Payday Budget Pro.','Invalid Payday Budget Pro backup.'));
   return write(s=>{Object.assign(s,{version:1,profiles:imported.profiles,active:imported.active});tab=tabs[0];daily=false;hist=reportMonth=cal=''});
  },l('Przywróć oba profile','Restore both profiles'));
  return;
 }

 if(act==='reset-all'){
  return dialog(l('Usunąć dane obu profili?','Delete data for both profiles?'),
   empty(l('Wszystkie cykle, rachunki, wydatki i oszczędności obu profili zostaną usunięte z tego urządzenia. Kopię możesz zapisać wcześniej przez Eksportuj JSON.','All cycles, bills, expenses and savings for both profiles will be removed from this device. You can export a JSON backup first.')),
   async ()=>{
    const saved=await write(draft=>Object.assign(draft,fresh()));
    if(!saved)return false;
    hist=reportMonth=cal='';daily=false;tab=tabs[0];render();
    toast(l('Usunięto dane obu profili.','Data for both profiles has been deleted.'));
   },l('Usuń dane obu profili','Delete both profiles’ data'));
 }
 if(act==='import')$('#file').click()
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b)action(b.dataset.act,b.dataset.key).catch(err=>toast(err.message))});
$('#profile').onchange=async e=>{const v=e.target.value;hist=reportMonth=cal='';daily=false;try{await write(s=>s.active=v)}catch(err){toast(err.message);render()}};
out.onchange=e=>{if(e.target.id==='report-month')reportMonth=e.target.value;else if(e.target.id==='history')hist=e.target.value;else if(e.target.id==='month'&&e.target.value)cal=e.target.value;else return;render()};
out.ondragstart=e=>{drag=e.target.closest('[data-widget]')?.dataset.widget||''};out.ondragover=e=>{if(drag)e.preventDefault()};out.ondrop=async e=>{const k=e.target.closest('[data-widget]')?.dataset.widget;if(!k||!drag||k===drag)return;e.preventDefault();const from=drag;drag='';try{await write((s,q)=>{q.order.splice(q.order.indexOf(from),1);q.order.splice(q.order.indexOf(k),0,from)})}catch(err){toast(err.message)}};out.ondragend=()=>drag='';
function valid(s){
 const str=v=>typeof v==='string'&&v.trim().length>0, num=Number.isSafeInteger,pos=v=>num(v)&&v>=0,dt=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 const day=v=>Number.isInteger(v)&&v>=1&&v<=31,arr=(a,f)=>Array.isArray(a)&&a.every(f),records=(a,f)=>arr(a,x=>x&&str(x.id)&&f(x))&&new Set(a.map(x=>x.id)).size===a.length;
 if(s?.version!==1||!['Łukasz','Żona'].includes(s.active))return false;
 return ['Łukasz','Żona'].every(k=>{const q=s.profiles?.[k];return q&&Object.hasOwn(modes,q.freq)&&day(q.day)&&arr(q.cats,str)&&q.cats.length&&Array.isArray(q.order)&&[...q.order].sort().join(',')==='daily,days'&&records(q.rules,x=>str(x.name)&&pos(x.amount)&&day(x.day))&&records(q.goals,x=>str(x.name)&&pos(x.balance)&&pos(x.target)&&x.target>0)&&arr(q.cycles,(n,i)=>dt(n.start)&&dt(n.end)&&diff(n.start,n.end)>0&&diff(n.start,n.end)<=730&&pos(n.salary)&&num(n.carry)&&pos(n.saved)&&(n.incomes===undefined||records(n.incomes,x=>str(x.name)&&dt(x.date)&&pos(x.amount)))&&(n.actual===null||num(n.actual))&&(!n.closed||num(n.closingBalance)&&pos(n.closingSaved))&&(!n.skipped||arr(n.skipped,str))&&records(n.plans,x=>q.cats.includes(x.cat)&&pos(x.amount))&&records(n.expenses,x=>str(x.name)&&dt(x.date)&&q.cats.includes(x.cat)&&pos(x.amount))&&records(n.bills,x=>str(x.name)&&dt(x.date)&&pos(x.amount)&&typeof x.paid==='boolean'&&(x.cat===undefined||q.cats.includes(x.cat))))&&q.cycles.every((n,i)=>i===0||n.start===q.cycles[i-1].end&&q.cycles[i-1].closed)})
}
$('#file').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;if(f.size>20000000)throw Error(l('Plik jest za duży.',"The file is too large."));const imported=migrateLayout(JSON.parse(await f.text()));if(!valid(imported))throw Error(l('Nieprawidłowa kopia Payday Budget Pro.',"Invalid Payday Budget Pro backup."));dialog(l('Przywrócić oba profile?',"Restore both profiles?"),empty(l('Import zastąpi obecne budżety. Możesz najpierw wyeksportować obecną kopię.',"Importing will replace your current budgets. You can export a backup first.")),()=>write(s=>{Object.assign(s,{version:1,profiles:imported.profiles,active:imported.active});tab=l('Pulpit',"Dashboard");daily=false;hist=cal=''}),l('Przywróć',"Restore"))}catch(err){toast(err.message)}finally{e.target.value=''}};
try{const open=indexedDB.open('payday-budget-pro',1);open.onupgradeneeded=()=>open.result.createObjectStore('budget');db=await req(open);const saved=await req(db.transaction('budget').objectStore('budget').get(1));revision=saved?.revision||0;if(saved?.encrypted)showUnlock();else{state=migrateLayout(saved?.state||fresh());render()}}catch{out.textContent=l('Nie udało się otworzyć lokalnej bazy. Sprawdź, czy przeglądarka pozwala zapisywać dane.',"Could not open the local database. Check that your browser allows data storage.")}
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>toast(l('Tryb offline jest niedostępny.',"Offline mode is unavailable.")));

function refreshDay(){if(state&&!document.hidden&&today()!==renderedDate)render()}
document.addEventListener('visibilitychange',refreshDay);
window.addEventListener('pageshow',refreshDay);
setInterval(refreshDay,60000);
