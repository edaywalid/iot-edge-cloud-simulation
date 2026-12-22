"""Application logic shared by edge and cloud, so the decision is identical wherever it runs."""
import json

FIELDS = ("temperature", "humidity", "light")


def _is_number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def parse(payload, bounds):
    """Return the measurement as a dict, or None if it is malformed or physically impossible."""
    try:
        m = json.loads(payload)
    except ValueError:
        return None
    if not isinstance(m, dict) or not _is_number(m.get("timestamp")):
        return None
    if not all(isinstance(m.get(k), str) and m[k] for k in ("device_id", "message_id")):
        return None
    for field in FIELDS:
        if field == "light" and field not in m:   # light is optional
            continue
        low, high = bounds[field]
        # NaN fails this comparison too, so it is rejected.
        if not _is_number(m.get(field)) or not low <= m[field] <= high:
            return None
    return m


def detect(m, rule):
    """Return the list of events in one measurement (empty list = normal)."""
    events = []
    if m["temperature"] > rule["temperature_max"]:
        events.append("HIGH_TEMPERATURE")
    if m["humidity"] > rule["humidity_max"]:
        events.append("HIGH_HUMIDITY")
    return events


class RedundancyFilter:
    """Hybrid mode: decide which measurements are worth sending to the cloud."""

    def __init__(self, cfg):
        self.cfg = cfg
        self.last = {}   # device_id -> last forwarded measurement

    def keep(self, m, events):
        last = self.last.get(m["device_id"])
        wanted = (
            bool(events)
            or last is None
            or abs(m["temperature"] - last["temperature"]) >= self.cfg["temperature_deadband"]
            or abs(m["humidity"] - last["humidity"]) >= self.cfg["humidity_deadband"]
            # Half a period of tolerance: timestamps jitter around whole seconds.
            or m["timestamp"] - last["timestamp"] >= self.cfg["heartbeat_s"] - 0.5
        )
        if wanted:
            self.last[m["device_id"]] = m
        return wanted
