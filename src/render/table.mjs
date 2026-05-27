export function renderTable(matrix) {
  const quarters = matrix.quarters;
  const headerCells = ["Ecosystem", ...quarters.map((q) =>
    q === matrix.current_quarter ? `${q}*` : q,
  )];
  const rows = matrix.ecosystems.map((e) => [
    e.label,
    ...quarters.map((q) => cellText(e.quarters[q])),
  ]);
  const totals = ["Total", ...quarters.map((q) =>
    matrix.ecosystems.reduce((sum, e) => sum + numericOrZero(e.quarters[q]?.count), 0),
  )];

  const widths = headerCells.map((h, i) => {
    return Math.max(h.length, ...rows.map((r) => String(r[i]).length), String(totals[i]).length);
  });

  const renderRow = (row) => row.map((c, i) => String(c).padStart(widths[i], " ")).join(" | ");
  const sep = widths.map((w) => "-".repeat(w + 2)).join("+");

  const lines = [
    renderRow(headerCells),
    sep,
    ...rows.map(renderRow),
    sep,
    renderRow(totals),
  ];
  if (quarters.includes(matrix.current_quarter)) {
    lines.push("");
    lines.push("* current quarter, partial data");
  }
  return lines.join("\n") + "\n";
}

function cellText(cell) {
  if (!cell) return "-";
  if (cell.errored) return "err";
  return String(cell.count ?? 0);
}

function numericOrZero(n) {
  return typeof n === "number" ? n : 0;
}
