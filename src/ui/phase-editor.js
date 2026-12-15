import { formats, isTable, isKnockout, isRelay, phasesFor, entryFor, phaseError } from "./tournament-phases.js";

function phaseRow(phase, escape) {
  return `<div class="phase-row">
    <label>Phase<input name="phaseName" maxlength="48" required placeholder="Phase name" value="${escape(phase.name)}"></label>
    <label>Format<select name="phaseFormat">${Object.entries(formats).map(([value, label]) =>
      `<option value="${value}" ${phase.format === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    <label>Teams<input name="phaseSize" type="number" min="1" placeholder="Auto" value="${escape(phase.size || "")}"></label>
    <label class="checkbox-field" ${isKnockout(phase) ? "" : "hidden"}><input type="checkbox" name="thirdPlace" ${phase.thirdPlace ? "checked" : ""}> Third place</label>
    <label class="checkbox-field" ${isTable(phase) ? "" : "hidden"}><input type="checkbox" name="combined" ${phase.combined ? "checked" : ""}> Regional standings</label>
    <div class="phase-actions"><button type="button" data-phase-action="up" aria-label="Move phase earlier">↑</button>
    <button type="button" data-phase-action="down" aria-label="Move phase later">↓</button>
    <button type="button" data-phase-action="remove" aria-label="Remove phase">×</button></div>
  </div>`;
}

export function phaseEditor(config, escape) {
  return `<fieldset class="phase-editor"><legend>Tournament format</legend>
    <div class="phase-rows">${phasesFor(config).map(p => phaseRow(p, escape)).join("")}</div>
    <button type="button" class="button button-secondary" data-phase-action="add">+ Add phase</button>
    <small>Order phases by start. Teams is the expected field size. Save before assigning participants.</small>
  </fieldset>`;
}

export function bindPhaseEditor(editor, escape) {
  editor.addEventListener("click", event => {
    const action = event.target.dataset.phaseAction;
    if (!action) return;
    const rows = editor.querySelector(".phase-rows");
    const row = event.target.closest(".phase-row");
    if (action === "add") {
      rows.insertAdjacentHTML("beforeend", phaseRow({ name: "", format: "single-elimination" }, escape));
      rows.lastElementChild.querySelector("input").focus();
    }
    if (action === "remove" && rows.childElementCount > 1) row.remove();
    if (action === "up" && row.previousElementSibling) row.previousElementSibling.before(row);
    if (action === "down" && row.nextElementSibling) row.nextElementSibling.after(row);
    editor.dataset.changed = "true";
  });
  editor.addEventListener("change", ({target}) => {
    if (target.name !== "phaseFormat") return;
    const row = target.closest(".phase-row");
    const phase = { format: target.value };
    row.querySelector("[name=thirdPlace]").parentElement.hidden = !isKnockout(phase);
    row.querySelector("[name=combined]").parentElement.hidden = !isTable(phase);
  });
}

export function readPhaseEditor(form, config, matches, notify) {
  const phases = Array.from(form.querySelectorAll(".phase-row"), row => {
    const field = name => row.querySelector(`[name="${name}"]`);
    const phase = { name: field("phaseName").value.trim(), format: field("phaseFormat").value };
    if (field("phaseSize").value) phase.size = Number(field("phaseSize").value);
    if (isKnockout(phase) && field("thirdPlace").checked) phase.thirdPlace = true;
    if (isTable(phase) && field("combined").checked) phase.combined = true;
    return phase;
  });
  const error = phaseError(phases, config, matches);
  if (error) { notify(error); return null; }
  const playoff = phases.find(p => p.name === "Playoffs");
  return { phases, playoffsEnabled: !!playoff, bracketFormat: playoff?.format === "single-elimination" ? "single-elimination" : "double-elimination" };
}

export function participantFields(config, participant, escape) {
  const phases = phasesFor(config);
  const entry = entryFor(config, participant);
  const tables = phases.filter(isTable);
  return `<label>Entry phase<select name="entryPhase">${phases.map(p =>
    `<option ${entry === p.name ? "selected" : ""}>${escape(p.name)}</option>`).join("")}</select></label>
    ${tables.map(p => `<label data-group-phase="${escape(p.name)}">${tables.length > 1 ? escape(p.name) + " · " : ""}Group<input name="phaseGroup" maxlength="24" placeholder="A" value="${escape(participant.groups?.[p.name] || "")}"></label>`).join("")}
    ${phases.some(p => p.combined || isRelay(p)) ? `<label>Region<input name="region" maxlength="40" placeholder="Region or country" value="${escape(participant.region)}"></label>` : ""}`;
}

export function syncParticipantGroups(select) {
  const names = Array.from(select.options, option => option.value);
  select.form.querySelectorAll("[data-group-phase]").forEach(label => {
    label.hidden = names.indexOf(label.dataset.groupPhase) < select.selectedIndex;
  });
}
