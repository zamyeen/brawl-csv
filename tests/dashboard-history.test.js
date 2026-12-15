const test=require("node:test");
const assert=require("node:assert/strict");
const calc=require("../resource-value.js");
const trends=require("../resource-trends.js");
const cloud=require("../cloud-resource-history.js");
const interactive=require("../interactive-history.js");

test("Hypercharges use the complete roster even in owned mode; absent ownership stays unknown",()=>{
  const r=calc.calculate({brawlers:[{id:1,name:"SHELLY",power:11,hyperCharges:[{}]},{id:2,name:"NITA",power:1}]},
    [{id:1,name:"SHELLY"},{id:2,name:"NITA"},{id:3,name:"COLT"}],"owned");
  assert.deepEqual(r.units.hypercharges,{value:1,target:3});
  assert.equal(r.completionByCategory.hypercharges.min,100/3);
  assert.equal(r.completionByCategory.hypercharges.max,200/3);
  assert.equal(r.categories.hypercharges.remainingCoins,5000);
  assert.equal(r.units.power.target,7480);
  assert.equal(calc.calculate({brawlers:[]},null,"owned").completionByCategory.hypercharges,null);
});
test("native chart uses appropriate units and preserves missing gear history",()=>{
  assert.equal(trends.progressSpecs("total","progress").length,2);
  assert.equal(trends.progressSpecs("power","progress")[0].unit,"power points");
  assert.equal(trends.nativeValue({categories:{gears:{coins:1000}}},"gears"),null);
  assert.equal(trends.progressPoints([{timestamp:"2026-12-15T08:00:00Z",units:{power:{value:1410,target:3740}}}],
    "power",trends.progressSpecs("power","progress")[0])[0].target,3740);
});
test("cloud snapshots preserve actual capture time and recompute the current roster target",()=>{
  const result=cloud.toSeries([{date:"2026-12-15",captured_at:"2026-12-15T08:00:00Z",
    brawlers:[{id:1,name:"SHELLY",power:11,hyperCharges:[{}]}]}],
    [{id:1,name:"SHELLY"},{id:2,name:"COLT"}],calc);
  assert.equal(result[0].timestamp,"2026-12-15T08:00:00.000Z");
  assert.equal(result[0].units.hypercharges.target,2);
  assert.equal(result[0].completion.hypercharges.min,50);
});
test("interactive timeline pins edges and points and supports clearing",()=>{
  const doc={};
  function make(tag){
    return {tag,ownerDocument:doc,children:[],attrs:{},events:{},style:{},hidden:false,
      classList:{add(){},remove(){}},setAttribute(k,v){this.attrs[k]=String(v);if(k==="hidden")this.hidden=true;},
      append(...nodes){this.children.push(...nodes)},replaceChildren(){this.children=[]},
      insertBefore(node,ref){this.children=this.children.filter(x=>x!==node);this.children.splice(this.children.indexOf(ref),0,node);},
      addEventListener(name,fn){this.events[name]=fn;},textContent:""};
  }
  doc.createElement=make;doc.createElementNS=(ns,tag)=>make(tag);
  const root=make("div");
  interactive.draw(root,[{name:"Ruby",points:[{at:Date.parse("2026-12-14"),value:100},{at:Date.parse("2026-12-15"),value:125,target:200}]}],{title:"Power",unit:"power points"});
  const walk=n=>[n,...n.children.flatMap(walk)],nodes=walk(root);
  const hits=nodes.filter(n=>n.attrs.class==="daily-history-hit");
  assert.equal(hits.length,3);
  const detail=nodes.find(n=>n.attrs.class==="daily-history-selected");
  hits[0].events.click();
  assert.equal(detail.hidden,false);
  assert.ok(walk(detail).some(n=>n.textContent==="+25 power points"));
  hits[2].events.click();
  assert.ok(walk(detail).some(n=>n.textContent==="125 power points / 200 power points"));
  walk(detail).find(n=>n.tag==="button").events.click();
  assert.equal(detail.hidden,true);
});
