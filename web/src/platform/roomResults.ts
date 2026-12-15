export type RoomReport = {
  people: { number: number; isu?: string; demoIsu?: string; ticket?: number }[];
  rounds: {
    round: number;
    prompt: string;
    options: string[];
    correct: number;
    answers: (number | null)[];
  }[];
};

// Excel opens UTF-8 CSV on Russian locales with a BOM and semicolons.
// Treat text supplied by an author as text, including formulas and multiline input.
function cell(value: string | number) {
  const clean = String(value).replace(/[\u0000-\u001f\u007f]/g, " ");
  const text = /^[\s\uFEFF]*[=+\-@＝＋－＠]/.test(clean) ? "'" + clean : clean;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function resultsCSV(report: RoomReport) {
  const rows = [
    [
      "Участник",
      "Номер ИСУ",
      "Номер личного кода",
      "Раунд",
      "Вопрос",
      "Вариант",
      "Ответ",
      "Правильный ответ",
      "Результат",
      "Источник номера",
    ]
      .map(cell)
      .join(";"),
  ];
  for (const round of report.rounds) {
    for (const [index, answer] of round.answers.entries()) {
      const member = report.people[index];
      rows.push(
        [
          member.number,
          member.isu ?? member.demoIsu ?? "",
          member.ticket ?? "",
          round.round,
          round.prompt,
          answer === null ? "" : String.fromCharCode(65 + answer),
          answer === null ? "" : round.options[answer],
          round.options[round.correct],
          answer === null
            ? "Нет ответа"
            : answer === round.correct
              ? "Верно"
              : "Неверно",
          member.isu ? "ITMO ID" : member.demoIsu ? "Демо" : "Гость",
        ]
          .map(cell)
          .join(";"),
      );
    }
  }
  return "\uFEFF" + rows.join("\r\n") + "\r\n";
}
