import { test } from "node:test";
import assert from "node:assert/strict";
import { resultsCSV } from "../src/platform/roomResults";

test("report quotes multiline fields, neutralizes spreadsheet formulas and preserves the roster at close", () => {
  const csv = resultsCSV({
    people: [{ number: 1, isu: "123456", ticket: 2 }, { number: 2 }],
    rounds: [
      {
        round: 1,
        prompt: '=1+1; "слово"\nстрока',
        options: ["\t+1", "-2"],
        correct: 1,
        answers: [0],
      },
      {
        round: 2,
        prompt: "Угол",
        options: ["30°", "60°"],
        correct: 0,
        answers: [null, 0],
      },
      {
        round: 3,
        prompt: "@name",
        options: ["＝2", "текст"],
        correct: 0,
        answers: [0, null],
      },
    ],
  });
  const lines = csv.trim().split("\r\n");
  assert.equal(lines.length, 6);
  assert.equal(
    lines[1],
    '"1";"123456";"2";"1";"\'=1+1; ""слово"" строка";"A";"\' +1";"\'-2";"Неверно";"ITMO ID"',
  );
  assert.match(lines[2], /"Нет ответа";"ITMO ID"$/);
  assert.match(
    lines[3],
    /^"2";"";"";"2";"Угол";"A";"30°";"30°";"Верно";"Гость"$/,
  );
  assert.match(lines[4], /"'@name";"A";"'＝2"/);
});

test("demo numbers appear in the ISU column with an explicit source", () => {
  const rows = resultsCSV({
    people: [
      { number: 1, demoIsu: "900001" },
      { number: 2, isu: "567890" },
      { number: 3, ticket: 1 },
    ],
    rounds: [
      {
        round: 1,
        prompt: "T",
        options: ["a", "b"],
        correct: 1,
        answers: [0, 1, null],
      },
    ],
  })
    .trim()
    .split("\r\n");
  assert.match(rows[1], /^"1";"900001";.*;"Демо"$/);
  assert.match(rows[2], /^"2";"567890";.*;"ITMO ID"$/);
  assert.match(rows[3], /^"3";"";"1";.*;"Гость"$/);
});
