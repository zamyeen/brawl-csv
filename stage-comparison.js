/* Pure helpers for comparing two independently captured account histories. */
(function(root,factory){
 const api=factory();
 if(typeof module==="object"&&module.exports)module.exports=api;
 if(root)root.BrawlStageComparison=api;
})(typeof globalThis!=="undefined"?globalThis:null,function(){
 "use strict";
 const DAY=86400000;
 const valid=Number.isFinite;
 function normalize(rows){
   const byDate=new Map();
   for(const row of Array.isArray(rows)?rows:[]){
     if(!row||typeof row.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(row.date))continue;
     const day=Date.parse(row.date+"T00:00:00Z");
     if(!valid(day)||new Date(day).toISOString().slice(0,10)!==row.date)continue;
     const at=Date.parse(row.captured_at);
     if(!valid(at)||!Array.isArray(row.brawlers)||row.trophies==null||!valid(Number(row.trophies))||Number(row.trophies)<0)continue;
     const entry={...row,at,trophies:Number(row.trophies)};
     if(!byDate.has(row.date)||byDate.get(row.date).at<at)byDate.set(row.date,entry);
   }
   return [...byDate.values()].sort((a,b)=>a.at-b.at);
 }
 function sharedDates(a,b){
   const dates=new Set(b.map(r=>r.date));
   return [...new Set(a.map(r=>r.date).filter(d=>dates.has(d)))].sort();
 }
 function interval(rows,start,end){
   const a=rows.find(r=>r.date===start),b=rows.find(r=>r.date===end);
   if(!a||!b||a.at>=b.at)return null;
   return rows.filter(r=>r.at>=a.at&&r.at<=b.at);
 }
 function endpoint(rows,get){
   const first=rows?.[0],last=rows?.at(-1);
   const before=first?get(first):null,after=last?get(last):null;
   return {before:valid(before)?before:null,after:valid(after)?after:null,delta:valid(before)&&valid(after)?after-before:null};
 }
 function movement(rows,get){
   let previous=null,total=0;
   for(const row of rows||[]){
     const v=get(row);
     if(valid(v)){if(valid(previous))total+=Math.abs(v-previous);previous=v;}
   }
   return total;
 }
 function netPoints(rows,get,elapsed=false){
   const base=rows?.[0],end=rows?.at(-1);
   if(!base||!end)return [];
   const first=get(base);
   // Never silently rebase a missing initial observation.
   if(!valid(first)||!valid(get(end)))return [];
   return rows.flatMap(row=>{
     const value=get(row);
     if(!valid(value))return [];
     return [{at:elapsed?row.at-base.at:row.at,actualAt:row.at,value:value-first,actual:value,note:row.date+" UTC checkpoint"}];
   });
 }
 function brawlerRows(a,b,key,classes={}){
   const names=new Map();
   for(const row of [...a,...b])for(const x of row.brawlers)names.set(key(x),x.name||key(x));
   const maps=new Map([...a,...b].map(row=>[row,new Map(row.brawlers.map(x=>[key(x),x.trophies]))]));
   return [...names].map(([id,name])=>{
     const get=row=>maps.get(row)?.get(id);
     const left=endpoint(a,get),right=endpoint(b,get);
     return {id,name,cls:classes[id]||"Unknown",a:left,b:right,difference:difference(left.delta,right.delta),
       changed:movement(a,get)>0||movement(b,get)>0,rank:Math.max(Math.abs(left.delta??0),Math.abs(right.delta??0)),get};
   });
 }
 function difference(a,b){return valid(a)&&valid(b)?a-b:null;}
 function filterBrawlers(rows,{changed=true,cls="all",search=""}={}){
   const q=search.trim().toLowerCase();
   return rows.filter(r=>(!changed||r.changed)&&(cls==="all"||r.cls===cls)&&r.name.toLowerCase().includes(q))
    .sort((a,b)=>b.rank-a.rank||a.name.localeCompare(b.name));
 }
 return {DAY,normalize,sharedDates,interval,endpoint,movement,netPoints,brawlerRows,difference,filterBrawlers};
});