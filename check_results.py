"""Compare finished runs with theory:  python check_results.py [results_dir ...]

Works from messages.csv and cloud.db, independently of the metrics code where possible.
"""
import csv
import json
import math
import sqlite3
import statistics
import sys
from pathlib import Path

failures = 0


def check(label, ok, detail):
    global failures
    failures += not ok
    print(f"  {'ok  ' if ok else 'FAIL'} {label}: {detail}")


def number(text):
    return float(text) if text else None


def load(folder):
    run = json.loads((folder / "run.json").read_text())
    result = json.loads((folder / "metrics.json").read_text())
    with open(folder / "messages.csv", newline="") as f:
        return run, result, list(csv.DictReader(f))


def check_run(folder):
    run, result, rows = load(folder)
    s, arch, timing = run["scenario"], run["arch"], run["timing"]
    print(f"{run['scenario_id']} {arch} rep{run['rep']:02d}")
    window = [r for r in rows if r["in_window"] == "1"]
    check("run self-checks", not result["problems"], result["problems"] or "none")
    check("messages generated", len(window) == s["devices"] * timing["duration_s"], len(window))
    wrong = sum(r["detected_events"] != r["true_events"] for r in window if r["decided_s"])
    check("decisions equal ground truth", wrong == 0, f"{wrong} wrong")

    db = sqlite3.connect(folder / "cloud.db")
    stored = {i for i, in db.execute("SELECT message_id FROM measurements")}
    db.close()
    received = {r["message_id"] for r in rows if r["cloud_received_s"]}
    check("database holds every received message", received <= stored, f"{len(received)} received, {len(stored)} stored")

    latency = statistics.median(float(r["latency_ms"]) for r in window if r["latency_ms"])
    if arch != "cloud":
        check("local decision, untouched by the network", latency < 5 and result["delivery_ratio_pct"] == 100,
              f"median {latency:.2f} ms, {result['delivery_ratio_pct']:.1f}% decided")
    if arch == "edge":
        check("nothing on the WAN", result["wan_bytes"] == 0 and not stored, f"{result['wan_bytes']} bytes")
        return
    sent = [r for r in window if r["wan_bytes"] != "0"]
    transit = [(float(r["cloud_received_s"]) - float(r["network_arrived_s"])) * 1000 for r in sent if r["cloud_received_s"]]
    size = statistics.fmean(int(r["wan_bytes"]) for r in sent)
    fastest = s["delay_ms"] + min(int(r["wan_bytes"]) for r in sent) * 8000 / s["bandwidth_bps"]
    check("no message beats the link", min(transit) >= fastest - 0.1, f"min {min(transit):.2f} ms, theory {fastest:.2f} ms")
    capacity = s["bandwidth_bps"] / 8 * timing["duration_s"]
    # One message may straddle the window edge.
    check("bandwidth respected", result["wan_bytes"] <= capacity + 400, f"{result['wan_bytes']} of {capacity:.0f} bytes")
    offered = len(sent) / timing["duration_s"] * size * 8 / s["bandwidth_bps"]
    if "outage_s" not in s and offered < 0.9:
        median = statistics.median(transit)
        # Mean wait in a queue with random arrivals and constant service time (M/D/1).
        waiting = offered / (2 * (1 - offered)) * size * 8000 / s["bandwidth_bps"]
        check("one-way transit", median - fastest - waiting < 8,
              f"median {median:.2f} ms, theory {fastest:.2f} ms plus {waiting:.2f} ms of queueing")
    if offered > 1:
        check("saturated link is fully used", result["wan_bytes"] > 0.98 * capacity, f"offered load {100 * offered:.0f}%")
    lost = result["lost_on_link"]
    if s["loss"]:
        margin = 3.5 * math.sqrt(s["loss"] * (1 - s["loss"]) / len(sent))
        check("loss rate", abs(lost / len(sent) - s["loss"]) < margin, f"{100 * lost / len(sent):.2f}% of {len(sent)}")
    else:
        check("no random loss", lost == 0, lost)
    if "outage_s" in s:
        down, up = s["outage_s"]
        silent = [r for r in rows if r["cloud_received_s"] and down + 0.1 < float(r["cloud_received_s"]) < up + s["delay_ms"] / 1000]
        check("cloud receives nothing during the outage", not silent, len(silent))
        backlog = [r for r in rows if r["wan_bytes"] != "0" and down <= float(r["generated_s"]) < up]
        back = sum(bool(r["cloud_received_s"]) for r in backlog)
        check("backlog fully recovered", back == len(backlog), f"{back} of {len(backlog)}")
        # The backlog is first in line, so live traffic does not slow it down.
        theory = sum(int(r["wan_bytes"]) for r in backlog) * 8 / s["bandwidth_bps"] + s["delay_ms"] / 1000
        got = result["cloud_recovery_s"]
        check("recovery time", abs(got - theory) < 0.1 + 0.05 * theory, f"{got:.2f} s, theory {theory:.2f} s")


def check_group(folders):
    """The three architectures of one repetition must have seen the same data and the same losses."""
    data = {p.parent.name: load(p)[2] for p in folders}
    truth = {tuple((r["message_id"], r["true_events"]) for r in rows) for rows in data.values()}
    check("same workload in all architectures", len(truth) == 1, ", ".join(data))
    if {"cloud", "hybrid"} <= data.keys():
        fate = {r["message_id"]: r["fate"] for r in data["cloud"]}
        both = [(fate[r["message_id"]], r["fate"]) for r in data["hybrid"]
                if r["wan_bytes"] != "0" and "in_network_queue" not in (fate[r["message_id"]], r["fate"])]
        differ = sum(a != b for a, b in both)
        check("cloud-only and hybrid lose the same messages", differ == 0, f"{differ} of {len(both)} differ")


def main():
    folders = sorted(p.parent for d in (sys.argv[1:] or ["results"]) for p in Path(d).glob("raw/*/*/*/metrics.json"))
    groups = {}
    for folder in folders:
        check_run(folder)
        groups.setdefault((folder.parents[1], folder.name), []).append(folder)
    for (scenario, rep), members in groups.items():
        print(f"{scenario.name} {rep}, across architectures")
        check_group(members)
    print(f"{len(folders)} runs checked, {failures} failure(s)")
    sys.exit(failures > 0 or not folders)


if __name__ == "__main__":
    main()
