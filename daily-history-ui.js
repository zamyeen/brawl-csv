/* Read-only cloud snapshot chart with profile overlays and hoverable daily deltas. */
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
  const tooltip = $("dailyHistoryTooltip");
  const chartWrap = $("dailyHistoryChartWrap");
  let activePlayer = null;
  let activeTag = "";
  let requestId = 0;
  let nextColor = 0;
  const histories = new Map();
  const colors = new Map();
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
    } catch {
      return [];
    }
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

  function titleFor(tag) {
    const entry = histories.get(tag);
    if (entry && entry.name) return entry.name;
    const profile = profileCatalog().find(item => item.tag === tag);
    return profile ? profile.name : tag;
  }

  function setTooltip(target,text,event) {
    if (!tooltip || !chartWrap) return;
    tooltip.textContent = text;
    tooltip.hidden = false;
    const wrapRect = chartWrap.getBoundingClientRect();
    let x;
    let y;
    if (event && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
      x = event.clientX - wrapRect.left + 12;
      y = event.clientY - wrapRect.top + 12;
    } else {
      const rect = target.getBoundingClientRect();
      x = rect.left - wrapRect.left + rect.width / 2 + 10;
      y = rect.top - wrapRect.top + rect.height / 2 + 10;
    }
    const maxX = Math.max(8,wrapRect.width - tooltip.offsetWidth - 8);
    const maxY = Math.max(8,wrapRect.height - tooltip.offsetHeight - 8);
    tooltip.style.left = Math.max(8,Math.min(maxX,x)) + "px";
    tooltip.style.top = Math.max(8,Math.min(maxY,y)) + "px";
  }

  function hideTooltip() {
    if (tooltip) tooltip.hidden = true;
  }

  function bindTooltip(node,text) {
    node.setAttribute("tabindex","0");
    node.setAttribute("aria-label",text);
    const title = document.createElementNS("http://www.w3.org/2000/svg","title");
    title.textContent = text;
    node.append(title);
    node.addEventListener("mouseenter",event => setTooltip(node,text,event));
    node.addEventListener("mousemove",event => setTooltip(node,text,event));
    node.addEventListener("mouseleave",hideTooltip);
    node.addEventListener("focus",event => setTooltip(node,text,event));
    node.addEventListener("blur",hideTooltip);
  }

  function make(tag,attrs,text,parent=chart) {
    const el = document.createElementNS("http://www.w3.org/2000/svg",tag);
    Object.entries(attrs || {}).forEach(([key,value]) => el.setAttribute(key,String(value)));
    if (text !== undefined) el.textContent = text;
    parent.append(el);
    return el;
  }

  function seriesFor(entry,key) {
    return entry.snapshots.map(snapshot => {
      if (key === "total") {
        const value = Number(snapshot.trophies);
        return Number.isFinite(value) ? {date:snapshot.date,value} : null;
      }
      const brawler = Array.isArray(snapshot.brawlers)
        ? snapshot.brawlers.find(item => String(item.id) === key)
        : null;
      const value = brawler ? Number(brawler.trophies) : NaN;
      return Number.isFinite(value) ? {date:snapshot.date,value} : null;
    }).filter(Boolean).map(point => ({
      ...point,
      time:Date.parse(point.date + "T12:00:00.000Z")
    })).filter(point => Number.isFinite(point.time));
  }

  function updateBrawlerOptions() {
    const current = select.value || "total";
    const brawlers = new Map();
    selectedTags.forEach(tag => {
      const entry = histories.get(tag);
      (entry?.snapshots || []).forEach(snapshot => {
        (Array.isArray(snapshot.brawlers) ? snapshot.brawlers : []).forEach(brawler => {
          if (brawler.id !== undefined) brawlers.set(String(brawler.id),String(brawler.name || brawler.id));
        });
      });
    });
    select.replaceChildren(new Option("Account total","total"));
    [...brawlers.entries()].sort((a,b) => a[1].localeCompare(b[1])).forEach(([id,name]) => {
      select.add(new Option(name,id));
    });
    select.value = current === "total" || brawlers.has(current) ? current : "total";
  }

  function renderProfileOptions() {
    if (!profilesRoot) return;
    const catalog = profileCatalog();
    profilesRoot.replaceChildren();
    if (!catalog.length) {
      const empty = document.createElement("span");
      empty.className = "feature-muted";
      empty.textContent = "Save profiles to overlay their cloud trophy history.";
      profilesRoot.append(empty);
      return;
    }
    catalog.forEach(profile => {
      const labelEl = document.createElement("label");
      labelEl.className = "daily-history-profile-option";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = profile.tag;
      input.checked = selectedTags.has(profile.tag);
      const swatch = document.createElement("span");
      swatch.className = "daily-history-profile-swatch";
      swatch.style.background = colorFor(profile.tag);
      const text = document.createElement("span");
      text.textContent = profile.name + " · " + profile.tag;
      input.addEventListener("change",async () => {
        if (input.checked) {
          selectedTags.add(profile.tag);
          input.disabled = true;
          await fetchHistory(profile.tag,profile.name,false);
          input.disabled = false;
        } else {
          selectedTags.delete(profile.tag);
        }
        updateBrawlerOptions();
        renderProfileOptions();
        render();
      });
      labelEl.append(input,swatch,text);
      profilesRoot.append(labelEl);
    });
  }

  async function fetchHistory(tag,name,force) {
    tag = normalizeTag(tag);
    const existing = histories.get(tag);
    if (!force && existing && Array.isArray(existing.snapshots)) return existing;
    histories.set(tag,{tag,name,snapshots:existing?.snapshots || [],loading:true,error:""});
    try {
      const response = await fetch("/api/daily-history?tag=" + encodeURIComponent(tag));
      const data = await response.json();
      if (!response.ok) throw Error(data.message || "History unavailable");
      const entry = {
        tag,
        name:String(name || data.name || tag),
        snapshots:Array.isArray(data.snapshots) ? data.snapshots : [],
        loading:false,
        error:""
      };
      histories.set(tag,entry);
      return entry;
    } catch (error) {
      const entry = {
        tag,
        name:String(name || tag),
        snapshots:existing?.snapshots || [],
        loading:false,
        error:error.message || "Could not load daily history."
      };
      histories.set(tag,entry);
      return entry;
    }
  }

  function render() {
    chart.replaceChildren();
    hideTooltip();
    const key = select.value || "total";
    const selectedEntries = [...selectedTags].map(tag => histories.get(tag)).filter(Boolean);
    const series = selectedEntries.map(entry => ({
      tag:entry.tag,
      name:entry.name || entry.tag,
      color:colorFor(entry.tag),
      error:entry.error,
      points:seriesFor(entry,key)
    })).filter(item => item.points.length);

    if (!series.length) {
      const loading = selectedEntries.some(entry => entry.loading);
      const errors = selectedEntries.map(entry => entry.error).filter(Boolean);
      label.textContent = loading ? "Loading daily snapshots…" :
        errors.length ? errors.join(" · ") :
        selectedTags.size ? "No daily data yet for the selected profile(s)." :
        "Choose at least one profile to display.";
      make("text",{x:380,y:132,"text-anchor":"middle",fill:"#9aa7c2","font-size":14},
        loading ? "Loading daily snapshots…" : "No trophy history to plot.");
      return;
    }

    const allPoints = series.flatMap(item => item.points);
    const minT = Math.min(...allPoints.map(point => point.time));
    const maxT = Math.max(...allPoints.map(point => point.time));
    const values = allPoints.map(point => point.value);
    const rawMin = Math.min(...values), rawMax = Math.max(...values);
    const rawSpread = Math.max(1,rawMax - rawMin);
    const pad = Math.max(1,rawSpread * 0.08);
    const min = Math.max(0,rawMin - pad), max = rawMax + pad;
    const spread = Math.max(1,max - min);
    const left=68,right=725,top=20,bottom=210;
    const x = time => minT === maxT ? (left+right)/2 : left+(time-minT)/(maxT-minT)*(right-left);
    const y = value => bottom-(value-min)/spread*(bottom-top);

    for (let k=0;k<=4;k++) {
      const value=min+spread*k/4, yy=bottom-(value-min)/spread*(bottom-top);
      make("line",{x1:left,x2:right,y1:yy,y2:yy,stroke:"#35415b"});
      make("text",{x:left-8,y:yy+4,fill:"#a9bad6","font-size":11,"text-anchor":"end"},Math.round(value).toLocaleString());
    }

    series.forEach(item => {
      const coords = item.points.map(point => ({...point,x:x(point.time),y:y(point.value)}));
      for (let i=1;i<coords.length;i++) {
        const from=coords[i-1],to=coords[i];
        make("line",{x1:from.x,y1:from.y,x2:to.x,y2:to.y,stroke:item.color,
          "stroke-width":3,"stroke-linecap":"round"});
        const delta=to.value-from.value;
        const days=Math.max(1,Math.round((to.time-from.time)/86400000));
        const deltaLabel=(delta>0?"+":"")+nf.format(delta);
        const period=days===1 ? "Daily change" : "Change over " + days + " days";
        const text=item.name+" · "+from.date+" → "+to.date+" · "+period+": "+deltaLabel+
          " trophies ("+nf.format(from.value)+" → "+nf.format(to.value)+")";
        const hit=make("line",{x1:from.x,y1:from.y,x2:to.x,y2:to.y,stroke:"transparent",
          "stroke-width":16,"stroke-linecap":"round","pointer-events":"stroke"});
        bindTooltip(hit,text);
      }

      coords.forEach(point => {
        make("circle",{cx:point.x,cy:point.y,r:4.5,fill:item.color,stroke:"#0d1427","stroke-width":1.5});
        const hit=make("circle",{cx:point.x,cy:point.y,r:11,fill:"transparent","pointer-events":"all"});
        bindTooltip(hit,item.name+" · "+point.date+" · "+nf.format(point.value)+" trophies");
      });
    });

    const firstDate = new Date(minT).toISOString().slice(0,10);
    const lastDate = new Date(maxT).toISOString().slice(0,10);
    make("text",{x:left,y:247,fill:"#a9bad6","font-size":12},firstDate);
    if (maxT !== minT) make("text",{x:right,y:247,fill:"#a9bad6","text-anchor":"end","font-size":12},lastDate);

    const totalPoints = series.reduce((sum,item) => sum + item.points.length,0);
    label.textContent = series.length+" profile"+(series.length===1?"":"s")+" · "+
      totalPoints+" plotted daily snapshot"+(totalPoints===1?"":"s")+" · "+firstDate+" to "+lastDate;
  }

  async function load(event) {
    const player = event.detail;
    activePlayer = player;
    activeTag = normalizeTag(player.tag);
    const attempt = ++requestId;
    selectedTags = new Set([activeTag]);
    renderProfileOptions();
    chart.replaceChildren();
    label.textContent = "Loading daily snapshots…";
    const entry = await fetchHistory(activeTag,player.name,true);
    if (attempt !== requestId) return;
    updateBrawlerOptions();
    renderProfileOptions();
    render();
    document.dispatchEvent(new CustomEvent("brawl:daily-history-loaded",{
      detail:{
        tag:activeTag,
        snapshots:entry.snapshots,
        error:entry.error || undefined
      }
    }));
  }

  document.addEventListener("brawl:player-loaded",load);
  document.addEventListener("brawl:saved-profiles-changed",() => renderProfileOptions());
  select.addEventListener("change",render);
})();