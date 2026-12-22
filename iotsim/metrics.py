"""Turn the traces of one run into messages.csv (one row per message) and one metrics row.

Population: messages generated in the measured window, 0 <= t < duration. Warm-up is excluded.
A message counts as processed if its decision was taken before duration + grace.
Duplicates are counted apart and never increase delivery or throughput.
"""
import statistics

from .common import read_csv, write_csv
from .rule import detect

MESSAGE_HEADER = ["message_id", "in_window", "generated_s", "edge_received_s", "network_arrived_s",
                  "cloud_received_s", "decided_s", "latency_ms", "wan_bytes", "true_events",
                  "detected_events", "fate"]


def percentile(values, q):
    """Nearest-rank percentile of a sorted list."""
    return values[min(len(values) - 1, int(q * len(values)))] if values else None


def mean(values):
    return statistics.fmean(values) if values else None


def analyse(run, out, t0, resources):
    arch, scenario = run["arch"], run["scenario"]
    duration = run["timing"]["duration_s"]
    deadline = duration + run["timing"]["grace_s"]
    workload = read_csv(run["workload"])
    devices = {r["message_id"]: r for r in read_csv(out / "trace_devices.csv")}
    edge_rows = read_csv(out / "trace_edge.csv")
    net_rows = read_csv(out / "trace_network.csv")
    cloud_rows = read_csv(out / "trace_cloud.csv")

    def rel(value):
        return float(value) - t0 if value else None

    edge = {r["message_id"]: r for r in edge_rows if r["action"] not in ("duplicate", "invalid")}
    cloud = {r["message_id"]: r for r in cloud_rows if r["action"] == "stored"}
    net = {}
    for r in net_rows:
        net.setdefault(r["message_id"], []).append(r)
    decider = cloud if arch == "cloud" else edge

    messages = []
    for w in workload:
        mid = w["message_id"]
        e, n, c, d = edge.get(mid), net.get(mid, []), cloud.get(mid), decider.get(mid)
        sent = devices.get(mid)
        generated = rel(sent["generated"]) if sent else None
        decided = rel(d["decided"]) if d else None
        if decided is not None and decided > deadline:
            decided = None
        received = rel(c["received"]) if c else None
        if received is not None and received > deadline:
            received = None
        # Fate: the furthest point the message reached.
        if not sent:
            fate = "not_sent"
        elif received is not None:
            fate = "cloud"
        elif n:
            fate = "lost" if n[-1]["status"] == "lost" else "in_network_queue"
        elif e:
            fate = {"local": "edge", "filtered": "edge_filtered", "dropped": "dropped_by_gateway",
                    "buffered": "in_gateway_buffer"}.get(e["action"], "unaccounted")
        else:
            fate = "unaccounted"
        true_events = detect({k: float(w[k]) for k in ("temperature", "humidity")}, run["rule"])
        messages.append({
            "message_id": mid, "in_window": int(float(w["offset_s"]) >= 0), "generated_s": generated,
            "edge_received_s": rel(e["received"]) if e else None,
            "network_arrived_s": rel(n[0]["arrived"]) if n else None,
            "cloud_received_s": received, "decided_s": decided,
            "latency_ms": (decided - generated) * 1000 if decided is not None else None,
            "wan_bytes": sum(int(r["bytes"]) for r in n),
            "true_events": "|".join(true_events),
            "detected_events": d["events"] if decided is not None else "", "fate": fate,
        })

    def cell(v):
        return "" if v is None else round(v, 6) if isinstance(v, float) else v
    write_csv(out / "messages.csv", MESSAGE_HEADER,
              [[cell(m[h]) for h in MESSAGE_HEADER] for m in messages])

    window = [m for m in messages if m["in_window"]]
    done = [m for m in window if m["decided_s"] is not None]
    latency = sorted(m["latency_ms"] for m in done)
    true_events = [m for m in window if m["true_events"]]
    caught = [m for m in true_events if m["detected_events"] == m["true_events"]]
    in_time = [m for m in messages if m["decided_s"] is not None and 0 <= m["decided_s"] < duration]
    to_cloud = [m for m in window if m["wan_bytes"] or m["fate"] in ("in_gateway_buffer", "dropped_by_gateway")]
    at_cloud = [m for m in to_cloud if m["cloud_received_s"] is not None]
    fates = [m["fate"] for m in window]
    ratio = 100 * len(done) / len(window)

    result = {
        "scenario": run["scenario_id"], "arch": arch, "rep": run["rep"], "seed": run["seed"],
        "generated": len(window), "processed": len(done),
        "latency_mean_ms": mean(latency), "latency_p50_ms": percentile(latency, 0.50),
        "latency_p95_ms": percentile(latency, 0.95), "latency_max_ms": latency[-1] if latency else None,
        "event_latency_mean_ms": mean([m["latency_ms"] for m in caught]),
        "throughput_msg_s": len(in_time) / duration,
        "delivery_ratio_pct": ratio, "loss_ratio_pct": 100 - ratio,
        "lost_on_link": fates.count("lost"),
        "undelivered_backlog": fates.count("in_network_queue") + fates.count("in_gateway_buffer"),
        "duplicates": sum(r["action"] == "duplicate" for r in edge_rows + cloud_rows),
        "events_true": len(true_events), "events_detected": len(caught),
        # Bytes whose transmission finished inside the measured window.
        "wan_bytes": sum(int(r["bytes"]) for r in net_rows if 0 <= rel(r["tx_end"]) < duration),
        "lan_bytes": sum(int(r["bytes"]) for r in devices.values() if 0 <= rel(r["generated"]) < duration),
        "cloud_sent": len(to_cloud), "cloud_received": len(at_cloud),
        "cloud_delivery_ratio_pct": 100 * len(at_cloud) / len(to_cloud) if to_cloud else None,
        "cloud_latency_mean_ms": mean([(m["cloud_received_s"] - m["generated_s"]) * 1000 for m in at_cloud]),
        "decision_recovery_s": None, "cloud_recovery_s": None,
        **resources,
    }

    if "outage_s" in scenario:
        down, up = scenario["outage_s"]
        backlog = [m for m in messages if m["generated_s"] is not None and down <= m["generated_s"] < up]
        # Time after restoration until the last outage message was decided / stored in the cloud.
        for key, field in (("decision_recovery_s", "decided_s"), ("cloud_recovery_s", "cloud_received_s")):
            times = [m[field] for m in backlog if m[field] is not None]
            result[key] = max(0.0, max(times) - up) if times else None

    # Self-checks: is this run a trustworthy measurement?
    late = sorted((float(r["generated"]) - float(r["planned"])) * 1000 for r in devices.values())
    slip = sorted((float(r["delivered"]) - float(r["due"])) * 1000 for r in net_rows if r["delivered"])
    result["check_send_late_p99_ms"] = percentile(late, 0.99)
    result["check_link_late_p99_ms"] = percentile(slip, 0.99)
    problems = []
    if any(f in ("not_sent", "unaccounted") for f in (m["fate"] for m in messages)):
        problems.append("unaccounted messages")
    if percentile(late, 0.99) > 10:
        problems.append("devices sent late")
    if slip and percentile(slip, 0.99) > 10:
        problems.append("network simulator late")
    if any(r["action"] == "invalid" for r in edge_rows + cloud_rows):
        problems.append("valid message rejected")
    if any(m["detected_events"] != m["true_events"] for m in done):
        problems.append("wrong decision")
    result["problems"] = "; ".join(problems)
    return result
