/* Cloud brawler history and stage comparisons. */
(() => {
 "use strict";
 const $=id=>document.getElementById(id),engine=window.BrawlTrophyHistory;
 const fmt=n=>new Intl.NumberFormat().format(n),signed=n=>(n>0?"+":"")+fmt(n);
 let player=null,cloud=[],current=null,stages=[],comparison=null;
 const overlay=window.BrawlBrawlerOverlay;
 let classes={},classPromise=null,selected=new Set(),lastRows=[],lastShown=[],colors=new Map();
 function fromCloud(row){
   const t=Date.parse(row.captured_at||row.date+"T12:00:00.000Z");
   if(!Number.isFinite(t))return null;
   return engine.normalizeStage({timestamp:new Date(t).toISOString(),total:Number(row.trophies),brawlers:row.brawlers,source:"auto",note:"Cloud snapshot"});
 }
 function refresh(){
   if(!player)return;
   let local=[];try{if(!cloud.length)local=engine.list(localStorage,player.tag).map(s=>({...s,note:"Browser checkpoint"+(s.note?" · "+s.note:"")}));}catch{}
   stages=[...cloud,...local,...(current?[current]:[])].sort((a,b)=>a.timestamp.localeCompare(b.timestamp));
   $("trophyStatus").textContent=cloud.length?cloud.length+" daily cloud checkpoints + current account.": "No cloud snapshots available; existing browser checkpoints, if any, are shown with the current account.";
   for(const id of ["trophyEarlierStage","trophyLaterStage"]){
     const el=$(id);el.replaceChildren(new Option("Choose a checkpoint",""));
     stages.forEach((s,i)=>el.add(new Option(new Date(s.timestamp).toLocaleString()+" · "+fmt(s.total)+" trophies · "+(s.note||"Checkpoint"),String(i))));
     el.value="";
   }
   $("trophyCompareStages").disabled=true;$("trophyStageComparison").hidden=true;comparison=null;draw();
 }
 function colorFor(id){if(!colors.has(id))colors.set(id,overlay.color(colors.size));return colors.get(id);}
 function loadClasses(){
   if(classPromise)return classPromise;
   $("brawlerOverlayClassStatus").textContent="Loading class metadata…";
   classPromise=fetch("https://api.brawlapi.com/v1/brawlers",{credentials:"omit",signal:AbortSignal.timeout(10000)}).then(async r=>{
     if(!r.ok)throw Error("Class metadata unavailable");
     const data=await r.json();if(!Array.isArray(data.list))throw Error("Invalid class data");
     classes={};data.list.forEach(b=>{if(Number.isSafeInteger(b.id)&&typeof b.class?.name==="string")classes["id:"+b.id]=b.class.name;});
     const el=$("brawlerOverlayClass"),previous=el.value;
     el.replaceChildren(new Option("All classes","all"));
     [...new Set([...Object.values(classes),"Unknown"])].sort().forEach(c=>el.add(new Option(c,c)));
     el.value=[...el.options].some(o=>o.value===previous)?previous:"all";
     $("brawlerOverlayClassStatus").textContent="Classes use current public roster metadata; unmatched brawlers are Unknown.";
     if(player)draw();
   }).catch(()=>{$("brawlerOverlayClassStatus").textContent="Class metadata unavailable; other filters still work.";});
   return classPromise;
 }
 function rangeSettings(){
   const preset=$("brawlerOverlayPreset").value,oldest=preset==="changed";
   $("brawlerOverlayRange").disabled=oldest;$("brawlerOverlayChange").disabled=oldest;
   $("brawlerOverlayDates").hidden=oldest||$("brawlerOverlayRange").value!=="custom";
   return {preset,range:oldest?"all":$("brawlerOverlayRange").value,change:oldest?"changed":$("brawlerOverlayChange").value};
 }
 function draw(){
   const {preset,range,change}=rangeSettings();
   const period=overlay.windowStages(stages,range,$("brawlerOverlayStart").value,$("brawlerOverlayEnd").value);
   const rows=overlay.summaries(period,classes);
   const filters={change,cls:$("brawlerOverlayClass").value,min:Math.max(0,Number($("brawlerOverlayMin").value)||0),sort:$("brawlerOverlaySort").value};
   lastRows=overlay.filterRows(rows,filters);
   const ids=new Set(overlay.presetIds(lastRows,preset,[...selected]));
   if(preset!=="custom")selected=ids;
   lastShown=lastRows.filter(r=>ids.has(r.id));
   const mode=$("brawlerOverlayMode").value;
   const tracks=lastShown.map(r=>({name:r.name,color:colorFor(r.id),points:overlay.chartPoints(r,mode)}));
   window.BrawlInteractiveHistory.draw($("trophyTrendChart"),tracks,{title:mode==="net"?"Net trophy change":"Brawler trophy history",unit:"trophies",signed:mode==="net",externalLegend:true,empty:period.length<2?"Not enough saved checkpoints in this range.":"No brawlers selected or matching your filters."});
   const date=s=>new Date(s.timestamp).toLocaleString();
   const changed=rows.filter(r=>r.changed).length;
   $("brawlerOverlaySummary").textContent=lastShown.length+" displayed · "+lastRows.length+" matching · "+changed+" changed in range"+(period.length?" · "+date(period[0])+" → "+date(period.at(-1)):"")+(preset==="changed"?" · Comparable at oldest and latest stages; includes changes that returned to baseline.":"")+(mode==="net"?" · Each line starts from its first reported value.":"")+(lastShown.length>20?" · Use the list below to isolate a brawler.":"");
   renderPicker();
 }
 function renderPicker(){
   const list=$("brawlerOverlayList"),search=$("brawlerOverlaySearch").value.trim().toLowerCase();
   list.replaceChildren();
   $("brawlerOverlayPickerSummary").textContent="Choose brawlers · "+lastShown.length+" displayed";
   const displayed=new Set(lastShown.map(r=>r.id));
   const matching=lastRows.filter(r=>r.name.toLowerCase().includes(search));
   if(!matching.length){const p=document.createElement("p");p.className="feature-muted";p.textContent="No matching brawlers. Try All brawlers or a wider time range.";list.append(p);}
   matching.forEach(r=>{
     const row=document.createElement("div");row.className="brawler-overlay-row";
     const box=document.createElement("input");box.type="checkbox";box.checked=displayed.has(r.id);box.setAttribute("aria-label","Overlay "+r.name);
     const swatch=document.createElement("span");swatch.className="brawler-overlay-swatch";swatch.style.background=colorFor(r.id);swatch.style.opacity=box.checked?"1":".35";
     const name=document.createElement("span");name.className="brawler-overlay-name";const strong=document.createElement("strong");strong.textContent=r.name;const sub=document.createElement("small");sub.textContent=r.cls+(r.delta===null?" · Incomplete endpoints":r.changed&&r.delta===0?" · Changed, net zero":"");name.append(strong,sub);
     const value=document.createElement("span");value.className="brawler-overlay-value";value.textContent=fmt(r.last)+" trophies";
     const delta=document.createElement("span");delta.className="brawler-overlay-delta "+(r.delta>0?"gain":r.delta<0?"loss":"");delta.textContent=r.delta===null?"—":signed(r.delta);
     const solo=document.createElement("button");solo.type="button";solo.className="secondary";solo.textContent="Solo";solo.setAttribute("aria-label","Show only "+r.name);
     function toCustom(){if($("brawlerOverlayPreset").value==="changed"){$("brawlerOverlayRange").value="all";$("brawlerOverlayChange").value="changed";}$("brawlerOverlayPreset").value="custom";}
     box.addEventListener("change",()=>{selected=new Set(lastShown.map(x=>x.id));if(box.checked)selected.add(r.id);else selected.delete(r.id);toCustom();draw();});
     name.addEventListener("click",()=>box.click());
     solo.addEventListener("click",()=>{selected=new Set([r.id]);toCustom();draw();});
     row.append(box,swatch,name,value,delta,solo);list.append(row);
   });
 }
 function customSelect(ids){
   if($("brawlerOverlayPreset").value==="changed"){$("brawlerOverlayRange").value="all";$("brawlerOverlayChange").value="changed";}
   $("brawlerOverlayPreset").value="custom";selected=new Set(ids);draw();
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
 ["brawlerOverlayPreset","brawlerOverlayRange","brawlerOverlayChange","brawlerOverlayClass","brawlerOverlayMode","brawlerOverlayMin","brawlerOverlayStart","brawlerOverlayEnd","brawlerOverlaySort"].forEach(id=>$(id).addEventListener("change",()=>{if(player)draw();}));
 $("brawlerOverlaySearch").addEventListener("input",renderPicker);
 $("brawlerOverlaySelectAll").addEventListener("click",()=>{const q=$("brawlerOverlaySearch").value.trim().toLowerCase();customSelect([...new Set([...lastShown.map(r=>r.id),...lastRows.filter(r=>r.name.toLowerCase().includes(q)).map(r=>r.id)])]);});
 $("brawlerOverlayClear").addEventListener("click",()=>customSelect([]));
 ["trophyEarlierStage","trophyLaterStage"].forEach(id=>$(id).addEventListener("change",()=>{
   const a=$("trophyEarlierStage").value,b=$("trophyLaterStage").value;
   $("trophyCompareStages").disabled=a===""||b===""||a===b;$("trophyStageComparison").hidden=true;
 }));
 $("trophyCompareStages").addEventListener("click",compare);$("trophyShowUnchanged").addEventListener("change",renderRows);
 document.addEventListener("brawl:player-loaded",e=>{const changed=player?.tag!==e.detail.tag;player=e.detail;cloud=[];current=null;if(changed){selected=new Set();$("brawlerOverlayPreset").value="5";}try{current=engine.fromPlayer(player,{note:"Current account"});}catch{}refresh();loadClasses();});
 document.addEventListener("brawl:daily-history-loaded",e=>{if(!player||e.detail.tag!==player.tag)return;cloud=(e.detail.snapshots||[]).map(fromCloud).filter(Boolean);refresh();});
})();