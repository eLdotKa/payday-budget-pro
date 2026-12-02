export const cats=['Food','Fuel','Household','Shopping','Gaming','Entertainment','Travel','Health','Pets','Other'];
export const id=()=>crypto.randomUUID();
export const iso=d=>d.toISOString().slice(0,10);
export const today=()=>{const d=new Date();return iso(new Date(d.getTime()-d.getTimezoneOffset()*60000))};
export const diff=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000);
export function monthDate(year,month,day){return iso(new Date(Date.UTC(year,month,Math.min(day,new Date(Date.UTC(year,month+1,0)).getUTCDate()))))}
export function next(start,freq,day){const d=new Date(start);const sameMonth=monthDate(d.getUTCFullYear(),d.getUTCMonth(),day);return freq==='monthly'&&sameMonth>start?sameMonth:freq==='weekly'?iso(new Date(+d+7*86400000)):monthDate(d.getUTCFullYear(),d.getUTCMonth()+1,day)}
export function occurrences(start,end,day){let d=new Date(start), dates=[];for(let i=0;monthDate(d.getUTCFullYear(),d.getUTCMonth()+i,1)<end;i++){let s=monthDate(d.getUTCFullYear(),d.getUTCMonth()+i,day);if(s>=start&&s<end)dates.push(s)}return dates}
export function cycle(start,salary,freq,day,carry=0){return {start,end:next(start,freq,day),salary,carry,actual:null,expenses:[],plans:[],bills:[],saved:0}}
export const sum=(a,f)=>a.reduce((n,x)=>n+f(x),0);
export function metrics(c,date=today()){
 const spent=sum(c.expenses,x=>x.amount), paid=sum(c.bills.filter(x=>x.paid),x=>x.amount),due=sum(c.bills.filter(x=>!x.paid),x=>x.amount);
 const used=cat=>sum(c.expenses.filter(x=>x.cat===cat),x=>x.amount)+sum(c.bills.filter(x=>x.cat===cat&&x.paid),x=>x.amount);
 const reserved=cat=>sum(c.bills.filter(x=>x.cat===cat&&!x.paid),x=>x.amount);
 const remaining=sum(c.plans,x=>Math.max(0,x.amount-used(x.cat)-reserved(x.cat)));
 const income=sum(c.incomes||[],x=>x.amount);
 const expected=c.salary+c.carry+income-spent-paid-c.saved;
 const adjustment=Number.isSafeInteger(c.actual)&&Number.isSafeInteger(c.checkedExpected)?c.actual-c.checkedExpected:0;
 const balance=expected+adjustment,free=balance-due-remaining,days=Math.max(0,diff(date<c.start?c.start:date,c.end));
 return {income,spent,paid,due,remaining,expected,balance,adjustment,free,days,daily:days?Math.floor(free/days):0,used,reserved}
}
export function makeProfile(){return {freq:'monthly',day:1,cycles:[],rules:[],cats:[...cats],order:['daily','days'],goals:[]}}
export const fresh=()=>({version:1,active:'Łukasz',profiles:{'Łukasz':makeProfile(),'Żona':makeProfile()}});

export function migrateLayout(state){
 for(const profile of Object.values(state?.profiles??{})){
  if(Array.isArray(profile?.order))profile.order=profile.order.filter(key=>key!=='expected'&&key!=='gap');
 }
 return state;
}

export function fillBills(c,rule){
 const start=rule.start && rule.start>c.start ? rule.start : c.start;
 for(const date of occurrences(start,c.end,rule.day)){
  const exists=c.bills.some(b=>b.rule===rule.id&&(b.scheduled||b.date)===date);
  if(exists||(c.skipped||[]).includes(rule.id+'@'+date))continue;
  c.bills.push({id:id(),rule:rule.id,name:rule.name,date,scheduled:date,amount:rule.amount,
   estimated:rule.variable===true,paid:false,...(rule.cat?{cat:rule.cat}:{})});
 }
}
export function startBillSeries(profile,c,bill,mode){
 const rule={id:id(),name:bill.name,day:Number(bill.date.slice(-2)),start:bill.date,
  amount:bill.amount,variable:mode==='variable',...(bill.cat?{cat:bill.cat}:{})};
 profile.rules.push(rule);
 bill.rule=rule.id;
 bill.scheduled=bill.date;
 fillBills(c,rule);
}

export function monthlySpending(cycles, asOf=today()){
 const months=new Map();
 function month(key){
  if(!months.has(key))months.set(key,{key,salary:0,income:0,expenses:0,bills:0,items:[]});
  return months.get(key);
 }
 for(const cycle of cycles){
  month(cycle.start.slice(0,7)).salary+=cycle.salary;
  for(const entry of cycle.incomes||[])month(entry.date.slice(0,7)).income+=entry.amount;
  for(const [entries,kind] of [[cycle.expenses,'expenses'],[cycle.bills.filter(b=>b.paid),'bills']]){
   for(const item of entries){
    const bucket=month(item.date.slice(0,7));
    bucket[kind]+=item.amount;
    bucket.items.push({...item,category:item.cat||'Rachunki'});
   }
  }
 }
 if(!months.size)return [];
 const keys=[...months.keys()].sort();
 const end=[keys.at(-1),asOf.slice(0,7)].sort().at(-1);
 for(let key=keys[0];key<end;){
  month(key);
  const [year,num]=key.split('-').map(Number);
  key=monthDate(year,num,1).slice(0,7);
 }
 month(end);
 return [...months.values()].sort((a,b)=>b.key.localeCompare(a.key));
}

export function balanceCheck(c, m=metrics(c), day=today()){
 if(!Number.isSafeInteger(c.actual)||!Number.isSafeInteger(c.checkedExpected))return null;
 return {difference:m.adjustment,available:m.free,balance:m.balance,confirmed:c.checkedOn===day&&c.checkedExpected===m.expected};
}

export function reconcileBalance(c,profile,name,day=today()){
 const check=balanceCheck(c,metrics(c,day),day);
 if(!check||!check.difference||day<c.start||day>=c.end)return false;
 const entry={id:id(),name,date:day,amount:Math.abs(check.difference),reconciliation:true};
 if(check.difference<0){
  entry.cat='Unaccounted';
  if(!profile.cats.includes(entry.cat))profile.cats.push(entry.cat);
  c.expenses.push(entry);
 }else{
  (c.incomes??=[]).push(entry);
 }
 c.actual=metrics(c,day).expected;
 c.checkedExpected=c.actual;c.checkedOn=day;
 return true;
}
