import test from "node:test";
import assert from "node:assert/strict";
import { calendarEvents, calendarView, readCalendar, calendarFields } from "../src/ui/calendar.js";

test("optional tournament period works before any matches are added",()=>{
  const read = (start="", end="", source="") => readCalendar({elements:{
    startDate:{value:start},endDate:{value:end},calendarSource:{value:source}
  }},()=>{});
  assert.equal(read(),null);
  assert.equal(read("2026-01-01"),false);
  assert.equal(read("2026-01-02","2026-01-01"),false);
  const calendar = read("2026-01-01","2026-01-01");
  assert.match(calendarFields(calendar,String),/value="2026-01-01"/);
  const events = calendarEvents({Cup:{rawData:{calendar}}},[]);
  assert.match(calendarView(events,"Cup",String),/Dates set in Tournaments/);
});

test("calendar shows the full tournament period but enables only recorded days",()=>{
  const calendar={start:"2026-12-26",end:"2027-01-10",source:"https://liquipedia.net/honorofkings/Test"};
  const settings={Cup:{rawData:{calendar}},Empty:{}};
  const matches=["17:00","13:30"].map(entryTime=>({league:"Cup",dateISO:"2027-01-01",entryTime}));
  const events=calendarEvents(settings,matches);
  assert.equal(events[0].days.get("2027-01-01")[0].entryTime,"13:30");
  const html=calendarView(events,"Cup",String);
  assert.match(html,/December 2026/);
  assert.match(html,/January 2027/);
  assert.match(html,/data-day="2027-01-01"/);
  assert.equal(html.match(/data-day=/g).length,1);
  assert.doesNotMatch(html,/Empty/);
  assert.match(calendarView(events,"all",String),/Dates TBD/);
});

test("calendar falls back to HOKDB dates without a Liquipedia period",()=>{
  const events=calendarEvents({Cup:{}},[{league:"Cup",dateISO:"2024-02-29"}]);
  assert.equal(events[0].start,"2024-02-29");
  assert.equal(events[0].end,"2024-02-29");
  assert.match(calendarView(events,"all",String),/29 Feb 2024/);
});
