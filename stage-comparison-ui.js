/* Two-account stage comparison panels. Single-account panels stay independent. */
(() => {
 "use strict";
 const core=window.BrawlStageComparison, trophies=window.BrawlTrophyHistory, calc=window.BrawlResourceValue;
 const trends=window.BrawlTrendChart, chart=window.BrawlInteractiveHistory;
 const colors=["#ffd34d","#6bdcff"], nf=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
 const fmt=n=>Number.isFinite(n)?nf.format(n):"—";
 const signed=n=>Number.isFinite(n)?(n>0?"+":"")+fmt(n):"—";
 const stamp=row=>new Date(row.at).toLocaleString();
 const savedKey="brawl-csv:saved-profiles:v1";
 let active=null,rosterPromise=null,classPromise=null;
 const panels=[];
 function profiles(){
   let saved=[];try{const x=JSON.parse(localStorage.getItem(savedKey)||"[]");if(Array.isArray(x))saved=x;}catch{}
   const byTag=new Map();
   [...saved,...(active?[active]:[])].forEach(p=>{
     const tag=String(p?.tag||"").trim().toUpperCase();
     if(/^#[0289PYLQGRJCUV]+$/.test(tag))byTag.set(tag,{tag,name:String(p.name||tag)});
   });
   return [...byTag.values()];
 }
 function node(tag,text,cls){
   const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;
 }
 function setOptions(el,items,preferred){
   el.replaceChildren(...items.map(([value,label])=>new Option(label,value)));
   if(items.some(([value])=>value===preferred))el.value=preferred;
 }
 async function cloud(tag,signal){
   const response=await fetch("/api/daily-history?tag="+encodeURIComponent(tag),{signal,headers:{Accept:"application/json"}});
   const payload=await response.json().catch(()=>({}));
   if(!response.ok)throw Error(payload.message||"Could not load cloud checkpoints for "+tag);
   return core.normalize(payload.snapshots);
 }
 function roster(){
   if(!rosterPromise)rosterPromise=fetch("/api/brawlers",{signal:AbortSignal.timeout(12000)}).then(async r=>{
     if(!r.ok)throw Error("Roster unavailable");
     const data=await r.json();return Array.isArray(data.items)&&data.items.length?data.items:null;
   }).catch(()=>null);
   return rosterPromise;
 }
 function classes(){
   if(!classPromise)classPromise=fetch("https://api.brawlapi.com/v1/brawlers",{credentials:"omit",signal:AbortSignal.timeout(10000)}).then(async r=>{
     if(!r.ok)throw Error("Class metadata unavailable");
     const d=await r.json();if(!Array.isArray(d.list))throw Error("Invalid class data");
     return Object.fromEntries(d.list.filter(b=>Number.isSafeInteger(b.id)&&typeof b.class?.name==="string").map(b=>["id:"+b.id,b.class.name]));
   }).catch(()=>({}));
   return classPromise;
 }
 function withResources(rows,catalog){
   return rows.map(row=>{
     const r=calc.calculate({brawlers:row.brawlers},catalog,"owned");
     return {...row,resource:{coins:r.acquired.coins,points:r.acquired.points,units:r.units,categories:r.categories,completion:r.completionByCategory}};
   });
 }
 const resourceMetrics=[
   {id:"coins",label:"Coins",unit:"coins",get:r=>r.resource?.coins},
   {id:"points",label:"Power points",unit:"power points",get:r=>r.resource?.points},
   ...[["power","Power levels","power points"],["gadgets","Gadgets","gadgets"],["starPowers","Star Powers","star powers"],["buffies","Buffies","Buffies"],["gears","Gears","gears"],["hypercharges","Hypercharges","Hypercharges"]].map(([id,label,unit])=>({id,label,unit,get:r=>trends.nativeValue(r.resource,id)?.value}))
 ];
 const accountMetric={id:"total",label:"Account trophies",unit:"trophies",get:r=>r.trophies};
 function metricRow(metric,a,b){
   const left=core.endpoint(a,metric.get),right=core.endpoint(b,metric.get);
   return {...metric,a:left,b:right,difference:core.difference(left.delta,right.delta)};
 }
 function cardSummary(root,names,a,b,metric,extra=null){
   root.replaceChildren();
   [a,b].forEach((rows,i)=>{
     const d=core.endpoint(rows,metric.get),card=node("div",undefined,"trophy-stat stage-pair-summary-card");
     card.style.borderTopColor=colors[i];
     card.append(node("span",names[i],"stage-pair-profile"),node("strong",signed(d.delta)+" "+metric.unit),node("span",fmt(d.before)+" → "+fmt(d.after),"feature-muted"),
       node("span",stamp(rows[0])+" → "+stamp(rows.at(-1)),"feature-muted"),
       node("span",fmt((rows.at(-1).at-rows[0].at)/core.DAY)+" days between captures","feature-muted"));
     if(extra){const e=core.endpoint(rows,extra.get);card.append(node("strong",signed(e.delta)+" "+extra.unit),node("span",fmt(e.before)+" → "+fmt(e.after),"feature-muted"));}
     root.append(card);
   });
 }
 function makeTable(root,rows,names){
   const table=node("table",undefined,"resource-table stage-pair-table"),head=node("thead"),hr=node("tr"),body=node("tbody");
   ["Metric",...names,"A − B"].forEach(t=>hr.append(node("th",t)));head.append(hr);
   rows.forEach(row=>{
     const tr=node("tr");tr.append(node("td",row.label||row.name));
     [row.a,row.b].forEach(d=>{
       const td=node("td"),value=node("strong",signed(d.delta),d.delta>0?"stage-pair-positive":d.delta<0?"stage-pair-negative":"");
       td.append(value,node("div",fmt(d.before)+" → "+fmt(d.after),"feature-muted stage-pair-endpoints"));tr.append(td);
     });
     tr.append(node("td",signed(row.difference)));body.append(tr);
   });
   table.append(head,body);root.replaceChildren(table);
 }
 function groupedBars(root,rows,names,{separateScale=false}={}){
   root.replaceChildren();
   const legend=node("div",undefined,"stage-pair-legend");
   names.forEach((name,i)=>{const item=node("span",undefined,"stage-pair-legend-item"),swatch=node("span",undefined,"stage-pair-swatch");swatch.style.background=colors[i];item.append(swatch,node("span",name));legend.append(item);});
   root.append(legend);
   const detail=node("div",undefined,"daily-history-selected stage-pair-bar-detail");detail.hidden=true;
   const swatch=node("span",undefined,"daily-history-selected-swatch"),copy=node("div",undefined,"daily-history-selected-copy"),kind=node("span","Selected change","daily-history-selected-kind"),primary=node("strong"),profile=node("span",undefined,"daily-history-selected-profile"),secondary=node("span",undefined,"feature-muted"),clear=node("button","Clear","secondary");clear.type="button";copy.append(kind,primary,profile,secondary);detail.append(swatch,copy,clear);
   let chosen=null;
   const maxFor=rr=>Math.max(1,...rr.flatMap(r=>[Math.abs(r.a.delta??0),Math.abs(r.b.delta??0)]));
   const globalMax=maxFor(rows);
   rows.forEach(row=>{
     const group=node("div",undefined,"stage-pair-bar-group");group.append(node("strong",row.label||row.name,"stage-pair-bar-label"));
     const max=separateScale?maxFor([row]):globalMax;
     [row.a,row.b].forEach((d,i)=>{
       const line=node("div",undefined,"stage-pair-bar-line"),plot=node("div",undefined,"stage-pair-bar-track"),amount=node("span",signed(d.delta),"stage-pair-bar-number");
       line.append(plot,amount);group.append(line);
       if(!Number.isFinite(d.delta)){amount.textContent="N/A";return;}
       const bar=node("button",undefined,"stage-pair-bar");bar.type="button";bar.style.background=colors[i];
       const width=Math.abs(d.delta)/max*50;bar.style.width=width+"%";bar.style.left=(d.delta>=0?50:50-width)+"%";
       bar.title=names[i]+" · "+(row.label||row.name)+" · "+signed(d.delta)+" · "+fmt(d.before)+" → "+fmt(d.after);
       bar.setAttribute("aria-label",bar.title);bar.setAttribute("aria-pressed","false");
       bar.addEventListener("click",()=>{
         if(chosen){chosen.classList.remove("is-selected");chosen.setAttribute("aria-pressed","false");}
         chosen=bar;bar.classList.add("is-selected");bar.setAttribute("aria-pressed","true");
         swatch.style.background=colors[i];primary.textContent=signed(d.delta)+(row.unit?" "+row.unit:"");profile.textContent=names[i];secondary.textContent=(row.label||row.name)+" · "+fmt(d.before)+" → "+fmt(d.after);detail.hidden=false;
       });plot.append(bar);
     });
     root.append(group);
   });
   if(!rows.length)root.append(node("p","No matching changes to display.","feature-muted"));
   clear.addEventListener("click",()=>{if(chosen){chosen.classList.remove("is-selected");chosen.setAttribute("aria-pressed","false");}chosen=null;detail.hidden=true;});
   root.append(detail);
 }
 function timeline(root,names,a,b,metrics,elapsed){
   root.replaceChildren();
   metrics.forEach(m=>{
     const target=node("div");root.append(target);
     chart.draw(target,[a,b].map((rows,i)=>({name:names[i],color:colors[i],points:core.netPoints(rows,m.get,elapsed)})),{
       title:"Net "+m.label.toLowerCase()+" change",unit:m.unit,signed:true,elapsed,
       empty:"No comparable endpoints for this metric."
     });
     const missing=[a,b].map((rows,i)=>core.netPoints(rows,m.get,elapsed).length?null:names[i]).filter(Boolean);
     if(missing.length)target.append(node("p","Unavailable endpoint data: "+missing.join(", ")+".","feature-muted"));
   });
 }
 function mount(kind){
   const root=document.getElementById(kind+"PairComparison"),single=document.getElementById(kind+"SingleStage");
   if(!root||!single)return;
   const isTrophy=kind==="trophy";
   const prefix=kind+"Pair";
   const get=id=>document.getElementById(prefix+id);
   const field=(id,label,options="")=>'<div><label for="'+prefix+id+'">'+label+'</label><select id="'+prefix+id+'">'+options+'</select></div>';
   const options=(arr)=>arr.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join("");
   root.innerHTML='<div class="stage-pair-mode" role="group" aria-label="Comparison mode"><button type="button" class="secondary" id="'+prefix+'Single" aria-pressed="true">Single account</button><button type="button" class="secondary" id="'+prefix+'Two" aria-pressed="false">Two accounts</button></div>'+
   '<div id="'+prefix+'Panel" hidden><p class="feature-muted">Compare recorded daily cloud checkpoints for two saved profiles. Shared dates use UTC snapshot dates; independent stages compare elapsed time.</p>'+
   '<div class="brawler-overlay-controls stage-pair-controls">'+field("A","PROFILE A")+field("B","PROFILE B")+field("Dates","DATE MODE",options([["shared","Shared dates"],["independent","Independent stages"]]))+'<button class="primary" type="button" id="'+prefix+'Load">Load checkpoints</button></div>'+
   '<p class="feature-muted" id="'+prefix+'Status" role="status" aria-live="polite"></p>'+
   '<div id="'+prefix+'Shared" class="brawler-overlay-controls" hidden>'+field("Start","EARLIER DATE")+field("End","LATER DATE")+'</div>'+
   '<div id="'+prefix+'Independent" class="stage-pair-independent" hidden>'+
     '<div><h3 id="'+prefix+'AName">Profile A</h3><div class="brawler-overlay-controls">'+field("AStart","EARLIER STAGE")+field("AEnd","LATER STAGE")+'</div></div>'+
     '<div><h3 id="'+prefix+'BName">Profile B</h3><div class="brawler-overlay-controls">'+field("BStart","EARLIER STAGE")+field("BEnd","LATER STAGE")+'</div></div></div>'+
   '<div id="'+prefix+'Results" hidden><div class="stage-pair-summary" id="'+prefix+'Summary"></div><p class="feature-muted" id="'+prefix+'Period"></p>'+
   (isTrophy?
     '<div class="brawler-overlay-controls">'+field("Graph","PROGRESSION GRAPH",options([["total","Account trophies"]]))+'</div><div id="'+prefix+'Timeline"></div>'+
     '<h3 class="resource-section-heading">Brawler-by-brawler trophy gains</h3><div class="brawler-overlay-controls">'+field("Top","GRAPH LIMIT",options([["5","Top 5"],["10","Top 10"],["20","Top 20"],["all","All matching"]]))+field("Class","CLASS",options([["all","All classes"]]))+
     '<div><label for="'+prefix+'Search">SEARCH BRAWLERS</label><input type="search" id="'+prefix+'Search" placeholder="Brawler name"></div></div><label class="trophy-checkbox"><input type="checkbox" id="'+prefix+'Changed" checked> Changed only</label><p class="feature-muted" id="'+prefix+'ClassHint"></p>'
     :'<h3 class="resource-section-heading">Net resource gains by category</h3><p class="feature-muted">Each row has its own scale. Coin and power-point totals are standard upgrade equivalents, not wallet balances or actual earnings.</p>')+
   '<div id="'+prefix+'Bars" class="stage-pair-bars"></div><div id="'+prefix+'Table" class="resource-table-wrap stage-pair-table-wrap"></div>'+
   (!isTrophy?'<div class="brawler-overlay-controls">'+field("Graph","PROGRESSION CATEGORY",options([["total","Total (coins + power points)"],...resourceMetrics.map(m=>[m.id,m.label])]))+'</div><div id="'+prefix+'Timeline"></div>':'')+
   '</div></div>';
   let pair=null,controller=null,sequence=0,metadata={},chosenMode="single",loading=false;
   const results=get("Results");
   function showMode(mode){
     chosenMode=mode;single.hidden=mode!=="single";get("Panel").hidden=mode!=="two";
     get("Single").setAttribute("aria-pressed",String(mode==="single"));get("Two").setAttribute("aria-pressed",String(mode==="two"));
     if(mode==="two")populate();
   }
   function populate(){
     const list=profiles(),a=get("A"),b=get("B"),oldA=a.value,oldB=b.value;
     const opts=[["","Choose profile"],...list.map(p=>[p.tag,p.name+" · "+p.tag])];
     setOptions(a,opts,oldA||active?.tag||list[0]?.tag||"");
     setOptions(b,opts,oldB&&oldB!==a.value?oldB:list.find(p=>p.tag!==a.value)?.tag||"");
     if(pair&&(pair.tags[0]!==a.value||pair.tags[1]!==b.value)||loading&&(oldA!==a.value||oldB!==b.value))invalidate();
     syncButton();
   }
   function syncButton(){
     const a=get("A").value,b=get("B").value;get("Load").disabled=loading||!a||!b||a===b;
     if(!loading&&(!a||!b||a===b))get("Status").textContent="Choose two different saved profiles.";
     else if(!loading&&!pair&&!get("Status").textContent)get("Status").textContent="Load checkpoints for the selected profiles.";
   }
   function invalidate(){
     sequence++;controller?.abort();loading=false;pair=null;results.hidden=true;
     get("Shared").hidden=true;get("Independent").hidden=true;get("Status").textContent="Load checkpoints for the selected profiles.";
   }
   function fillPair(start,end,dates,label,keep=false){
     const oldStart=keep?start.value:"",oldEnd=keep?end.value:"";
     const opts=dates.map(d=>[d,label(d)]);
     setOptions(start,[["","Choose a stage"],...opts],dates.includes(oldStart)?oldStart:dates[0]||"");
     setOptions(end,[["","Choose a stage"],...opts],dates.includes(oldEnd)?oldEnd:dates.at(-1)||"");
   }
   function setupDates(keep=false){
     if(!pair)return;
     const shared=get("Dates").value==="shared",[a,b]=pair.rows,dates=core.sharedDates(a,b);
     get("Shared").hidden=!shared;get("Independent").hidden=shared;
     if(shared)fillPair(get("Start"),get("End"),dates,d=>d+" (UTC)",keep);
     else{
       [a,b].forEach((rows,i)=>{const p=i?"B":"A";get(p+"Name").textContent=pair.names[i];fillPair(get(p+"Start"),get(p+"End"),rows.map(r=>r.date),d=>d+" · "+stamp(rows.find(r=>r.date===d)),keep);});
     }
     render();
   }
   function selectedIntervals(){
     if(!pair)return null;
     const elapsed=get("Dates").value==="independent";
     const a=core.interval(pair.rows[0],get(elapsed?"AStart":"Start").value,get(elapsed?"AEnd":"End").value);
     const b=core.interval(pair.rows[1],get(elapsed?"BStart":"Start").value,get(elapsed?"BEnd":"End").value);
     return a&&b?{a,b,elapsed}:null;
   }
   function render(){
     if(!pair)return;
     const selection=selectedIntervals();
     if(!selection){results.hidden=true;get("Status").textContent=get("Dates").value==="shared"&&core.sharedDates(...pair.rows).length<2?"Fewer than two common cloud dates. Try independent stages if each profile has two checkpoints.":"Choose an earlier and a later recorded stage for each account.";return;}
     const {a,b,elapsed}=selection,names=pair.names;results.hidden=false;
     get("Status").textContent=pair.rows.map((r,i)=>names[i]+": "+r.length+" daily checkpoints").join(" · ");
     get("Period").textContent=(elapsed?"Independent windows aligned at day 0; durations may differ. ":"Shared UTC checkpoint dates; capture times can differ slightly. ")+"Only recorded observations are plotted. Missing values are not treated as zero."+
       (isTrophy?"":" Resources are confirmed upgrade-equivalent values under current valuation rules. Incomplete ownership data can affect the measured changes.");
     cardSummary(get("Summary"),names,a,b,isTrophy?accountMetric:resourceMetrics[0],isTrophy?null:resourceMetrics[1]);
     if(isTrophy){
       const rows=core.brawlerRows(a,b,trophies.brawlerKey,metadata);
       const filtered=core.filterBrawlers(rows,{changed:get("Changed").checked,cls:get("Class").value,search:get("Search").value});
       const limit=get("Top").value;
       const graphRows=limit==="all"?filtered:filtered.slice(0,Number(limit));
       groupedBars(get("Bars"),graphRows.map(r=>({...r,unit:"trophies"})),names);
       makeTable(get("Table"),filtered,names);
       get("ClassHint").textContent=filtered.length+" matching brawlers · "+graphRows.length+" graphed. Ranked by largest absolute net change in either profile. — means missing endpoints."+(!Object.keys(metadata).length?" Class metadata unavailable; other filters work.":"");
       const graph=get("Graph"),old=graph.value;
       setOptions(graph,[["total","Account trophies"],...rows.slice().sort((x,y)=>x.name.localeCompare(y.name)).map(r=>[r.id,r.name])],old||"total");
       const r=rows.find(r=>r.id===graph.value);
       timeline(get("Timeline"),names,a,b,[r?{label:r.name,unit:"trophies",get:r.get}:accountMetric],elapsed);
     }else{
       const rows=resourceMetrics.map(m=>metricRow(m,a,b));
       groupedBars(get("Bars"),rows,names,{separateScale:true});makeTable(get("Table"),rows,names);
       const id=get("Graph").value;
       timeline(get("Timeline"),names,a,b,id==="total"?resourceMetrics.slice(0,2):resourceMetrics.filter(m=>m.id===id),elapsed);
     }
   }
   async function load(){
     const tags=[get("A").value,get("B").value];if(!tags[0]||!tags[1]||tags[0]===tags[1])return;
     invalidate();const run=++sequence;controller=new AbortController();const signal=controller.signal;loading=true;syncButton();
     get("Status").textContent="Loading recorded cloud checkpoints…";
     const names=tags.map(t=>profiles().find(p=>p.tag===t)?.name||t);
     try{
       const [rows,extra]=await Promise.all([Promise.all(tags.map(t=>cloud(t,signal))),isTrophy?classes():roster()]);
       if(run!==sequence)return;
       metadata=isTrophy?extra:{};
       if(isTrophy){const el=get("Class"),old=el.value;setOptions(el,[["all","All classes"],...[...new Set([...Object.values(metadata),"Unknown"])].sort().map(c=>[c,c])],old||"all");}
       pair={tags,names,rows:isTrophy?rows:rows.map(r=>withResources(r,extra))};
       setupDates();
       if(rows.some(r=>r.length<2)){results.hidden=true;get("Status").textContent=names.map((name,i)=>name+": "+rows[i].length+" cloud checkpoints").join(" · ")+". Each account needs at least two recorded checkpoints.";}
     }catch(error){if(run===sequence&&error.name!=="AbortError")get("Status").textContent="Could not load comparison: "+error.message;}
     finally{if(run===sequence){loading=false;syncButton();}}
   }
   get("Single").addEventListener("click",()=>showMode("single"));get("Two").addEventListener("click",()=>showMode("two"));
   ["A","B"].forEach(id=>get(id).addEventListener("change",()=>{invalidate();syncButton();}));
   get("Load").addEventListener("click",load);get("Dates").addEventListener("change",()=>setupDates());
   ["Start","End","AStart","AEnd","BStart","BEnd","Graph",...(isTrophy?["Top","Class","Changed"]:[])].forEach(id=>get(id).addEventListener("change",render));
   if(isTrophy)get("Search").addEventListener("input",render);
   panels.push({populate});populate();showMode("single");
 }
 mount("trophy");mount("resource");
 document.addEventListener("brawl:player-loaded",e=>{active=e.detail;panels.forEach(p=>p.populate());});
 document.addEventListener("brawl:saved-profiles-changed",()=>panels.forEach(p=>p.populate()));
 window.addEventListener("storage",e=>{if(e.key===savedKey)panels.forEach(p=>p.populate());});
})();