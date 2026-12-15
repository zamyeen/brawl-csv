/* Pure helpers for selecting and ranking brawler trophy overlays. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;if(root)root.BrawlBrawlerOverlay=api;})(typeof globalThis!=="undefined"?globalThis:null,function(){
 "use strict";
 const DAY=86400000;
 const key=b=>Number.isSafeInteger(Number(b.id))&&Number(b.id)>0?"id:"+Number(b.id):"name:"+String(b.name||"").trim().toUpperCase();
 function windowStages(stages,range="7",start="",end=""){
   const sorted=stages.filter(s=>Number.isFinite(Date.parse(s.timestamp))).slice().sort((a,b)=>a.timestamp.localeCompare(b.timestamp));
   if(range==="all"||!sorted.length)return sorted;
   if(range==="today"){
     const current=sorted.at(-1);
     if(current.note==="Current account")return sorted.slice(-2);
     return sorted.slice(-1);
   }
   const endTime=range==="custom"&&end?Date.parse(end+"T23:59:59.999"):Date.parse(sorted.at(-1).timestamp);
   const startTime=range==="custom"?(start?Date.parse(start+"T00:00:00"):-Infinity):endTime-Number(range)*DAY;
   if(!Number.isFinite(endTime)||Number.isNaN(startTime)||startTime>endTime)return [];
   const eligible=sorted.filter(s=>Date.parse(s.timestamp)<=endTime);
   const inside=eligible.filter(s=>Date.parse(s.timestamp)>=startTime);
   if(range==="custom")return inside;
   const baseline=eligible.filter(s=>Date.parse(s.timestamp)<startTime).at(-1);
   return baseline?[baseline,...inside]:inside;
 }
 function summaries(stages,classes={}){
   const byId=new Map();
   stages.forEach((stage,index)=>stage.brawlers.forEach(b=>{
     if(!Number.isSafeInteger(b.trophies)||b.trophies<0)return;
     const id=key(b);
     if(!byId.has(id))byId.set(id,{id,name:b.name,cls:classes[id]||"Unknown",points:[]});
     const row=byId.get(id);row.name=b.name;row.points.push({at:Date.parse(stage.timestamp),value:b.trophies,note:stage.note||"",live:stage.note==="Current account",index});
   }));
   return [...byId.values()].map(row=>{
     const first=row.points[0],last=row.points.at(-1),comparable=first.index===0&&last.index===stages.length-1&&row.points.length>1;
     const movement=row.points.slice(1).reduce((n,p,i)=>n+Math.abs(p.value-row.points[i].value),0);
     return {...row,first:first.value,last:last.value,delta:comparable?last.value-first.value:null,movement,changed:movement>0,comparable};
   });
 }
 function filterRows(rows,{change="changed",cls="all",min=0,sort="absolute"}={}){
   const out=rows.filter(r=>(cls==="all"||r.cls===cls)&&
      (change==="all"||change==="changed"&&r.changed||change==="gained"&&r.delta>0||change==="lost"&&r.delta<0)&&
      (!min||(r.delta!==null&&Math.abs(r.delta)>=min)));
   const net=r=>r.delta===null?0:r.delta;
   const compare=(a,b)=>sort==="gain"?net(b)-net(a):sort==="loss"?net(a)-net(b):sort==="trophies"?b.last-a.last:sort==="name"?0:Math.abs(net(b))-Math.abs(net(a))||b.movement-a.movement;
   return out.sort((a,b)=>compare(a,b)||a.name.localeCompare(b.name));
 }
 function presetIds(rows,preset,custom=[]){
   if(preset==="custom")return rows.filter(r=>custom.includes(r.id)).map(r=>r.id);
   if(preset==="changed")return rows.filter(r=>r.changed&&r.comparable).map(r=>r.id);
   return filterRows(rows,{change:"all",sort:"absolute"}).filter(r=>r.comparable).slice(0,Number(preset)||5).map(r=>r.id);
 }
 function color(index){return "hsl("+Math.round((index*137.508+45)%360)+" "+(index%2?75:88)+"% "+(index%3===0?65:58)+"%)";}
 function chartPoints(row,mode){return row.points.map(p=>({...p,value:mode==="net"?p.value-row.first:p.value,actual:p.value}));}
 return {windowStages,summaries,filterRows,presetIds,color,chartPoints};
});