const stamp = value => new Date(value+"T00:00:00Z");
const format = (date,options) => date.toLocaleDateString("en-GB",{timeZone:"UTC",...options});
const fullDate = iso => format(stamp(iso),{day:"numeric",month:"short",year:"numeric"});

const sourcePrefix = "https://liquipedia.net/honorofkings/";

export function calendarFields(calendar, esc) {
  return `<label>Start date (optional)<input type="date" name="startDate" value="${esc(calendar?.start || "")}"></label>
    <label>End date (optional)<input type="date" name="endDate" value="${esc(calendar?.end || "")}"></label>
    <label>Liquipedia URL (optional)<input type="url" name="calendarSource" placeholder="${sourcePrefix}…" value="${esc(calendar?.source || "")}"></label>`;
}

export function readCalendar(form, warn) {
  const start = form.elements.startDate.value;
  const end = form.elements.endDate.value;
  const source = form.elements.calendarSource.value.trim();
  if (!start && !end && !source) return null;
  if (!start || !end) warn("Enter both tournament dates or clear all calendar fields.");
  else if (end < start) warn("End date cannot be before start date.");
  else if (source && !source.startsWith(sourcePrefix)) warn("Use an Honor of Kings tournament link from Liquipedia.");
  else return {start, end, source};
  return false;
}

export function calendarEvents(settings,matches) {
  const events = Object.entries(settings).map(([league,config])=>{
    const days = new Map();
    const rows = matches.filter(m=>m.league===league && m.dateISO)
      .sort((a,b)=>a.dateISO.localeCompare(b.dateISO) || (a.entryTime||"24:00").localeCompare(b.entryTime||"24:00"));
    for (const m of rows) {
      if (!days.has(m.dateISO)) days.set(m.dateISO,[]);
      days.get(m.dateISO).push(m);
    }
    const calendar = config.rawData?.calendar;
    const start = calendar?.start || rows[0]?.dateISO;
    const end = calendar?.end || rows.at(-1)?.dateISO;
    const source = calendar?.source?.startsWith(sourcePrefix) ? calendar.source : "";
    return {league,start,end,source,days,hasPeriod: Boolean(calendar?.start && calendar?.end)};
  });
  return events.sort((a,b)=>(a.start||"9999").localeCompare(b.start||"9999"));
}

function months(event) {
  const {start,end,days}=event;
  const dates = [...days.keys()];
  const first = stamp(dates[0] < start ? dates[0] : start);
  const last = stamp(dates.at(-1) > end ? dates.at(-1) : end);
  first.setUTCDate(1);
  const blocks=[];
  while (first<=last && blocks.length<36) {
    const day = new Date(first);
    const cells = ["Mo","Tu","We","Th","Fr","Sa","Su"].map(s=>`<small>${s}</small>`);
    for(let i=0;i<(first.getUTCDay()+6)%7;i++) cells.push("<span></span>");
    while(day.getUTCMonth()===first.getUTCMonth()){
      const iso=day.toISOString().slice(0,10);
      const style=iso>=start && iso<=end ? "in-event" : "";
      const n=day.getUTCDate();
      cells.push(days.has(iso)
        ? `<button class="${style}" data-day="${iso}" aria-pressed="false" aria-label="${fullDate(iso)}, ${days.get(iso).length} matches">${n}</button>`
        : `<span class="${style}">${n}</span>`);
      day.setUTCDate(n+1);
    }
    blocks.push(`<section><h4>${format(first,{month:"long",year:"numeric"})}</h4><div class="cal-month">${cells.join("")}</div></section>`);
    first.setUTCMonth(first.getUTCMonth()+1);
  }
  return blocks.join("");
}

export function calendarView(events,league,esc) {
  return `<p class="cal-note">Shading shows tournament dates. Select a dotted day to see matches in HOKDB. Times in WIB.</p>`+
    events.filter(e=>league==="all"||e.league===league).map(e=>`
      <details class="ins-card cal-event" ${league!=="all"?"open":""}>
        <summary>${esc(e.league)} <span>${e.start ? fullDate(e.start)+" – "+fullDate(e.end) : "Dates TBD"}</span></summary>
        ${e.source?`<a href="${esc(e.source)}" target="_blank" rel="noopener noreferrer">Tournament dates on Liquipedia ↗</a>`:e.hasPeriod?"Dates set in Tournaments":e.start?"Dates based on recorded matches":""}
        <div class="cal-months">${e.start?months(e):""}</div>
        <div class="cal-list" aria-live="polite">${e.days.size?e.days.size+" match days":"No matches scheduled in HOKDB"}</div>
      </details>`).join("");
}

export function bindCalendar(dialog,events,league,esc) {
  const visible = events.filter(e=>league==="all"||e.league===league);
  dialog.querySelectorAll(".cal-event").forEach((section,i)=>{
    section.addEventListener("click",e=>{
      const iso=e.target.dataset.day;
      if (!iso) return;
      section.querySelectorAll("[data-day]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.day===iso)));
      const list=section.querySelector(".cal-list");
      list.innerHTML=`<h4>${fullDate(iso)}</h4>`+visible[i].days.get(iso).map(m=>`
        <button class="ins-match" data-ins-match="${esc(m.id)}">${esc(m.entryTime||"TBD")} · ${esc(m.teamA)} ${m.games.length?m.scoreA+" – "+m.scoreB:"vs"} ${esc(m.teamB)}
          <small>${esc(m.stage)} · ${esc(m.format)}</small></button>`).join("");
      list.scrollIntoView({block:"nearest"});
    });
  });
}
