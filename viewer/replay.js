// Data side of the viewer: answers "what was the state at time t?". No drawing, no page access.

// Columns of a message row, as written by view.py.
export const DEV = 0, SEQ = 1, GEN = 2, ENTER = 3, LEAVE = 4, ARRIVE = 5, DECIDED = 6, BYTES = 7, FATE = 8;
export const LOST = 1;
export const CALM = 0, UNSEEN = 1, RAISED = 2;   // state of a zone

// Number of values <= t in a sorted array.
export function countUpTo(sorted, t) {
  let low = 0, high = sorted.length;
  while (low < high) { const mid = (low + high) >> 1; if (sorted[mid] <= t) low = mid + 1; else high = mid; }
  return low;
}

export const linkDown = (scenario, t) => !!scenario.outage_s && t >= scenario.outage_s[0] && t < scenario.outage_s[1];

export class Replay {
  constructor(data, arch) {
    const { rows, incidents } = data.archs[arch];
    this.scenario = data.scenario;
    this.devices = data.scenario.devices;
    this.duration = data.duration;
    this.end = data.end;
    this.rows = rows;
    this.incidents = incidents;   // [device, start, end or null, decided or null, type]
    const sorted = column => rows.filter(r => r[column] !== null).sort((a, b) => a[column] - b[column]);
    const times = (list, column) => list.map(r => r[column]);
    this.byGen = sorted(GEN); this.genTimes = times(this.byGen, GEN);
    this.byDecision = sorted(DECIDED); this.decisionTimes = times(this.byDecision, DECIDED);
    this.byLeave = sorted(LEAVE); this.leaveTimes = times(this.byLeave, LEAVE);
    this.enterTimes = times(sorted(ENTER), ENTER);
    this.arriveTimes = times(sorted(ARRIVE), ARRIVE);
    this.bytes = [0];
    for (const r of this.byLeave) this.bytes.push(this.bytes.at(-1) + r[BYTES]);
    // Messages that report a problem, drawn differently.
    this.alarms = new Set();
    const byDevice = Map.groupBy(incidents, i => i[0]);
    for (const r of rows) if (byDevice.get(r[DEV])?.some(i => i[1] <= r[GEN] && (i[2] === null || r[GEN] < i[2]))) this.alarms.add(r);
    this.byMessage = new Map(rows.map(r => [r[DEV] * 1000 + r[SEQ], r]));
  }

  message(device, seq) { return this.byMessage.get(device * 1000 + seq); }

  zoneStates(t) {
    const states = new Uint8Array(this.devices);
    for (const [device, start, end, decided] of this.incidents)
      if (start <= t && (end === null || t < end)) states[device] = decided !== null && decided <= t ? RAISED : UNSEEN;
    return states;
  }

  stats(t) {
    const decided = countUpTo(this.decisionTimes, t), recent = [];
    for (let i = decided - 1; i >= 0 && this.decisionTimes[i] > t - 2; i--)
      recent.push(this.byDecision[i][DECIDED] - this.byDecision[i][GEN]);
    recent.sort((a, b) => a - b);
    const left = countUpTo(this.leaveTimes, t), states = this.zoneStates(t);
    return {
      latency: recent.length ? recent[recent.length >> 1] : null,   // median of the last 2 s
      silent: decided ? t - this.decisionTimes[decided - 1] : null,
      waiting: countUpTo(this.enterTimes, t) - left,
      sent: this.bytes[left] - this.bytes[countUpTo(this.leaveTimes, 0)],
      stored: countUpTo(this.arriveTimes, t),
      received: countUpTo(this.genTimes, t),
      unseen: states.reduce((n, s) => n + (s === UNSEEN), 0),
      raised: states.reduce((n, s) => n + (s === RAISED), 0),
    };
  }

  // Merged periods in which at least one zone needed action and nobody knew.
  unseenPeriods(minimum = 0.1) {
    const periods = [];
    const list = this.incidents.map(([, start, end, decided]) => [start, Math.min(end ?? this.duration, decided ?? Infinity)])
      .filter(([a, b]) => b - a >= minimum && b > 0).sort((a, b) => a[0] - b[0]);
    for (const [a, b] of list) {
      const last = periods.at(-1);
      if (last && a <= last[1]) last[1] = Math.max(last[1], b); else periods.push([Math.max(0, a), b]);
    }
    return periods;
  }

  // Result of the measured window (messages and incidents that started from t=0).
  summary() {
    const window = this.rows.filter(r => r[GEN] !== null && r[SEQ] >= this.firstSeq);
    const incidents = this.incidents.filter(i => i[1] >= 0);
    const waits = incidents.filter(i => i[3] !== null).map(i => i[3] - i[1]);
    return {
      incidents: incidents.length,
      inTime: incidents.filter(i => i[3] !== null && (i[2] === null || i[3] < i[2])).length,
      never: incidents.length - waits.length,
      longestWait: waits.length ? Math.max(...waits) : null,
      delivered: 100 * window.filter(r => r[DECIDED] !== null).length / window.length,
      sent: this.stats(this.duration).sent,
    };
  }

  // Sequence number of the first measured message: the warm-up lasts one message per second.
  get firstSeq() { return this.rows.reduce((max, r) => Math.max(max, r[SEQ]), 0) + 1 - this.duration; }
}
