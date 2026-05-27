export async function mapWithConcurrency(items, concurrency, fn, { captureErrors = false } = {}) {
  const results = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (true) {
      const i = cursor++;
      if (i >= items.length) return;
      try {
        const value = await fn(items[i], i);
        results[i] = captureErrors ? { value } : value;
      } catch (err) {
        if (captureErrors) results[i] = { error: err };
        else throw err;
      }
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}
