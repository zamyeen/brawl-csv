const test=require("node:test");
const assert=require("node:assert/strict");
const core=require("../stage-comparison.js");
const trophy=require("../trophy-history.js");
const interactive=require("../interactive-history.js");
const row=(date,total,bs,hour="08")=>({date,captured_at:date+"T"+hour+":00:00Z",trophies:total,brawlers:Object.entries(bs).map(([id,trophies])=>({id:+id,name:"Brawler "+id,trophies}))});
const a=core.normalize([row("2026-12-01",1000,{1:500,2:500}),row("2026-12-05",1080,{1:550,2:530}),row("2026-12-10",1040,{1:500,2:530,3:10})]);
const b=core.normalize([row("2026-12-01",900,{1:400,2:500},"09"),row("2026-12-07",930,{1:430,2:500}),row("2026-12-10",950,{1:480,2:470})]);
test("shared dates match saved UTC date keys, not identical capture times",()=>{
 assert.deepEqual(core.sharedDates(a,b),["2026-12-01","2026-12-10"]);
 assert.equal(core.interval(a,"2026-12-01","2026-12-10").length,3);
 assert.equal(core.interval(b,"2026-12-01","2026-12-10").length,3);
 assert.equal(core.interval(a,"2026-12-01","2026-12-07"),null);
 assert.equal(core.interval(a,"2026-12-10","2026-12-01"),null);
 assert.equal(core.interval(a,"2026-12-01","2026-12-01"),null);
});
test("normalization rejects invalid or incomplete rows and keeps latest daily capture",()=>{
 const result=core.normalize([row("2026-12-01",100,{}),row("2026-12-01",110,{},"09"),row("2026-02-30",0,{}),{date:"2026-12-02",trophies:null,captured_at:"2026-12-02T08:00:00Z",brawlers:[]}]);
 assert.equal(result.length,1);assert.equal(result[0].trophies,110);
});
test("independent stage graph aligns elapsed days without changing original timestamps",()=>{
 const aa=core.interval(a,"2026-12-05","2026-12-10"),bb=core.interval(b,"2026-12-01","2026-12-07");
 const left=core.netPoints(aa,r=>r.trophies,true),right=core.netPoints(bb,r=>r.trophies,true);
 assert.deepEqual(left.map(p=>p.value),[0,-40]);assert.deepEqual(right.map(p=>p.value),[0,30]);
 assert.equal(left[0].at,0);assert.equal(right[0].at,0);assert.equal(left[1].at,5*core.DAY);
 assert.equal(right[1].actualAt,bb[1].at);assert.equal(left[1].actual,1040);
});
test("net points and difference do not invent endpoints or reset baseline",()=>{
 const get=r=>r.brawlers.find(b=>b.id===3)?.trophies;
 assert.deepEqual(core.endpoint(a,get),{before:null,after:10,delta:null});
 assert.deepEqual(core.netPoints(a,get),[]);
 assert.equal(core.difference(null,0),null);assert.equal(core.difference(-30,20),-50);
});
test("brawler rows include round trips and retain negative and missing changes",()=>{
 const rows=core.brawlerRows(a,b,trophy.brawlerKey,{"id:1":"Assassin","id:2":"Tank"});
 const r1=rows.find(r=>r.id==="id:1"),r2=rows.find(r=>r.id==="id:2"),r3=rows.find(r=>r.id==="id:3");
 assert.equal(r1.a.delta,0);assert.equal(r1.b.delta,80);assert.equal(r1.changed,true);
 assert.equal(r2.b.delta,-30);assert.equal(r2.difference,60);assert.equal(r3.a.delta,null);
 assert.deepEqual(core.filterBrawlers(rows,{cls:"Tank"}).map(r=>r.id),["id:2"]);
 assert.deepEqual(core.filterBrawlers(rows,{changed:false,search:"3"}).map(r=>r.id),["id:3"]);
});
test("elapsed timeline shows real dates when a point or edge is selected",()=>{
 const doc={};
 function make(tag){return {tag,ownerDocument:doc,children:[],attrs:{},events:{},style:{},hidden:false,classList:{add(){},remove(){}},setAttribute(k,v){this.attrs[k]=String(v);if(k==="hidden")this.hidden=true;},append(...n){this.children.push(...n)},replaceChildren(){this.children=[]},addEventListener(k,fn){this.events[k]=fn;},textContent:""};}
 doc.createElement=make;doc.createElementNS=(ns,t)=>make(t);
 const root=make("div");
 const points=core.netPoints(core.interval(a,"2026-12-05","2026-12-10"),r=>r.trophies,true);
 interactive.draw(root,[{name:"A",points}],{title:"Net change",unit:"trophies",signed:true,elapsed:true});
 const walk=n=>[n,...n.children.flatMap(walk)],nodes=walk(root);
 assert.ok(nodes.some(n=>n.textContent==="Day 0"));assert.ok(nodes.some(n=>n.textContent==="Day 5"));
 const hits=nodes.filter(n=>n.attrs.class==="daily-history-hit");
 hits[0].events.click();
 const detail=nodes.find(n=>n.attrs.class==="daily-history-selected");
 assert.equal(detail.hidden,false);
 assert.ok(walk(detail).some(n=>n.textContent==="-40 trophies"));
 assert.ok(walk(detail).some(n=>typeof n.textContent==="string"&&n.textContent.includes("Dec")&&n.textContent.includes("1,040")));
});
