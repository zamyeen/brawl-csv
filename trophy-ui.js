/* Cloud brawler history and stage comparisons. */
(() => {
 "use strict";
 const $=id=>document.getElementById(id),engine=window.BrawlTrophyHistory;
 const fmt=n=>new Intl.NumberFormat().format(n),signed=n=>(n>0?"+":"")+fmt(n);
 let player=null,cloud=[],current=null,stages=[],comparison=null;
 function fromCloud(row){
   const t=Date.parse(row.captured_at||row.date+"T12:00:00.000Z");
   if(!Number.isFinite(t))return null;
   return engine.normalizeStage({timestamp:new Date(t).toISOString(),total:Number(row.trophies),brawlers:row.brawlers,source:"auto",note:"Cloud snapshot"});
 }
 function refresh(){
   if(!player)return;
   let local=[];try{if(!cloud.length)local=engine.list(localStorage,player.tag).map(s=>({...s,note:"Browser checkpoint"+(s.note?" · "+s.note:"")}));}catch{}
   stages=[...cloud,...local,...(current?[current]:[])].sort((a,b)=>a.timestamp.localeCompare(b.timestamp));
   const select=$("trophyTrendBrawler"),prev=select.value,names=new Map();
   stages.forEach(s=>s.brawlers.forEach(b=>names.set(engine.brawlerKey(b),b.name)));
   select.replaceChildren(new Option("Choose a brawler",""));
   [...names].sort((a,b)=>a[1].localeCompare(b[1])).forEach(([id,name])=>select.add(new Option(name,id)));
   select.value=names.has(prev)?prev:"";
   $("trophyStatus").textContent=cloud.length?cloud.length+" daily cloud checkpoints + current account.": "No cloud snapshots available; existing browser checkpoints, if any, are shown with the current account.";
   for(const id of ["trophyEarlierStage","trophyLaterStage"]){
     const el=$(id);el.replaceChildren(new Option("Choose a checkpoint",""));
     stages.forEach((s,i)=>el.add(new Option(new Date(s.timestamp).toLocaleString()+" · "+fmt(s.total)+" trophies · "+(s.note||"Checkpoint"),String(i))));
     el.value="";
   }
   $("trophyCompareStages").disabled=true;$("trophyStageComparison").hidden=true;comparison=null;draw();
 }
 function draw(){
   const key=$("trophyTrendBrawler").value;
   window.BrawlInteractiveHistory.draw($("trophyTrendChart"),[{name:player?.name||player?.tag,points:key?engine.trophySeries(stages,key).map(p=>({at:Date.parse(p.timestamp),value:p.value,note:p.note,live:p.note==="Current account"})):[]}],{title:key?$("trophyTrendBrawler").selectedOptions[0].textContent:"Brawler trophy history",unit:"trophies",empty:key?"No reported trophies for this brawler.":"Choose a brawler to view its history."});
 }
 function renderRows(){
   if(!comparison)return;
   const root=$("trophyDifferenceRows");root.replaceChildren();
   comparison.rows.filter(r=>$("trophyShowUnchanged").checked||r.status!=="unchanged").forEach(r=>{
     const tr=document.createElement("tr");tr.className="trophy-change-"+r.status;
     [r.name,r.before===null?"Not reported":fmt(r.before),r.after===null?"Not reported":fmt(r.after),r.delta===null?"—":signed(r.delta),r.status].forEach((v,i)=>{const td=document.createElement("td");td.textContent=v;if(i===3)td.className="trophy-delta-"+r.status;tr.append(td);});root.append(tr);
   });
 }
 function compare(){
   const a=$("trophyEarlierStage").value,b=$("trophyLaterStage").value;if(a===""||b===""||a===b)return;
   comparison=engine.compare(stages[Math.min(+a,+b)],stages[Math.max(+a,+b)]);
   $("trophyStageComparison").hidden=false;
   $("trophyAccountDifference").textContent=signed(comparison.accountDelta);
   $("trophyComparableGains").textContent=signed(comparison.gains);
   $("trophyComparableLosses").textContent=signed(comparison.losses);
   $("trophyChangedBrawlers").textContent=fmt(comparison.rows.filter(r=>r.delta!==null&&r.delta!==0).length);
   $("trophyStageExplanation").textContent="Shared brawler changes: "+signed(comparison.netComparable)+". "+comparison.unreported+" brawlers not reported in both stages; their changes are unavailable. Account change not attributed to shared brawlers: "+signed(comparison.unattributed)+".";
   window.BrawlTrophyCharts.deltaBars($("trophyDeltaChart"),comparison);renderRows();
 }
 $("trophyTrendBrawler").addEventListener("change",draw);
 ["trophyEarlierStage","trophyLaterStage"].forEach(id=>$(id).addEventListener("change",()=>{
   const a=$("trophyEarlierStage").value,b=$("trophyLaterStage").value;
   $("trophyCompareStages").disabled=a===""||b===""||a===b;$("trophyStageComparison").hidden=true;
 }));
 $("trophyCompareStages").addEventListener("click",compare);$("trophyShowUnchanged").addEventListener("change",renderRows);
 document.addEventListener("brawl:player-loaded",e=>{player=e.detail;cloud=[];current=null;try{current=engine.fromPlayer(player,{note:"Current account"});}catch{}refresh();});
 document.addEventListener("brawl:daily-history-loaded",e=>{if(!player||e.detail.tag!==player.tag)return;cloud=(e.detail.snapshots||[]).map(fromCloud).filter(Boolean);refresh();});
})();