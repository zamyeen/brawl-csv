/* Renders account resource values and records local snapshots after each load. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const fmt = n => new Intl.NumberFormat().format(n);
  const calc = window.BrawlResourceValue;
  const history = window.BrawlResourceHistory;
  const chart = window.BrawlResourceChart;
  let player = null;
  let roster = null;
  let rosterPromise = null;
  let lastResult = null;
  let lastRequestedScope = null;
  let lastRecordedTag = null;
  const storage = window.localStorage;
  let cloudSeries = [], cloudRows = [], displayedSeries = [];
  let cloudError = "";


  function saveSnapshot(result, manual = false) {
    if (!player || !player.tag) return {status:"unavailable"};
    return history.save(storage, player.tag, result.mode, result, {
      manual, note: manual ? $("resourceSnapshotNote").value : ""
    });
  }
  function percentLabel(range) {
    if (!range) return "—";
    if (Math.abs(range.min - range.max) < 0.05) return range.min.toFixed(1) + "%";
    return range.min.toFixed(1) + "–" + range.max.toFixed(1) + "%";
  }
  function progress(id, range) {
    const percent = range ? Math.max(0, Math.min(100, range.min)) : 0;
    const bar = $(id);
    bar.style.width = percent.toFixed(2) + "%";
    bar.setAttribute("aria-valuenow", String(Math.round(percent)));
  }
  function signed(value) {return (value>0?"+":"")+fmt(value);}
  function compareStages(){
    const a=$("resourceEarlierStage").value,b=$("resourceLaterStage").value;
    const root=$("resourceStageRows");root.replaceChildren();
    if(a===""||b===""||a===b){$("resourceStageResults").hidden=true;return;}
    const before=displayedSeries[Math.min(+a,+b)],after=displayedSeries[Math.max(+a,+b)];
    if(!before||!after)return;
    $("resourceStageResults").hidden=false;
    const labels={power:"Power levels (power points)",gadgets:"Gadgets",starPowers:"Star powers",buffies:"Buffies",gears:"Gears",hypercharges:"Hypercharges"};
    const rows=[["Coins (standard equivalent)",before.coins,after.coins],["Power points (standard equivalent)",before.points,after.points]];
    for(const key of Object.keys(labels)){
      rows.push([labels[key],window.BrawlTrendChart.nativeValue(before,key)?.value,window.BrawlTrendChart.nativeValue(after,key)?.value]);
    }
    rows.forEach(([label,x,y])=>{
      const tr=document.createElement("tr");
      [label,Number.isFinite(x)?fmt(x):"—",Number.isFinite(y)?fmt(y):"—",Number.isFinite(x)&&Number.isFinite(y)?signed(y-x):"—"].forEach(v=>{const td=document.createElement("td");td.textContent=v;tr.append(td);});root.append(tr);
    });
  }
  function displayHistory(result) {
    let series=[];try{series=history.list(storage,player.tag,result.mode);}catch{}
    cloudSeries=window.BrawlCloudResourceHistory.toSeries(cloudRows,roster,calc);
    const wantsCloud=$("resourceHistorySource").value==="cloud";
    const canShowCloud=wantsCloud && result.mode==="owned" && cloudSeries.length>0;
    const data=canShowCloud?cloudSeries:series;
    const category=$("resourceChartCategory").value,view=$("resourceChartMetric").value;
    window.BrawlTrendChart.drawProgress($("resourceHistoryChart"),[{name:player.name||player.tag,history:data}],{category,view});
    const first=data[0],last=data.at(-1);
    $("resourceGrowth").textContent=data.length>1?"Since first snapshot: "+signed(last.coins-first.coins)+" coins, "+signed(last.points-first.points)+" power points.":"Choose saved dates when history is available.";
    $("resourceChartHint").textContent=(canShowCloud?"Daily cloud snapshots; historical values use current pricing and roster rules. ":wantsCloud?(result.mode==="all"?"Entire-roster history uses browser checkpoints. ":cloudError?"Cloud history unavailable; showing browser checkpoints. ":"No cloud snapshots yet; showing browser checkpoints. "):"Browser checkpoints. ")+
      (view==="completion"?"Completion shows the confirmed minimum; uncertainty appears in point details. Hypercharges use the current full roster when available; gears have no reliable target.":"Category charts use native units; total shows separate coin and power-point equivalents. Targets are shown on inspection when known.");
    const a=$("resourceEarlierStage"),b=$("resourceLaterStage");
    const oldA=a.value===""?null:displayedSeries[Number(a.value)]?.timestamp,oldB=b.value===""?null:displayedSeries[Number(b.value)]?.timestamp;
    displayedSeries=data;
    for(const [el,old] of [[a,oldA],[b,oldB]]){
      el.replaceChildren(new Option("Choose a checkpoint",""));
      data.forEach((p,i)=>el.add(new Option(new Date(p.timestamp).toLocaleString(),String(i))));
      const index=old?data.findIndex(p=>p.timestamp===old):-1;el.value=index>=0?String(index):"";
    }
    compareStages();
  }
  function render(record = false) {
    if (!player) return;
    const mode = $("resourceScope").value;
    const result = calc.calculate(player, roster, mode);
    lastResult = result;
    lastRequestedScope = mode;
    $("resourceCoinsAcquired").textContent = fmt(result.acquired.coins);
    $("resourcePointsAcquired").textContent = fmt(result.acquired.points);
    $("resourceCoinsRemaining").textContent = fmt(result.remainingKnown.coins);
    $("resourcePointsRemaining").textContent = fmt(result.remainingKnown.points);
    for (const [key, title] of [["coins", "Coins"], ["points", "Points"]]) {
      const range = result.progress[key];
      $( "resource" + title + "Percent").textContent = percentLabel(range);
      progress("resource" + title + "Bar", range);
      const extra = result.unknown[key];
      $("resource" + title + "ProgressDetail").textContent = extra
        ? fmt(extra) + " resource value unresolved (unknown ownership). Bar shows confirmed minimum."
        : "Completion of measurable upgrades; gears are tracked separately.";
    }
    const completionRoot=$("resourceCompletionGrid");
    completionRoot.replaceChildren();
    for(const [key,label] of [
      ["power","Power levels"],["gadgets","Gadgets"],["starPowers","Star powers"],
      ["buffies","Buffies"],["gears","Gears"],["hypercharges","Hypercharges"],
      ["total","Overall (core average)"]
    ]){
      const range=result.completionByCategory?.[key]||null;
      const tile=document.createElement("div");tile.className="category-completion-tile";
      const top=document.createElement("div");top.className="category-completion-top";
      const name=document.createElement("strong");name.textContent=label;
      const number=document.createElement("span");number.textContent=percentLabel(range);
      top.append(name,number);tile.append(top);
      if(range){
        const track=document.createElement("div");track.className="progress-track";
        const fill=document.createElement("div");fill.className="progress-fill";
        fill.style.width=range.min.toFixed(2)+"%";
        fill.setAttribute("role","progressbar");
        fill.setAttribute("aria-label",label+" completion");
        fill.setAttribute("aria-valuemin","0");
        fill.setAttribute("aria-valuemax","100");
        fill.setAttribute("aria-valuenow",String(Math.round(range.min)));
        track.append(fill);tile.append(track);
      } else {
        const unavailable=document.createElement("div");
        unavailable.className="feature-muted";
        unavailable.textContent="No reliable completion target";
        tile.append(unavailable);
      }
      completionRoot.append(tile);
    }
    const root = $("resourceRows");
    root.replaceChildren();
    const labels = {
      power: "Power levels", gadgets: "Gadgets", starPowers: "Star powers",
      buffies: "Buffies", gears: "Gears (owned only)", hypercharges: "Hypercharges (reported only)"
    };
    for (const [key, label] of Object.entries(labels)) {
      const cat = result.categories[key];
      const tr = document.createElement("tr");
      for (const value of [label, fmt(cat.coins), fmt(cat.points), fmt(cat.remainingCoins), fmt(cat.remainingPoints)]) {
        const td = document.createElement("td");
        td.textContent = value;
        tr.append(td);
      }
      root.append(tr);
    }
    const total = document.createElement("tr");
    for (const value of ["Total (known)", fmt(result.acquired.coins), fmt(result.acquired.points),
      fmt(result.remainingKnown.coins), fmt(result.remainingKnown.points)]) {
      const td = document.createElement("td");
      td.textContent = value;
      total.append(td);
    }
    root.append(total);

    const messages = [];
    messages.push(result.mode === "all"
      ? "Entire roster: " + fmt(result.rosterCount) + " brawlers, including " +
        fmt(result.unownedCount) + " unowned."
      : "Owned roster: " + fmt(result.rosterCount) + " brawlers.");
    if (mode === "all" && result.mode !== "all") {
      messages.push("The complete roster could not be loaded; showing owned-brawler estimates until it becomes available.");
    }
    if (result.warnings.buffieSlots) {
      messages.push(fmt(result.warnings.buffieSlots) + " eligible Buffie ownership fields are unknown. Resource totals and remaining costs are minimum confirmed values.");
    }
    if (result.warnings.hyperchargeBrawlers) {
      messages.push("Hypercharge ownership is absent for " + fmt(result.warnings.hyperchargeBrawlers) +
        " owned brawlers in the API; their Hypercharge value is not counted.");
    }
    if (result.warnings.gearBrawlers) {
      messages.push("Gear ownership is not reported for " + fmt(result.warnings.gearBrawlers) + " owned brawlers.");
    }
    if (result.warnings.gearRarity) {
      messages.push(fmt(result.warnings.gearRarity) +
        " gear values use a provisional 1,000-coin floor because rarity is unavailable.");
    }
    messages.push("Hypercharge completion targets one per brawler in the current full roster when available. Gears have no reliable maximum. Unlock costs, unspent balances and free-reward history are excluded.");
    $("resourceNotes").textContent = messages.join(" ");

    if (record && (mode === "owned" || result.mode === "all")) {
      try {saveSnapshot(result);} catch(error) { $("resourceHistoryStatus").textContent = "Could not save resource history: " + error.message; }
    }
    displayHistory(result);
  }
  async function loadRoster() {
    if (rosterPromise) return rosterPromise;
    rosterPromise = (async () => {
      try {
        const response = await fetch("/api/brawlers", {headers: {Accept: "application/json"}});
        if (!response.ok) throw new Error("Roster endpoint unavailable");
        const data = await response.json();
        if (!Array.isArray(data.items) || !data.items.length) throw new Error("Invalid roster");
        roster = data.items;
      } catch {
        roster = null;
      }
      if (player) render(true);
    })();
    return rosterPromise;
  }
  $("resourceSaveSnapshot").addEventListener("click",()=>{
    if(!player || !lastResult || lastResult.mode!==lastRequestedScope){
      $("resourceHistoryStatus").textContent="Load the selected roster before saving a checkpoint.";
      return;
    }
    try {
      saveSnapshot(lastResult,true);
      $("resourceHistoryStatus").textContent="Snapshot saved for "+(player.name||player.tag)+".";
      $("resourceSnapshotNote").value="";
      displayHistory(lastResult);
    } catch(error) {
      $("resourceHistoryStatus").textContent="Save failed: "+error.message;
    }
  });
  ["resourceChartCategory","resourceChartMetric","resourceHistorySource"].forEach(id=>{
    $(id).addEventListener("change",()=>{
      if(player && lastResult) displayHistory(lastResult);
    });
  });
  $("resourceExportHistory").addEventListener("click",()=>{
    const blob=new Blob([history.exportJSON(storage)],{type:"application/json"});
    const url=URL.createObjectURL(blob);
    const anchor=document.createElement("a");
    anchor.href=url;
    anchor.download="brawl-resource-history.json";
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
    $("resourceHistoryStatus").textContent="History backup downloaded.";
  });
  $("resourceImportHistory").addEventListener("click",()=>$("resourceImportFile").click());
  $("resourceImportFile").addEventListener("change",async()=>{
    const file=$("resourceImportFile").files?.[0];
    if(!file)return;
    try {
      if(file.size>2*1024*1024) throw new Error("File is too large (2 MB limit).");
      const result=history.importJSON(storage,await file.text());
      $("resourceHistoryStatus").textContent=
        "Imported "+result.imported+" new snapshots across "+result.profiles+" histories.";
      if(player && lastResult) displayHistory(lastResult);
    } catch(error) {
      $("resourceHistoryStatus").textContent="Import failed: "+error.message;
    } finally {$("resourceImportFile").value="";}
  });
  document.addEventListener("brawl:daily-history-loaded", event => {
    if(!player || event.detail?.tag !== player.tag) return;
    cloudRows=event.detail.snapshots||[];
    cloudError=event.detail.error || "";
    if(lastResult) displayHistory(lastResult);
  });
  ["resourceEarlierStage","resourceLaterStage"].forEach(id=>$(id).addEventListener("change",compareStages));
  $("resourceSaveSnapshot").disabled=true;
  $("resourceScope").addEventListener("change", () => {
    if (player) {
      // Record a baseline for each scope; subsequent progress is compared within
      // that same scope, not between owned and full-roster completion.
      render(true);
    }
  });
  document.addEventListener("brawl:player-loaded", event => {
    player = event.detail;
    cloudSeries = []; cloudRows = []; displayedSeries=[];
    cloudError = "";
    $("resourceSaveSnapshot").disabled=false;
    $("resourceHistoryStatus").textContent="";
    render(true);
    loadRoster().then(() => {
      // After catalogue load, record the complete-roster snapshot only if selected.
      if (player && $("resourceScope").value === "all" && roster) render(true);
    });
  });
})();