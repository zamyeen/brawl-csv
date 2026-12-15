/* Read-only cloud snapshot chart with compact profile overlays and persistent chart inspection. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const STORAGE_KEY = "brawl-csv:saved-profiles:v1";
  const COLORS = ["#ffd34d","#6bdcff","#8ef0ad","#ff8bc2","#b79cff","#ffad66","#7fe7d7","#ff7b8c"];
  const nf = new Intl.NumberFormat();
  const label = $("dailyHistoryStatus");
  const select = $("dailyHistoryBrawler");
  const chart = $("dailyHistoryChart");
  const profilesRoot = $("dailyHistoryProfiles");
  const profileSummary = $("dailyHistoryProfileSummary");
  const tooltip = $("dailyHistoryTooltip");
  const chartWrap = $("dailyHistoryChartWrap");
  const selectedInfo = $("dailyHistorySelected");
  const selectedClear = $("dailyHistorySelectedClear");
  let activePlayer = null, activeTag = "", requestId = 0, nextColor = 0, pinned = null, liveAt = 0;
  const histories = new Map(), colors = new Map();
  let selectedTags = new Set();

  function normalizeTag(tag) {
    const compact = String(tag || "").trim().toUpperCase().replace(/\s+/g,"");
    return compact ? (compact.startsWith("#") ? compact : "#" + compact) : "";
  }
  function savedProfiles() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (!Array.isArray(value)) return [];
      const unique = new Map();
      value.forEach(item => {
        const tag = normalizeTag(item && item.tag);
        if (tag) unique.set(tag,{tag,name:String(item.name || tag)});
      });
      return [...unique.values()];
    } catch { return []; }
  }
  function profileCatalog() {
    const unique = new Map(savedProfiles().map(profile => [profile.tag,profile]));
    if (activePlayer) {
      const tag = normalizeTag(activePlayer.tag);
      unique.set(tag,{tag,name:String(activePlayer.name || tag)});
    }
    return [...unique.values()];
  }
  function colorFor(tag) {
    if (!colors.has(tag)) {
      colors.set(tag,COLORS[nextColor % COLORS.length]);
      nextColor++;
    }
    return colors.get(tag);
  }
  function setTooltip(target,text,event) {
    if (!tooltip || !chartWrap) return;
    tooltip.textContent = text;
    tooltip.hidden = false;
    const wrapRect = chartWrap.getBoundingClientRect();
    let anchorX, anchorY;
    if (event && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
      anchorX = event.clientX - wrapRect.left;
      anchorY = event.clientY - wrapRect.top;
    } else {
      const rect = target.getBoundingClientRect();
      anchorX = rect.left - wrapRect.left + rect.width / 2;
      anchorY = rect.top - wrapRect.top;
    }
    const width = tooltip.offsetWidth, height = tooltip.offsetHeight;
    const maxX = Math.max(8,wrapRect.width - width - 8);
    const x = Math.max(8,Math.min(maxX,anchorX - width / 2));
    const y = anchorY - height - 14;
    tooltip.style.left = x + "px";
    tooltip.style.top = y + "px";
  }
  function hideTooltip() { if (tooltip) tooltip.hidden = true; }
  function make(tag,attrs,text,parent=chart) {
    const el = document.createElementNS("http://www.w3.org/2000/svg",tag);
    Object.entries(attrs || {}).forEach(([key,value]) => el.setAttribute(key,String(value)));
    if (text !== undefined) el.textContent = text;
    parent.append(el);
    return el;
  }
  function pinnedText(item) {
    if (item.type === "edge") {
      const period = item.live ? "Change since last snapshot" : item.days === 1 ? "Daily change" : "Change over " + item.days + " days";
      return item.name+" · "+item.fromDate+" → "+item.toDate+" · "+period+": "+
        (item.delta>0?"+":"")+nf.format(item.delta)+" trophies · "+
        nf.format(item.fromValue)+" → "+nf.format(item.toValue);
    }
    return item.name+" · "+item.date+" · "+nf.format(item.value)+" trophies";
  }
  function renderPinned() {
    if (!selectedInfo) return;
    if (!pinned) { selectedInfo.hidden = true; return; }
    selectedInfo.hidden = false;
    $("dailyHistorySelectedKind").textContent = pinned.type === "edge" ? "Selected interval" : "Selected snapshot";
    $("dailyHistorySelectedProfile").textContent = pinned.name;
    $("dailyHistorySelectedPrimary").textContent = pinned.type === "edge"
      ? (pinned.delta>0?"+":"")+nf.format(pinned.delta)+" trophies"
      : nf.format(pinned.value)+" trophies";
    $("dailyHistorySelectedSecondary").textContent = pinned.type === "edge"
      ? pinned.fromDate+" → "+pinned.toDate+" · "+nf.format(pinned.fromValue)+" → "+nf.format(pinned.toValue)
      : pinned.date;
    $("dailyHistorySelectedSwatch").style.background = pinned.color;
  }
  function pinItem(item) { pinned = {...item}; render(); }
  function bindInteractive(node,item) {
    const text = pinnedText(item);
    node.setAttribute("tabindex","0");
    node.setAttribute("aria-label",text);
    const title = document.createElementNS("http://www.w3.org/2000/svg","title");
    title.textContent = text;
    // Custom tooltip avoids a duplicate native tooltip.
    node.addEventListener("mouseenter",event => setTooltip(node,text,event));
    node.addEventListener("mousemove",event => setTooltip(node,text,event));
    node.addEventListener("mouseleave",hideTooltip);
    node.addEventListener("focus",event => setTooltip(node,text,event));
    node.addEventListener("blur",hideTooltip);
    node.addEventListener("click",event => { event.stopPropagation(); pinItem(item); });
    node.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();pinItem(item);}});
  }
  function seriesFor(entry,key) {
    const points=entry.snapshots.flatMap(snapshot=>{
      const value=snapshot.trophies,actual=Date.parse(snapshot.captured_at);
      const time=Number.isFinite(actual)?actual:Date.parse(snapshot.date+"T12:00:00.000Z");
      return value!==null&&value!==undefined&&Number.isFinite(Number(value))&&Number.isFinite(time)?[{date:snapshot.date,time,value:Number(value),label:snapshot.date+" · "+new Date(time).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})}]:[];
    }).sort((a,b)=>a.time-b.time);
    if(entry.tag===activeTag&&activePlayer&&Number.isFinite(activePlayer.trophies)&&liveAt>(points.at(-1)?.time||0)){
      points.push({date:new Date(liveAt).toISOString().slice(0,10),time:liveAt,value:activePlayer.trophies,live:true,label:"Current · "+new Date(liveAt).toLocaleString()});
    }
    return points;
  }
  function updateBrawlerOptions() { select.value="total"; }
  function updateProfileSummary() {
    if (!profileSummary) return;
    const chosen = profileCatalog().filter(profile => selectedTags.has(profile.tag));
    if (!chosen.length) profileSummary.textContent = "Profiles · none selected";
    else if (chosen.length === 1) profileSummary.textContent = "Profile · " + chosen[0].name;
    else profileSummary.textContent = "Profiles · " + chosen.length + " selected";
  }
  async function setSelectedProfiles(tags) {
    const catalog = profileCatalog();
    const byTag = new Map(catalog.map(profile => [profile.tag,profile]));
    selectedTags = new Set([...tags].filter(tag => byTag.has(tag)));
    renderProfileOptions();
    await Promise.all([...selectedTags].map(tag => fetchHistory(tag,byTag.get(tag)?.name || tag,false)));
    updateBrawlerOptions();
    renderProfileOptions();
    render();
  }
  function renderProfileOptions() {
    if (!profilesRoot) return;
    const catalog = profileCatalog();
    const valid = new Set(catalog.map(profile => profile.tag));
    selectedTags = new Set([...selectedTags].filter(tag => valid.has(tag)));
    profilesRoot.replaceChildren();

    const actions = document.createElement("div");
    actions.className = "daily-history-profile-actions";
    const currentButton = document.createElement("button");
    currentButton.type = "button"; currentButton.className = "secondary"; currentButton.textContent = "Current only";
    currentButton.disabled = !activeTag;
    currentButton.addEventListener("click",() => setSelectedProfiles(activeTag ? [activeTag] : []));
    const allButton = document.createElement("button");
    allButton.type = "button"; allButton.className = "secondary"; allButton.textContent = "All saved";
    allButton.disabled = catalog.length < 2;
    allButton.addEventListener("click",() => setSelectedProfiles(catalog.map(profile => profile.tag)));
    actions.append(currentButton,allButton);
    profilesRoot.append(actions);

    if (!catalog.length) {
      const empty = document.createElement("div");
      empty.className = "daily-history-profile-empty feature-muted";
      empty.textContent = "Save profiles to overlay their cloud trophy history.";
      profilesRoot.append(empty);
      updateProfileSummary();
      return;
    }
    catalog.forEach(profile => {
      const row = document.createElement("label");
      row.className = "daily-history-profile-row";
      const input = document.createElement("input");
      input.type = "checkbox"; input.value = profile.tag; input.checked = selectedTags.has(profile.tag);
      const swatch = document.createElement("span");
      swatch.className = "daily-history-profile-swatch"; swatch.style.background = colorFor(profile.tag);
      const text = document.createElement("span");
      text.className = "daily-history-profile-copy";
      const name = document.createElement("strong"); name.textContent = profile.name;
      const tag = document.createElement("small"); tag.textContent = profile.tag;
      text.append(name,tag);
      input.addEventListener("change",async () => {
        if (input.checked) {
          selectedTags.add(profile.tag); input.disabled = true;
          await fetchHistory(profile.tag,profile.name,false);
          input.disabled = false;
        } else selectedTags.delete(profile.tag);
        updateBrawlerOptions(); renderProfileOptions(); render();
      });
      row.append(input,swatch,text);
      profilesRoot.append(row);
    });
    updateProfileSummary();
  }
  async function fetchHistory(tag,name,force) {
    tag = normalizeTag(tag);
    const existing = histories.get(tag);
    if (!force && existing && !existing.error && !existing.loading && Array.isArray(existing.snapshots)) return existing;
    histories.set(tag,{tag,name,snapshots:existing?.snapshots || [],loading:true,error:""});
    try {
      const response = await fetch("/api/daily-history?tag=" + encodeURIComponent(tag));
      const data = await response.json();
      if (!response.ok) throw Error(data.message || "History unavailable");
      const entry = {tag,name:String(name || data.name || tag),
        snapshots:Array.isArray(data.snapshots) ? data.snapshots : [],loading:false,error:""};
      histories.set(tag,entry); return entry;
    } catch (error) {
      const entry = {tag,name:String(name || tag),snapshots:existing?.snapshots || [],loading:false,
        error:error.message || "Could not load daily history."};
      histories.set(tag,entry); return entry;
    }
  }
  function render() {
    chart.replaceChildren();
    hideTooltip();
    const key = select.value || "total";
    const selectedEntries = [...selectedTags].map(tag => histories.get(tag)).filter(Boolean);
    const series = selectedEntries.map(entry => ({
      tag:entry.tag,name:entry.name || entry.tag,color:colorFor(entry.tag),
      error:entry.error,points:seriesFor(entry,key)
    })).filter(item => item.points.length);

    if (!series.length) {
      const loading = selectedEntries.some(entry => entry.loading);
      const errors = selectedEntries.map(entry => entry.error).filter(Boolean);
      label.textContent = loading ? "Loading daily snapshots…" :
        errors.length ? errors.join(" · ") :
        selectedTags.size ? "No daily data yet for the selected profile(s)." : "Choose at least one profile to display.";
      make("text",{x:380,y:132,"text-anchor":"middle",fill:"#9aa7c2","font-size":14},
        loading ? "Loading daily snapshots…" : "No trophy history to plot.");
      renderPinned(); return;
    }

    const allPoints = series.flatMap(item => item.points);
    const minT = Math.min(...allPoints.map(point => point.time)), maxT = Math.max(...allPoints.map(point => point.time));
    const values = allPoints.map(point => point.value);
    const rawMin = Math.min(...values), rawMax = Math.max(...values), rawSpread = Math.max(1,rawMax - rawMin);
    const pad = Math.max(1,rawSpread * 0.08), min = Math.max(0,rawMin - pad), max = rawMax + pad;
    const spread = Math.max(1,max - min), left=68,right=725,top=20,bottom=210;
    const x = time => minT === maxT ? (left+right)/2 : left+(time-minT)/(maxT-minT)*(right-left);
    const y = value => bottom-(value-min)/spread*(bottom-top);
    let pinnedStillVisible = false;

    for (let k=0;k<=4;k++) {
      const value=min+spread*k/4, yy=bottom-(value-min)/spread*(bottom-top);
      make("line",{x1:left,x2:right,y1:yy,y2:yy,stroke:"#35415b"});
      make("text",{x:left-8,y:yy+4,fill:"#a9bad6","font-size":11,"text-anchor":"end"},Math.round(value).toLocaleString());
    }

    series.forEach(item => {
      const coords = item.points.map(point => ({...point,x:x(point.time),y:y(point.value)}));
      for (let i=1;i<coords.length;i++) {
        const from=coords[i-1],to=coords[i];
        const selectionKey="edge:"+item.tag+":"+key+":"+from.time+":"+to.time;
        const selected=!!pinned && pinned.key===selectionKey;
        if (selected) pinnedStillVisible = true;
        make("line",{x1:from.x,y1:from.y,x2:to.x,y2:to.y,stroke:item.color,
          "stroke-width":selected?6:3,"stroke-linecap":"round",opacity:selected?1:.88,
          class:"daily-history-series-line"+(selected?" is-selected":"")});
        const delta=to.value-from.value, days=Math.max(1,Math.round((to.time-from.time)/86400000));
        const hit=make("line",{x1:from.x,y1:from.y,x2:to.x,y2:to.y,stroke:"transparent",
          "stroke-width":18,"stroke-linecap":"round","pointer-events":"stroke",class:"daily-history-hit"});
        bindInteractive(hit,{key:selectionKey,type:"edge",tag:item.tag,name:item.name,color:item.color,
          fromDate:from.label,toDate:to.label,fromValue:from.value,toValue:to.value,delta,days,live:to.live});
      }

      coords.forEach((point,index) => {
        const selectionKey="point:"+item.tag+":"+key+":"+point.time;
        const selected=!!pinned && pinned.key===selectionKey;
        if (selected) pinnedStillVisible = true;
        make("circle",{cx:point.x,cy:point.y,r:selected||point.live?5.5:3.8,
          fill:selected||point.live?"#0d1427":item.color,stroke:item.color,
          "stroke-width":selected||point.live?3:1.5,
          class:"daily-history-node"+(selected?" daily-history-selected-node":"")});
        const distance=Math.min(...[coords[index-1],coords[index+1]].filter(Boolean).map(p=>Math.hypot(p.x-point.x,p.y-point.y)));
        const hitRadius=Math.min(9,Math.max(2,distance/3));
        const hit=make("circle",{cx:point.x,cy:point.y,r:hitRadius,fill:"transparent","pointer-events":"all",class:"daily-history-hit"});
        bindInteractive(hit,{key:selectionKey,type:"point",tag:item.tag,name:item.name,color:item.color,
          date:point.label,value:point.value});
      });
    });

    if (pinned && !pinnedStillVisible) pinned = null;
    renderPinned();
    const firstDate = new Date(minT).toISOString().slice(0,10), lastDate = new Date(maxT).toISOString().slice(0,10);
    make("text",{x:left,y:247,fill:"#a9bad6","font-size":12},firstDate);
    if (maxT !== minT) make("text",{x:right,y:247,fill:"#a9bad6","text-anchor":"end","font-size":12},lastDate);
    const totalPoints = series.reduce((sum,item) => sum + item.points.filter(p=>!p.live).length,0);
    label.textContent = series.length+" profile"+(series.length===1?"":"s")+" · "+
      totalPoints+" daily snapshot"+(totalPoints===1?"":"s")+" · "+firstDate+" to "+lastDate+(series.some(t=>t.points.some(p=>p.live))?" · outlined circle = current loaded account":"");
  }
  async function load(event) {
    const player = event.detail;
    activePlayer = player; activeTag = normalizeTag(player.tag); liveAt=Date.now();
    const attempt = ++requestId;
    pinned = null; selectedTags = new Set([activeTag]);
    renderProfileOptions(); chart.replaceChildren(); renderPinned();
    label.textContent = "Loading daily snapshots…";
    const entry = await fetchHistory(activeTag,player.name,true);
    if (attempt !== requestId) return;
    updateBrawlerOptions(); renderProfileOptions(); render();
    document.dispatchEvent(new CustomEvent("brawl:daily-history-loaded",{
      detail:{tag:activeTag,snapshots:entry.snapshots,error:entry.error || undefined}
    }));
  }
  document.addEventListener("brawl:player-loaded",load);
  document.addEventListener("brawl:saved-profiles-changed",() => {
    renderProfileOptions(); updateBrawlerOptions(); render();
  });
  select.addEventListener("change",() => { pinned = null; render(); });
  if (selectedClear) selectedClear.addEventListener("click",() => { pinned = null; render(); });
})();