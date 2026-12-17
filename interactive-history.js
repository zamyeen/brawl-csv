/* Shared interactive SVG timeline. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;if(root)root.BrawlInteractiveHistory=api;})(typeof globalThis!=="undefined"?globalThis:null,function(){
 "use strict";
 const NS="http://www.w3.org/2000/svg", colors=["#ffd34d","#6bdcff","#8ef0ad","#fa96d4"];
 const nf=new Intl.NumberFormat(undefined,{maximumFractionDigits:1}),compact=new Intl.NumberFormat(undefined,{notation:"compact",maximumFractionDigits:1});
 const date=t=>new Date(t).toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
 const day=t=>new Date(t).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"});
 const fmt=(v,u)=>nf.format(v)+(u==="%"?"%":u?" "+u:"");
 function draw(root,tracks,opts={}){
   root.replaceChildren();const doc=root.ownerDocument,unit=opts.unit||"",title=opts.title||"Progress";
   const make=(tag,attrs={},text,parent=root,svg=false)=>{const el=svg?doc.createElementNS(NS,tag):doc.createElement(tag);Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,String(v)));if(text!==undefined)el.textContent=text;parent.append(el);return el;};
   make("h3",{class:"resource-section-heading"},title);
   const wrap=make("div",{class:"daily-history-chart-wrap"});
   const svg=make("svg",{class:"resource-history-chart",viewBox:"0 0 760 265",role:"group","aria-label":title},undefined,wrap,true);
   const tip=make("div",{class:"daily-history-tooltip",role:"tooltip",hidden:""},undefined,wrap);
   const detail=make("div",{class:"daily-history-selected",hidden:"","aria-live":"polite"});
   const swatch=make("span",{class:"daily-history-selected-swatch"},undefined,detail);
   const copy=make("div",{class:"daily-history-selected-copy"},undefined,detail);
   const kind=make("span",{class:"daily-history-selected-kind"},undefined,copy);
   const primary=make("strong",{},undefined,copy),name=make("span",{class:"daily-history-selected-profile"},undefined,copy),secondary=make("span",{class:"feature-muted"},undefined,copy);
   const clear=make("button",{type:"button",class:"secondary"},"Clear",detail);
   const add=(tag,attrs,text)=>make(tag,attrs,text,svg,true);
   const traces=tracks.map((t,i)=>({name:t.name,color:t.color||opts.color||colors[i%colors.length],points:(t.points||[]).filter(p=>Number.isFinite(p.at)&&Number.isFinite(p.value)).sort((a,b)=>a.at-b.at)})).filter(t=>t.points.length);
   if(!traces.length){add("text",{x:380,y:130,"text-anchor":"middle",fill:"#9aa7c2","font-size":14},opts.empty||"No compatible saved snapshots.");return;}
   const targets=traces.map(t=>({name:t.name,point:t.points.at(-1)})).filter(t=>Number.isFinite(t.point.target));
   if(targets.length){const summary=make("p",{class:"feature-muted"},targets.map(t=>(traces.length>1?t.name+": ":"")+fmt(t.point.value,unit)+" / "+fmt(t.point.target,unit)+" (latest checkpoint)").join(" · "));root.insertBefore(summary,wrap);}
   const all=traces.flatMap(t=>t.points),minT=Math.min(...all.map(p=>p.at)),maxT=Math.max(...all.map(p=>p.at));
   const lo=Math.min(...all.map(p=>p.value)),hi=Math.max(...all.map(p=>p.value)),pad=Math.max(1,(hi-lo)*.1);
   const min=unit==="%"?0:opts.signed?Math.min(0,lo-pad):Math.max(0,lo-pad),max=unit==="%"?100:opts.signed?Math.max(0,hi+pad):hi+pad;
   const axisLabel=t=>opts.elapsed?("Day "+nf.format(t/86400000)):day(t);
   const pointDate=p=>date(Number.isFinite(p.actualAt)?p.actualAt:p.at);
   const left=72,right=725,top=34,bottom=218,x=t=>minT===maxT?(left+right)/2:left+(t-minT)/(maxT-minT)*(right-left),y=v=>bottom-(v-min)/Math.max(1,max-min)*(bottom-top);
   let chosen=null;
   const describe=p=>fmt(p.value,unit)+(opts.signed&&Number.isFinite(p.actual)?" ("+fmt(p.actual,unit)+" actual)":"")+(Number.isFinite(p.target)?" / "+fmt(p.target,unit):"")+(Number.isFinite(p.upper)&&p.upper>p.value?" (possible up to "+fmt(p.upper,unit)+")":"");
   const delta=(a,b)=>(b.value-a.value>0?"+":"")+nf.format(b.value-a.value)+(unit==="%"?" pp":unit?" "+unit:"");
   function highlight(item){
     if(chosen){chosen.shape.setAttribute(chosen.edge?"stroke-width":"r",chosen.edge?"3":"4");chosen.shape.classList.remove("is-selected","daily-history-selected-node");}
     chosen=item;if(!item){detail.hidden=true;return;}
     item.shape.setAttribute(item.edge?"stroke-width":"r","6");item.shape.classList.add(item.edge?"is-selected":"daily-history-selected-node");
     swatch.style.background=item.color;kind.textContent=item.edge?"Selected interval":"Selected snapshot";primary.textContent=item.primary;name.textContent=item.name;secondary.textContent=item.secondary;detail.hidden=false;
   }
   clear.addEventListener("click",()=>highlight(null));
   function bind(hit,item){
     const text=item.name+" · "+item.primary+" · "+item.secondary;hit.setAttribute("tabindex","0");hit.setAttribute("role","button");hit.setAttribute("aria-label",text);
     function show(e){tip.textContent=text;tip.hidden=false;const wr=wrap.getBoundingClientRect(),r=hit.getBoundingClientRect();const px=Number.isFinite(e.clientX)?e.clientX:r.left+r.width/2,py=Number.isFinite(e.clientY)?e.clientY:r.top+r.height/2;tip.style.left=Math.max(4,Math.min(wr.width-tip.offsetWidth-4,px-wr.left-tip.offsetWidth/2))+"px";tip.style.top=(py-wr.top-tip.offsetHeight-14)+"px";}
     hit.addEventListener("mouseenter",show);hit.addEventListener("mousemove",show);hit.addEventListener("focus",show);hit.addEventListener("mouseleave",()=>tip.hidden=true);hit.addEventListener("blur",()=>tip.hidden=true);
     hit.addEventListener("click",()=>highlight(item));hit.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();highlight(item);}});
   }
   for(let i=0;i<=4;i++){const v=min+(max-min)*i/4,yy=y(v);add("line",{x1:left,x2:right,y1:yy,y2:yy,stroke:"#35415b"});add("text",{x:left-8,y:yy+4,"text-anchor":"end",fill:"#a9bad6","font-size":11},unit==="%"?nf.format(v)+"%":compact.format(v));}
   if(traces.length>1&&!opts.externalLegend)traces.forEach((t,i)=>{const xx=left+i*300;add("line",{x1:xx,x2:xx+16,y1:12,y2:12,stroke:t.color,"stroke-width":3});add("text",{x:xx+21,y:16,fill:"#dbe4f7","font-size":11},t.name);});
   if(opts.signed)add("line",{x1:left,x2:right,y1:y(0),y2:y(0),stroke:"#a9bad6","stroke-dasharray":"4 4",opacity:.65});
   const nodes=[];
   traces.forEach(t=>{const pts=t.points.map(p=>({...p,x:x(p.at),y:y(p.value)}));for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],attrs={x1:a.x,y1:a.y,x2:b.x,y2:b.y,"stroke-linecap":"round"};const shape=add("line",{...attrs,stroke:t.color,"stroke-width":3,class:"daily-history-series-line",opacity:opts.externalLegend&&traces.length>20?.7:1}),hit=add("line",{...attrs,stroke:"transparent","stroke-width":opts.externalLegend&&traces.length>10?8:14,"pointer-events":"stroke",class:"daily-history-hit"});bind(hit,{shape,edge:true,color:t.color,name:t.name,primary:delta(a,b),secondary:pointDate(a)+" → "+pointDate(b)+" · "+describe(a)+" → "+describe(b)});}pts.forEach(p=>nodes.push({p,t}));});
   nodes.forEach(({p,t})=>{const shape=add("circle",{cx:p.x,cy:p.y,r:4,fill:p.live?"#0d1427":t.color,stroke:t.color,"stroke-width":p.live?2.5:1.5}),hit=add("circle",{cx:p.x,cy:p.y,r:opts.externalLegend&&traces.length>10?5:8,fill:"transparent","pointer-events":"all",class:"daily-history-hit"});bind(hit,{shape,edge:false,color:t.color,name:t.name,primary:describe(p),secondary:(p.live?"Current · ":"")+pointDate(p)+(p.note?" · "+p.note:"")});});
   add("text",{x:left,y:250,fill:"#a9bad6","font-size":12},axisLabel(minT));if(maxT!==minT)add("text",{x:right,y:250,"text-anchor":"end",fill:"#a9bad6","font-size":12},axisLabel(maxT));
 }
 return {draw};
});