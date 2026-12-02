const iterations=600000;
const encode=b=>btoa(Array.from(new Uint8Array(b),x=>String.fromCharCode(x)).join(''));
const decode=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
export async function pinKey(pin,salt){
 const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:decode(salt),iterations},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function newVault(pin){
 if(!/^\d{6,12}$/.test(pin))throw Error('PIN: 6–12');
 const salt=encode(crypto.getRandomValues(new Uint8Array(16)));
 return {salt,key:await pinKey(pin,salt)};
}
export async function sealState(state,vault){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},vault.key,new TextEncoder().encode(JSON.stringify(state)));
 return {format:'payday-aes-gcm-v1',salt:vault.salt,iv:encode(iv),data:encode(data)};
}
export async function openState(record,pin){
 if(record.format!=='payday-aes-gcm-v1')throw Error('Unsupported vault');
 const vault={salt:record.salt,key:await pinKey(pin,record.salt)};
 const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(record.iv)},vault.key,decode(record.data));
 return {state:JSON.parse(new TextDecoder().decode(bytes)),vault};
}
