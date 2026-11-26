import test from "node:test";
import assert from "node:assert/strict";
import {
  parseLocalDateTime,
  validateTicketSalesWindows,
} from "../lib/events/schedule-validation.mjs";

test("parseLocalDateTime accepts a valid local date and time", () => {
  const parsed = parseLocalDateTime("2027-02-28T18:30");
  assert.ok(parsed instanceof Date);
  assert.equal(parsed.getFullYear(), 2027);
  assert.equal(parsed.getMonth(), 1);
  assert.equal(parsed.getDate(), 28);
  assert.equal(parsed.getHours(), 18);
  assert.equal(parsed.getMinutes(), 30);
});

test("parseLocalDateTime accepts leap days and rejects impossible dates", () => {
  assert.ok(parseLocalDateTime("2028-02-29T09:00") instanceof Date);
  assert.equal(parseLocalDateTime("2027-02-29T09:00"), null);
  assert.equal(parseLocalDateTime("2027-02-31T09:00"), null);
});

test("parseLocalDateTime rejects malformed and out-of-range times", () => {
  assert.equal(parseLocalDateTime("2027-05-10T24:00"), null);
  assert.equal(parseLocalDateTime("2027-05-10T12:60"), null);
  assert.equal(parseLocalDateTime("2027-05-10"), null);
  assert.equal(parseLocalDateTime(null), null);
});

test("ticket sales may open and close before the event", () => {
  const eventDate = parseLocalDateTime("2027-06-20T20:00");
  const result = validateTicketSalesWindows(eventDate, [{
    salesStart: parseLocalDateTime("2027-06-01T09:00"),
    salesEnd: parseLocalDateTime("2027-06-20T19:00"),
  }]);
  assert.deepEqual(result, { valid: true });
});

test("ticket sales cannot start after the event begins", () => {
  const eventDate = parseLocalDateTime("2027-06-20T20:00");
  const result = validateTicketSalesWindows(eventDate, [{
    salesStart: parseLocalDateTime("2027-06-20T20:01"),
    salesEnd: null,
  }]);
  assert.equal(result.valid, false);
  assert.match(result.error, /début des ventes/);
});

test("ticket sales cannot end after the event begins", () => {
  const eventDate = parseLocalDateTime("2027-06-20T20:00");
  const result = validateTicketSalesWindows(eventDate, [{
    salesStart: null,
    salesEnd: parseLocalDateTime("2027-06-20T20:30"),
  }]);
  assert.equal(result.valid, false);
  assert.match(result.error, /fin des ventes/);
});

test("ticket sales start must precede their end", () => {
  const eventDate = parseLocalDateTime("2027-06-20T20:00");
  const result = validateTicketSalesWindows(eventDate, [{
    salesStart: parseLocalDateTime("2027-06-20T18:00"),
    salesEnd: parseLocalDateTime("2027-06-20T17:00"),
  }]);
  assert.equal(result.valid, false);
  assert.match(result.error, /période de vente/);
});
