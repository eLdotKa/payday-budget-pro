const key='payday-language';
let language='pl';
try{language=localStorage.getItem(key)==='en'?'en':'pl'}catch{}
export const l=(polish,english)=>language==='en'?english:polish;
export function switchLanguage(){
 localStorage.setItem(key,language==='pl'?'en':'pl');
 location.reload();
}
