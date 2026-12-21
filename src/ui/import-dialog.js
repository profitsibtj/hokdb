import { previewSheet } from "./bulk-import.js";

const schedule="MATCH\tDATE\tSTART TIME\tPHASE\tSTAGE\tFORMAT\tTEAM A\tTEAM B\tLIVE";
const results="MATCH\tDATE\tSTART TIME\tPHASE\tSTAGE\tFORMAT\tLIVE\tGAME\tTEAM\tRESULTS\tSIDE\tBANNED\tPICKED\tPLAYER\tFIRST BLOOD\tTIME\tMVP\tK\tD\tA\tGOLD\tDAMAGE\tTAKEN\tTYRANT\tSDW TYRANT\tTEMPEST\tOVERLORD\tSDW OVERLORD\tTOWERS\tSOLO\tDOUBLE\tTRIPLE\tQUADRA\tPENTA";
const template=(name,cols)=>`<a download="${name}.tsv" href="data:text/tab-separated-values;charset=utf-8,${encodeURIComponent(cols+"\r\n")}">${name} template</a>`;

export function openImport({adapter,load,league,leagues,esc,open,refresh,lanes,matchRosterName}) {
  if(!adapter?.canWrite) return;
  const dialog=open("Bulk match import",`<div class="bulk">
    <p>Use one tournament per sheet. Excel files stay in this browser. Only selected matches are saved.</p>
    <details><summary>Excel format & templates</summary>
    <p>${template("Schedules",schedule)} · ${template("Results",results)} · Open in Excel and save as .xlsx.</p>
    <p>Schedules use one row per match. Use unique MATCH codes, YYYY-MM-DD dates and HH:MM start times in WIB. Use tournament team names or abbreviations.</p>
    <p>Results use 10 rows per GAME in order, five per team. Enter Clash, Jungle, Mid, Farm, Roam. Use WIN / LOSS and BLUE / RED. TIME is game duration (mm:ss). Blank stats count as zero. Repeat MATCH or leave it blank within a series.</p>
    <p>Include DATE for each result. Existing schedules keep their dates, phases and stages. Existing results are skipped. Regional relay games require manual entry.</p></details>
    <div class="ins-tools"><label>Tournament<select data-league><option value="">Select tournament</option>${leagues.map(n=>`<option ${n===league?"selected":""}>${esc(n)}</option>`).join("")}</select></label>
    <label>Excel file<input data-file type="file" accept=".xlsx"></label><label>Worksheet<select data-sheet></select></label>
    <button class="button button-secondary" data-preview>Preview</button></div>
    <p role="status"></p><div data-list></div><button class="button button-primary" data-save hidden>Import selected</button></div>`);
  const get=k=>dialog.querySelector("[data-"+k+"]");
  const file=get("file"),sheet=get("sheet"),tour=get("league"),list=get("list"),save=get("save"),status=dialog.querySelector('[role="status"]');
  let sheets=[],entries=[],busy=false;
  const reset=()=>{entries=[];list.replaceChildren();save.hidden=true;status.textContent=""};
  const lock=value=>{
    busy=value;
    for(const node of dialog.querySelectorAll("button,input,select")) node.disabled=value;
  };
  dialog.oncancel=e=>{if(busy)e.preventDefault()};
  const close=dialog.onclick;
  dialog.onclick=e=>{if(!busy) close(e)};
  tour.onchange=sheet.onchange=reset;
  file.onchange=async()=>{
    reset();
    sheets=[];
    sheet.replaceChildren();
    if(!file.files.length) return;
    lock(true);
    try {
      status.textContent="Reading workbook…";
      const {default:read}=await import("read-excel-file/browser");
      sheets=await read(file.files[0],{worker:false});
      sheets.forEach((s,i)=>sheet.add(new Option(s.sheet,String(i))));
      status.textContent="Choose a worksheet and preview before importing.";
    } catch(e){status.textContent=e.message}
    finally {lock(false)}
  };
  const parse=async()=>previewSheet(sheets[sheet.value].data,tour.value,await load(),{lanes,matchRosterName});
  get("preview").onclick=async()=>{
    reset();
    if(!tour.value || !sheets.length) {status.textContent="Select a tournament and Excel file.";return}
    lock(true);
    try {
      status.textContent="Checking schedules and rosters…";
      entries=await parse();
      const valid=entries.filter(e=>!e.error).length;
      status.textContent=valid+" ready · "+(entries.length-valid)+" skipped";
      list.innerHTML=entries.map(({label,match:m,error},i)=>{
        if(error) return `<p class="bulk-error">${esc(label)} · ${esc(error)}</p>`;
        return `<div><label><input type="checkbox" checked value="${i}"> ${esc(label)} · ${esc(m.teamA)} ${m.games.length?m.scoreA+" – "+m.scoreB:"vs"} ${esc(m.teamB)} · ${m.format}</label>
        <small>${esc(m.phase)} · ${esc(m.stage)} · ${m.dateISO} ${m.time} WIB · ${m.finished?"Completed":m.games.length?"In progress":"Scheduled"}</small>
        ${m.games.length?`<details><summary>Review games</summary>${m.games.map(g=>`<p>Game ${g.gameNumber} · ${esc(g.winner)} wins · ${esc(g.duration)}</p>`+
          ["A","B"].map(s=>`<p>${esc(m["team"+s])} · ${g.blueSide===s?"Blue":"Red"} · ${esc(g["players"+s].map(p=>p.player+" ("+p.hero+") "+p.kills+"/"+p.deaths+"/"+p.assists).join(" · "))}</p>`).join("")).join("")}</details>`:""}</div>`;
      }).join("");
      save.hidden=!valid;
    } catch(e){status.textContent=e.message}
    finally {lock(false)}
  };
  save.onclick=async()=>{
    const selected=[...list.querySelectorAll("input:checked")].map(input=>entries[input.value]);
    if(!selected.length || busy || !adapter.canWrite) return;
    lock(true);
    let saved=0;
    try {
      const fresh=await parse();
      for(const entry of selected) {
        if(!fresh.some(e=>e.label===entry.label && !e.error && JSON.stringify(e.match)===JSON.stringify(entry.match)))
          failChanged(entry.label);
      }
      for(const entry of selected) {
        status.textContent="Saving "+entry.label+" ("+(saved+1)+"/"+selected.length+")";
        await adapter.insertFixture(entry.match);
        saved++;
      }
      reset();
      status.textContent=saved+" matches saved.";
    } catch(e){
      reset();
      status.textContent=saved+" saved. Import stopped. "+e.message+" Preview again before retrying.";
    } finally {
      if(saved) await refresh(saved+" matches imported.");
      lock(false);
    }
  };
}

function failChanged(label) {
  throw new Error(label+" changed since preview.");
}
