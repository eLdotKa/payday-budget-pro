import {l} from './language.mjs';
import {diff,iso,metrics,balanceCheck,today} from './engine.mjs';

export function forecast(c,asOf=today()){
 const length=Math.max(1,diff(c.start,c.end));
 const pivot=Math.max(0,Math.min(length-1,diff(c.start,asOf)));
 const flows=Array(length).fill(0), booked=Array(length).fill(0), paidByCategory=new Map();
 const index=date=>Math.min(length-1,Math.max(0,diff(c.start,date)));
 for(const e of c.expenses){
  booked[Math.min(pivot,index(e.date))]+=e.amount;
  if(!e.reconciliation)paidByCategory.set(e.cat,(paidByCategory.get(e.cat)||0)+e.amount);
 }
 for(const entry of c.incomes||[])booked[Math.min(pivot,index(entry.date))]-=entry.amount;
 const m=metrics(c,asOf),reserved=new Map();
 for(const bill of c.bills){
  if(bill.paid)booked[Math.min(pivot,index(bill.date))]+=bill.amount;
  else if(bill.date<c.end){
   flows[Math.max(pivot,index(bill.date))]+=bill.amount;
   reserved.set(bill.cat,(reserved.get(bill.cat)||0)+bill.amount);
  }
 }
 const plans=new Map(c.plans.map(p=>[p.cat,p.amount]));
 const futureDays=length-pivot-1;
 let projectedSpend=0;
 for(const cat of new Set([...plans.keys(),...paidByCategory.keys()])){
  const remaining=Math.max(0,(plans.get(cat)||0)-m.used(cat)-(reserved.get(cat)||0));
  const trend=(paidByCategory.get(cat)||0)*futureDays/(pivot+1);
  projectedSpend+=Math.max(remaining,Math.round(trend));
 }
 // Earlier savings transfers have no recorded date. Apply their total at the snapshot.
 const result=[],check=balanceCheck(c,m,asOf);
 let balance=c.salary+c.carry;
 for(let day=0;day<=pivot;day++){
  const date=iso(new Date(Date.parse(c.start)+day*86400000));
  balance-=booked[day];
  if(day===pivot)balance+= (check?.difference||0)-c.saved;
  result.push({date,value:balance});
 }
 const projected=[{...result[pivot]}];
 const dueNow=c.bills.filter(b=>!b.paid&&index(b.date)<=pivot&&b.date<c.end).reduce((a,b)=>a+b.amount,0);
 balance-=dueNow;
 if(!futureDays||dueNow){if(!futureDays)balance-=projectedSpend;projected.push({date:result[pivot].date,value:balance});}
 for(let d=1;d<=futureDays;d++){
  balance-=flows[pivot+d]+Math.round(projectedSpend*d/futureDays)-Math.round(projectedSpend*(d-1)/futureDays);
  projected.push({date:iso(new Date(Date.parse(c.start)+(pivot+d)*86400000)),value:balance});
 }
 return {history:result,projected,end:balance,check,length};
}

export function forecastView(c,gb,date){
 const f=forecast(c),all=[...f.history,...f.projected],values=all.map(p=>p.value);
 const low=Math.min(...values,0),high=Math.max(...values,1),x=p=>64+440*diff(c.start,p.date)/Math.max(1,f.length-1),y=v=>15+116*(high-v)/(high-low);
 const path=(a)=>a.map(p=>x(p).toFixed(1)+','+y(p.value).toFixed(1)).join(' ');
 const grid=[high,(high+low)/2,low].map(v=>'<line x1="64" x2="504" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#d8e3db"/><text x="60" y="'+(y(v)+4)+'" text-anchor="end">£'+Math.round(v/100).toLocaleString('en-GB')+'</text>').join('');
 const end=f.projected.at(-1),dot=f.history.at(-1);
 return '<div class="forecast-sum">'+gb(f.end)+l('</div><p>Szacowane saldo na ',"</div><p>Estimated balance on ")+date(end.date)+l(' przed następną wypłatą.</p><svg class="projection" viewBox="0 0 516 146" role="img" aria-label="Przebieg salda i prognoza do końca cyklu">'," before your next payday.</p><svg class=\"projection\" viewBox=\"0 0 516 146\" role=\"img\" aria-label=\"Balance history and forecast to the end of the cycle\">")+grid+'<polyline points="'+path(f.history)+'" fill="none" stroke="#24574b" stroke-width="3"/><polyline points="'+path(f.projected)+'" fill="none" stroke="#9a5717" stroke-width="3" stroke-dasharray="6 4"/><circle cx="'+x(dot)+'" cy="'+y(dot.value)+'" r="4" fill="#24574b"/><circle cx="'+x(end)+'" cy="'+y(end.value)+'" r="4" fill="#9a5717"/></svg><div class="line"><small>'+date(c.start)+'</small><small>'+date(end.date)+l('</small></div><p class="chart-key">━ Saldo z wpisów　<span>┄ Prognoza</span></p><details><summary>Jak liczymy prognozę?</summary><p>',"</small></div><p class=\"chart-key\">━ Recorded balance　<span>┄ Forecast</span></p><details><summary>How is the forecast calculated?</summary><p>")+ (f.check?l('Punktem wyjścia jest ostatnie podane saldo bankowe, skorygowane o kolejne wpisy. ',"The forecast starts from your last bank balance, adjusted for subsequent entries. "):l('Punktem wyjścia jest saldo z zapisanych operacji. ',"The forecast starts from your recorded balance. "))+l('Odliczamy oczekujące rachunki do końca cyklu. Dla każdej kategorii przyjmujemy większą z dwóch kwot: pozostały plan albo prognozę z dotychczasowego dziennego tempa wydatków. Przelewy na oszczędności bez daty uwzględniamy w punkcie bieżącym.</p></details>',"We deduct outstanding bills due before the cycle ends. For each category we use the higher of the remaining plan and the projection based on daily spending so far. Savings transfers without a recorded date are included at the current point.</p></details>");
}
