export function renderMarkdown(matrix) {
  const lines = [];
  const first = matrix.quarters[0];
  const last = matrix.quarters[matrix.quarters.length - 1];
  lines.push(`# Builder Program Mention Saturation: ${first} to ${last}`);
  lines.push("");
  lines.push(`Generated: ${matrix.generated_at}`);
  lines.push(`Quarters: ${matrix.quarters.join(", ")}${matrix.current_quarter ? ` (current: ${matrix.current_quarter}, partial)` : ""}`);
  lines.push("Signal: exact program name OR program URL/subdomain");
  lines.push(`Sources consumed this run: ${matrix.num_sources_used_total ?? "n/a"}`);
  lines.push("");
  lines.push("## Counts");
  lines.push("");
  lines.push(`| Ecosystem | ${matrix.quarters.map((q) => q === matrix.current_quarter ? `${q} (partial)` : q).join(" | ")} |`);
  lines.push(`|${"---|".repeat(matrix.quarters.length + 1)}`);
  for (const e of matrix.ecosystems) {
    const cells = matrix.quarters.map((q) => cellText(e.quarters[q]));
    lines.push(`| ${e.label} | ${cells.join(" | ")} |`);
  }
  lines.push("");
  lines.push("## Evidence");
  lines.push("");
  for (const e of matrix.ecosystems) {
    lines.push(`### ${e.label}: ${e.program.name}`);
    lines.push("");
    for (const q of matrix.quarters) {
      const cell = e.quarters[q];
      if (!cell) continue;
      const verified = cell.verified ?? [];
      const rejected = cell.rejected ?? [];
      if (verified.length === 0 && rejected.length === 0) continue;
      if (verified.length > 0) {
        lines.push(`#### ${q} (${verified.length} verified)`);
        lines.push("");
        for (const v of verified) {
          lines.push(`- ${v.url} (matched on ${v.match_reason}): "${truncate(v.excerpt)}"`);
        }
        lines.push("");
      }
      if (rejected.length > 0) {
        lines.push(`#### ${q} (rejected, ${rejected.length})`);
        lines.push("");
        for (const r of rejected) {
          lines.push(`- ${r.url} (rejected): "${truncate(r.reason ?? r.excerpt)}"`);
        }
        lines.push("");
      }
    }
  }
  return lines.join("\n");
}

function cellText(cell) {
  if (!cell) return "-";
  if (cell.errored) return "err";
  return String(cell.count ?? 0);
}

function truncate(s, max = 200) {
  if (typeof s !== "string") return "";
  return s.length > max ? s.slice(0, max - 1) + "..." : s;
}
