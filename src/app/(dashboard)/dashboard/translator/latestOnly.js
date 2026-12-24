export function createLatestOnly(run, onResult, delayMs) {
  let timer;
  let seq = 0;
  const cancel = () => {
    clearTimeout(timer);
    seq++;
  };
  const now = async (value) => {
    cancel();
    const id = seq;
    try {
      const result = await run(value);
      if (id !== seq) return;
      onResult(result);
      return result;
    } catch { /* a failed run keeps the previous result */ }
  };
  const schedule = (value) => {
    cancel();
    timer = setTimeout(() => now(value), delayMs);
  };
  return { schedule, now, cancel };
}
