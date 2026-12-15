const test=require("node:test");
const assert=require("node:assert/strict");
const overlay=require("../brawler-overlay.js");
const stage=(day,values,note="Cloud snapshot")=>({timestamp:"2026-12-"+day+"T08:00:00.000Z",note,brawlers:Object.entries(values).map(([id,trophies])=>({id:+id,name:"Brawler "+id,trophies}))});
const history=[stage("01",{1:500,2:700,3:900,4:100}),stage("10",{1:530,2:680,3:900,4:150,5:20}),stage("15",{1:500,2:640,3:900,4:250,5:50},"Current account")];
test("all changed includes round-trip changes but not unchanged or incomplete endpoints",()=>{
 const rows=overlay.summaries(history);
 assert.deepEqual(new Set(overlay.presetIds(rows,"changed")),new Set(["id:1","id:2","id:4"]));
 assert.equal(rows.find(r=>r.id==="id:1").delta,0);
 assert.equal(rows.find(r=>r.id==="id:5").delta,null);
});
test("top presets rank absolute comparable net change; custom preserves chosen ids",()=>{
 const rows=overlay.summaries(history);
 assert.deepEqual(overlay.presetIds(rows,"5"),["id:4","id:2","id:1","id:3"]);
 assert.deepEqual(overlay.presetIds(rows,"custom",["id:3","id:5"]),["id:3","id:5"]);
 const many=overlay.summaries([stage("01",Object.fromEntries(Array.from({length:30},(_,i)=>[i+1,100]))),stage("15",Object.fromEntries(Array.from({length:30},(_,i)=>[i+1,100+i])))]);
 for(const size of [5,10,20])assert.equal(overlay.presetIds(many,String(size)).length,size);
 assert.equal(overlay.presetIds(many,"5")[0],"id:30");
});
test("changed, gains, losses, class and minimum filters compose",()=>{
 const rows=overlay.summaries(history,{"id:2":"Assassin","id:4":"Tank"});
 assert.deepEqual(overlay.filterRows(rows,{change:"lost",cls:"Assassin",min:50}).map(r=>r.id),["id:2"]);
 assert.deepEqual(overlay.filterRows(rows,{change:"gained",cls:"Tank",min:100}).map(r=>r.id),["id:4"]);
 assert.equal(overlay.filterRows(rows,{change:"changed"}).length,4);
});
test("ranges use recorded stages without inventing missing data",()=>{
 assert.deepEqual(overlay.windowStages(history,"today"),history.slice(-2));
 assert.deepEqual(overlay.windowStages(history,"all"),history);
 assert.deepEqual(overlay.windowStages(history,"custom","2026-12-09","2026-12-15"),history.slice(-2));
 assert.deepEqual(overlay.windowStages(history,"custom","2026-12-16","2026-12-17"),[]);
 assert.deepEqual(overlay.windowStages(history,"7"),history);
});
test("net chart retains actual trophy counts and negative values",()=>{
 const row=overlay.summaries(history).find(r=>r.id==="id:2");
 assert.deepEqual(overlay.chartPoints(row,"net").map(p=>p.value),[0,-20,-60]);
 assert.deepEqual(overlay.chartPoints(row,"net").map(p=>p.actual),[700,680,640]);
 assert.deepEqual(overlay.chartPoints(row,"total").map(p=>p.value),[700,680,640]);
});
