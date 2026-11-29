// Final Four pairings: the legacy East-South / West-Midwest wiring for fields without overall ranks (Seasons 1-5),
// the real committee rule (No. 1 overall vs No. 4, No. 2 vs No. 3) for fields whose 1 seeds carry `overall`.
import test from "node:test";
import assert from "node:assert/strict";
import { readJSON } from "./util.mjs";
import { semiPairs, LEGACY_SEMIS } from "../js/league/tournament.js";
import { validateField, suggestField } from "../js/league/field.js";
import { chalkPicks, gamesFor } from "../js/league/challenge.js";

const s5 = (await readJSON("data/official-fields.json"))["season-5"].field;
const ranked = (order) => s5.map((f) => (f.seed === 1 && !f.ff ? { ...f, overall: order.indexOf(f.region) + 1 } : { ...f }));
const oneOf = (field, region) => field.find((f) => f.region === region && f.seed === 1 && !f.ff).team;
const semis = (field) => { const picks = chalkPicks(field, () => 0); const g = new Map(gamesFor(field, picks).map((x) => [x.id, x])); return [g.get(5874), g.get(5875)]; };

test("a field without overall ranks keeps the legacy pairing (Seasons 1-5 replay unchanged)", () => {
  assert.deepEqual(semiPairs(s5), LEGACY_SEMIS);
  const [a, b] = semis(s5);
  assert.deepEqual([a.a, a.b], [oneOf(s5, "East"), oneOf(s5, "South")]);
  assert.deepEqual([b.a, b.b], [oneOf(s5, "West"), oneOf(s5, "Midwest")]);
});

test("ranked 1 seeds: No. 1 overall's region plays No. 4's, No. 2's plays No. 3's", () => {
  const f = ranked(["South", "East", "Midwest", "West"]);          // overall 1 South, 2 East, 3 Midwest, 4 West
  assert.deepEqual(semiPairs(f), [["South", "West"], ["East", "Midwest"]]);
  const [a, b] = semis(f);
  assert.deepEqual([a.a, a.b], [oneOf(f, "South"), oneOf(f, "West")]);
  assert.deepEqual([b.a, b.b], [oneOf(f, "East"), oneOf(f, "Midwest")]);
  // the title game is the winner of 5874 against the winner of 5875
  const picks = chalkPicks(f, () => 0), title = gamesFor(f, picks).find((g) => g.id === 5876);
  assert.deepEqual([title.a, title.b].sort(), [picks[5874], picks[5875]].sort());
});

test("incomplete or broken ranks fall back to the legacy pairing and fail validation", () => {
  const conf = new Map(s5.map((f) => [f.team, 0]));
  const partial = s5.map((f) => (f.seed === 1 && f.region === "East" && !f.ff ? { ...f, overall: 1 } : f));
  assert.deepEqual(semiPairs(partial), LEGACY_SEMIS);
  const asPicks = (field) => field.map((f) => ({ group: "Field", ...f }));
  assert.ok(validateField(asPicks(partial), conf).errors.some((e) => /overall ranks/.test(e)));
  assert.ok(!validateField(asPicks(ranked(["East", "South", "West", "Midwest"])), conf).errors.some((e) => /overall ranks/.test(e)));
  const onTwoSeed = ranked(["East", "South", "West", "Midwest"]).map((f) => (f.seed === 2 && f.region === "East" ? { ...f, overall: 4 } : f));
  assert.ok(validateField(asPicks(onTwoSeed), conf).errors.some((e) => /overall ranks/.test(e)));
});

test("the field suggester ranks its four 1 seeds in S-curve order", () => {
  const rows = s5.map((f, i) => ({ team: f.team, conf: "C" + (i % 31), score: 100 - i, seedScore: 100 - i, rating: 0 }));
  const picks = suggestField(rows, 37).filter((p) => p.group === "Field");
  const ones = picks.filter((p) => p.seed === 1 && !p.ff).sort((a, b) => a.overall - b.overall);
  assert.deepEqual(ones.map((p) => p.overall), [1, 2, 3, 4]);
  assert.equal(picks.filter((p) => p.overall).length, 4);
  assert.equal(new Set(semiPairs(picks).flat()).size, 4);
});
