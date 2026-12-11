// "latency" combo strategy: stay on the current member until its time-to-first-token
// crosses the combo threshold, then move to a member that is clearly faster.
// Measurements are in memory and expire, so a member that was busy earlier is
// measured again later instead of being written off.

export const DEFAULT_LATENCY_THRESHOLD_MS = 5000;
const TTL_MS = 5 * 60 * 1000;
const SAMPLES = 3;
// A candidate must be at least 20% faster: switching can cost a warm prompt cache.
const SWITCH_RATIO = 0.8;
const PROBE_COOLDOWN_MS = 2 * 60 * 1000;
const MAX_PROBE_COOLDOWN_MS = 30 * 60 * 1000;
// Longer than the combo first-token peek deadline (45s), so a hung probe frees the slot.
const PASSIVE_PROBE_TIMEOUT_MS = 60 * 1000;

const ttft = new Map();   // model -> { samples: number[], at }, from real requests
const pings = new Map();  // model -> { ms, at }, from active probes (Infinity = failed)
const combos = new Map(); // comboName -> { current, probeAt, probing, probeMisses, skipNext, passiveProbe, passiveProbeAt }

const fresh = (map, model, now) => {
  const entry = map.get(model);
  return entry && now - entry.at < TTL_MS ? entry : null;
};

// Lower median of the last samples: one slow outlier does not count as "slow".
function measuredMs(model, now) {
  const entry = fresh(ttft, model, now);
  if (!entry) return null;
  const sorted = [...entry.samples].sort((a, b) => a - b);
  return sorted[(sorted.length - 1) >> 1];
}

const toFront = (models, model) => [model, ...models.filter((m) => m !== model)];

const probeWaitMs = (state) => (
  state.probeAt == null
    ? 0
    : Math.min(PROBE_COOLDOWN_MS * (2 ** Math.max(0, (state.probeMisses || 0) - 1)), MAX_PROBE_COOLDOWN_MS)
);

export function recordLatency(model, ms, now = Date.now(), comboName) {
  if (!Number.isFinite(ms) || ms < 0) return;
  if (comboName) {
    const state = combos.get(comboName);
    if (state?.passiveProbe === model) state.passiveProbe = null;
    if (state?.skipNext === model) {
      state.skipNext = null;
      return;
    }
  }
  const prev = fresh(ttft, model, now)?.samples || [];
  ttft.set(model, { samples: [...prev, ms].slice(-SAMPLES), at: now });
}

function probeAll(state, models, probe, now) {
  state.probing = true;
  state.probeAt = now;
  const save = (m, ms) => pings.set(m, { ms, at: now });
  return Promise.all(models.map((m) => Promise.resolve()
    .then(() => probe(m))
    .then((r) => save(m, r?.ok && Number.isFinite(r.latencyMs) ? r.latencyMs : Infinity), () => save(m, Infinity))
  )).finally(() => {
    state.probing = false;
    state.probeMisses = (state.probeMisses || 0) + 1;
  });
}

/**
 * Order combo members for the "latency" strategy. The first entry is the member to
 * try; the rest keep their configured order as error fallback.
 * @param {string} comboName
 * @param {string[]} models
 * @param {Object} [opts]
 * @param {number} [opts.thresholdMs] - TTFT above which the current member counts as slow
 * @param {"passive"|"active"} [opts.mode="passive"] - passive probes with real requests, active pings in background
 * @param {Function|null} [opts.probe] - active mode: (model) => Promise<{ ok, latencyMs }>
 * @param {number} [opts.now]
 */
export function orderByLatency(comboName, models, { thresholdMs, mode = "passive", probe = null, now = Date.now() } = {}) {
  if (!Array.isArray(models) || models.length <= 1) return models;
  const limit = Number(thresholdMs) > 0 ? Number(thresholdMs) : DEFAULT_LATENCY_THRESHOLD_MS;
  const key = comboName || "__default__";
  const state = combos.get(key) || {};
  combos.set(key, state);

  const prev = models.includes(state.current) ? state.current : models[0];
  let current = prev;
  const currentMs = measuredMs(current, now);
  if (currentMs !== null && currentMs > limit) {
    const others = models.filter((m) => m !== current);
    if (mode === "active") {
      const pingMs = (m) => fresh(pings, m, now)?.ms ?? null;
      const best = others.filter((m) => Number.isFinite(pingMs(m))).sort((a, b) => pingMs(a) - pingMs(b))[0];
      const currentPing = pingMs(current);
      if (best && currentPing !== null && pingMs(best) <= currentPing * SWITCH_RATIO) {
        current = best;
      } else if (typeof probe === "function" && !state.probing && (state.probeAt == null || now - state.probeAt >= probeWaitMs(state))) {
        // Results apply to later requests; this one is not held up by the pings.
        probeAll(state, models, probe, now);
      }
    } else {
      // A member with no fresh number gets this real request as its measurement;
      // the current member stays the same until the numbers say otherwise.
      // Only one probe per combo at a time; requests arriving meanwhile stay on current.
      const unmeasured = others.find((m) => measuredMs(m, now) === null);
      if (unmeasured) {
        if (!state.passiveProbe || now - state.passiveProbeAt >= PASSIVE_PROBE_TIMEOUT_MS) {
          state.passiveProbe = unmeasured;
          state.passiveProbeAt = now;
          return toFront(models, unmeasured);
        }
      } else {
        const best = others.sort((a, b) => measuredMs(a, now) - measuredMs(b, now))[0];
        if (measuredMs(best, now) <= currentMs * SWITCH_RATIO) current = best;
      }
    }
  } else {
    state.probeMisses = 0;
  }
  if (current !== prev) {
    state.skipNext = current;
    state.probeMisses = 0;
  }
  state.current = current;
  return toFront(models, current);
}

export function resetLatencyState() {
  ttft.clear();
  pings.clear();
  combos.clear();
}
