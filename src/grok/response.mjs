export function extractStructured(data) {
  const text = findOutputText(data);
  if (text === undefined) throw new Error("no output_text in Grok response");
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error(`Grok returned invalid JSON: ${err.message}`);
  }
}

export function extractCitations(data) {
  if (Array.isArray(data.citations) && data.citations.length > 0) {
    return [...new Set(data.citations)];
  }
  const urls = [];
  for (const out of data.output ?? []) {
    if (out.type === "message") {
      for (const block of out.content ?? []) {
        for (const ann of block.annotations ?? []) {
          if (ann.type === "url_citation" && typeof ann.url === "string") urls.push(ann.url);
        }
      }
    }
    for (const ann of out.annotations ?? []) {
      if (ann.type === "url_citation" && typeof ann.url === "string") urls.push(ann.url);
    }
  }
  return [...new Set(urls)];
}

function findOutputText(data) {
  for (const out of data.output ?? []) {
    if (out.type === "message") {
      for (const block of out.content ?? []) {
        if (block.type === "output_text" && typeof block.text === "string") return block.text;
      }
    }
    if (out.type === "output_text" && typeof out.text === "string") return out.text;
  }
  if (typeof data.output_text === "string") return data.output_text;
  return undefined;
}
