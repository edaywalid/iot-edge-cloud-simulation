"""3D viewer: replay measured runs.

    python view.py                    show results/ (or the bundled test runs if there are none yet)
    python view.py --results DIR...   show runs from other folders

It only reads finished runs, so it cannot influence a measurement.
"""
import argparse
import csv
import functools
import http.server
import json
import sys
import webbrowser
from pathlib import Path

ROOT = Path(__file__).parent
DATA = ROOT / "viewer" / "data"
FATES = {"lost": 1, "in_network_queue": 2, "in_gateway_buffer": 2}


def num(text):
    return round(float(text), 4) if text else None


def convert(folder):
    """One run as compact rows, plus its heat/humidity incidents."""
    run = json.loads((folder / "run.json").read_text())
    delay = run["scenario"]["delay_ms"] / 1000
    with open(folder / "messages.csv", newline="") as f:
        messages = list(csv.DictReader(f))
    rows, by_device = [], {}
    for m in messages:
        device, seq = m["message_id"].split("-")
        fate, arrived = FATES.get(m["fate"], 0), num(m["cloud_received_s"])
        enter = leave = None   # time spent waiting in the gateway or in the link queue
        if m["wan_bytes"] != "0" or fate == 2:
            enter = num(m["edge_received_s"])
            if arrived is not None:
                leave = round(max(enter, arrived - delay), 4)
            elif fate == 1:
                leave = num(m["network_arrived_s"])
        row = [int(device[1:]) - 1, int(seq), num(m["generated_s"]), enter, leave, arrived,
               num(m["decided_s"]), int(m["wan_bytes"]), fate]
        rows.append(row)
        by_device.setdefault(row[0], []).append((row, m["true_events"]))
    incidents = []
    for device, items in by_device.items():
        items.sort(key=lambda x: x[0][1])
        current = None
        for row, events in items:
            if events and current is None:
                current = [device, row[2], None, None, events]
                incidents.append(current)
            if events and row[6] is not None and (current[3] is None or row[6] < current[3]):
                current[3] = row[6]   # first moment anyone knew
            if not events and current:
                current[2], current = row[2], None
    return run, {"rows": rows, "incidents": incidents}


def export(results):
    """Write one JSON per scenario, from the first repetition available for all three modes."""
    done = []
    for scenario in sorted({p for r in results for p in Path(r).glob("raw/*")}):
        for rep in sorted(p.name for p in scenario.glob("cloud/*")):
            folders = {a: scenario / a / rep for a in ("cloud", "edge", "hybrid")}
            if all((f / "metrics.json").exists() for f in folders.values()):
                break
        else:
            continue
        out = {"archs": {}}
        for arch, folder in folders.items():
            run, out["archs"][arch] = convert(folder)
        with open(run["workload"], newline="") as f:
            sensors = [[int(r["device_id"][1:]) - 1, int(r["message_id"][-5:]), float(r["temperature"]),
                        float(r["humidity"]), float(r["light"])] for r in csv.DictReader(f)]
        out |= {"id": run["scenario_id"], "scenario": run["scenario"], "rep": run["rep"], "seed": run["seed"],
                "duration": run["timing"]["duration_s"],
                "end": run["timing"]["duration_s"] + run["timing"]["grace_s"], "sensors": sensors}
        (DATA / f"{out['id']}.json").write_text(json.dumps(out, separators=(",", ":")))
        done.append(out["id"])
    return done


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--results", nargs="+", default=[ROOT / "results"])
    parser.add_argument("--port", type=int, default=8123)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    done = export(args.results)
    print(f"loaded {', '.join(done)}" if done else "no complete results found, showing the bundled runs")
    try:
        server = http.server.ThreadingHTTPServer(
            ("127.0.0.1", args.port), functools.partial(Handler, directory=ROOT / "viewer"))
    except OSError as e:
        sys.exit(f"cannot use port {args.port} ({e.strerror}): close the other viewer or add --port 8124")
    url = f"http://127.0.0.1:{args.port}/"
    print(f"viewer: {url}   (Ctrl+C to stop)")
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
