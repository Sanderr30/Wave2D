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
    '"1";"123456";"2";"1";"\'=1+1; ""слово"" строка";"A";"\' +1";"\'-2";"Неверно"',
  );
  assert.match(lines[2], /"Нет ответа"$/);
  assert.match(lines[3], /^"2";"";"";"2";"Угол";"A";"30°";"30°";"Верно"$/);
  assert.match(lines[4], /"'@name";"A";"'＝2"/);
});
