"""Run the experiments.

    python run.py                                       all 210 runs; continues where it stopped
    python run.py --scenarios S7 --archs hybrid --reps 1

Each run starts fresh processes: two MQTT brokers, cloud, network simulator, edge gateway, devices.
"""
import argparse
import csv
import json
import os
import shutil
import socket
import statistics
import subprocess
import sys
import time
from pathlib import Path

import psutil
import yaml

from iotsim import metrics, workload

ROOT = Path(__file__).parent
ARCHS = ["cloud", "edge", "hybrid"]
SERVICES = ["cloud", "network", "edge", "devices"]   # start order: receivers first
TRACES = ["devices", "edge", "network", "cloud"]
NOT_AVERAGED = {"scenario", "arch", "rep", "seed", "problems"}


def find_mosquitto():
    candidates = [os.environ.get("MOSQUITTO"), shutil.which("mosquitto"),
                  "/opt/homebrew/opt/mosquitto/sbin/mosquitto", "/usr/local/opt/mosquitto/sbin/mosquitto",
                  "/usr/sbin/mosquitto", r"C:\Program Files\mosquitto\mosquitto.exe"]
    for c in candidates:
        if c and Path(c).exists():
            return c
    sys.exit("mosquitto not found: install it, or set the MOSQUITTO environment variable to its path")


def port_open(port):
    with socket.socket() as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", port)) == 0


def start_broker(binary, port, out):
    if port_open(port):
        raise RuntimeError(f"port {port} is already in use")
    conf = out / f"broker_{port}.conf"
    # The default queue limit (1000) would silently drop messages in the recovery burst.
    conf.write_text(f"listener {port} 127.0.0.1\nallow_anonymous true\npersistence false\n"
                    "set_tcp_nodelay true\nmax_inflight_messages 1000\nmax_queued_messages 100000\n"
                    "log_type error\nlog_type warning\n")
    log = open(out / f"broker_{port}.log", "w")
    process = subprocess.Popen([binary, "-c", str(conf)], stdout=log, stderr=log)
    log.close()
    end = time.time() + 10
    while not port_open(port):
        if process.poll() is not None or time.time() > end:
            process.kill()
            raise RuntimeError(f"broker on port {port} did not start, see {out / f'broker_{port}.log'}")
        time.sleep(0.05)
    return process


def measure(services, t0, duration):
    """CPU and memory of each service over the measured window. CPU: 100% = one full core."""
    ps = {name: psutil.Process(p.pid) for name, p in services.items()}

    def cpu():
        return {n: sum(p.cpu_times()[:2]) for n, p in ps.items()}

    def wait_until(t):
        while time.time() < t:
            for n, p in services.items():
                if p.poll() is not None:
                    raise RuntimeError(f"{n} stopped during the run")
            time.sleep(min(0.5, max(0.0, t - time.time())))

    wait_until(t0)
    began, before = time.time(), cpu()
    memory = {n: [] for n in ps}
    for second in range(1, duration + 1):
        wait_until(t0 + second)
        for n, p in ps.items():
            memory[n].append(p.memory_info().rss / 2**20)
    elapsed, after = time.time() - began, cpu()
    result = {}
    for n in ("edge", "cloud", "network"):   # network is a test instrument, reported apart
        result[f"cpu_{n}_pct"] = 100 * (after[n] - before[n]) / elapsed
        result[f"mem_{n}_mb"] = statistics.fmean(memory[n])
    return result


def execute(cfg, mosquitto, scenario_id, arch, rep, out):
    seed, timing = cfg["seeds"][rep - 1], cfg["timing"]
    scenario = cfg["scenarios"][scenario_id]
    shutil.rmtree(out, ignore_errors=True)   # leftovers of an interrupted run
    out.mkdir(parents=True)
    name = f"{scenario['devices']}dev_seed{seed}_{timing['warmup_s']}+{timing['duration_s']}s.csv"
    data = ROOT / "workloads" / name
    if not data.exists():
        data.parent.mkdir(exist_ok=True)
        partial = data.with_suffix(f".{os.getpid()}.tmp")   # rename is atomic: no half-written dataset
        workload.save(partial, workload.generate(scenario["devices"], seed, timing["warmup_s"], timing["duration_s"]))
        partial.replace(data)
    run = {k: cfg[k] for k in ("timing", "mqtt", "rule", "validation", "filter", "gateway", "network")}
    run |= {"scenario_id": scenario_id, "scenario": scenario, "arch": arch, "rep": rep, "seed": seed,
            "workload": str(data)}
    (out / "run.json").write_text(json.dumps(run, indent=2))

    brokers, services = [], {}
    try:
        for port in (cfg["mqtt"]["edge_port"], cfg["mqtt"]["cloud_port"]):
            brokers.append(start_broker(mosquitto, port, out))
        for s in SERVICES:
            services[s] = subprocess.Popen([sys.executable, "-m", f"iotsim.{s}", str(out / "run.json")],
                                           cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
            if services[s].stdout.readline().strip() != "READY":
                raise RuntimeError(f"{s} failed to start")
        t0 = time.time() + 1 + timing["warmup_s"]
        for p in services.values():
            p.stdin.write(f"START {t0!r}\n")
            p.stdin.flush()
        resources = measure(services, t0, timing["duration_s"])
        time.sleep(max(0, t0 + timing["duration_s"] + timing["grace_s"] - time.time()))
        for s in reversed(SERVICES):   # senders first
            services[s].stdin.write("STOP\n")
            services[s].stdin.flush()
            if services[s].wait(30) != 0:
                raise RuntimeError(f"{s} failed")
    finally:
        for p in [*services.values(), *brokers]:
            if p.poll() is None:
                p.terminate()
        for p in [*services.values(), *brokers]:
            try:
                p.wait(5)
            except subprocess.TimeoutExpired:
                p.kill()

    result = metrics.analyse(run, out, t0, resources)
    for port in (cfg["mqtt"]["edge_port"], cfg["mqtt"]["cloud_port"]):
        log = out / f"broker_{port}.log"
        # mosquitto always writes one "Info: running as user" line; anything else is a real warning.
        if any(": Info: " not in line for line in log.read_text().splitlines()):
            result["problems"] = "; ".join(filter(None, [result["problems"], f"broker {port} logged a warning"]))
        else:
            log.unlink()
        (out / f"broker_{port}.conf").unlink()
    for trace in TRACES:   # their content is now in messages.csv
        (out / f"trace_{trace}.csv").unlink()
    # Written last: its presence marks the run as complete.
    (out / "metrics.json").write_text(json.dumps(result, indent=2))
    return result


def summarise(results_dir):
    rows = [json.loads(p.read_text()) for p in sorted(results_dir.glob("raw/*/*/*/metrics.json"))]
    if not rows:
        return
    with open(results_dir / "runs.csv", "w", newline="") as f:
        writer = csv.DictWriter(f, rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)
    names = [k for k in rows[0] if k not in NOT_AVERAGED]
    with open(results_dir / "summary.csv", "w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["scenario", "arch", "runs"] + [f"{n}_{s}" for n in names for s in ("mean", "std")])
        groups = {}
        for r in rows:
            groups.setdefault((r["scenario"], r["arch"]), []).append(r)
        for key, group in sorted(groups.items()):
            line = [*key, len(group)]
            for n in names:
                values = [r[n] for r in group if r[n] is not None]
                line.append(round(statistics.fmean(values), 4) if values else "")
                line.append(round(statistics.stdev(values), 4) if len(values) > 1 else "")
            writer.writerow(line)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    cfg = yaml.safe_load((ROOT / "config.yaml").read_text())
    parser.add_argument("--scenarios", nargs="+", choices=list(cfg["scenarios"]), default=list(cfg["scenarios"]))
    parser.add_argument("--archs", nargs="+", choices=ARCHS, default=ARCHS)
    parser.add_argument("--reps", type=int, choices=range(1, len(cfg["seeds"]) + 1), default=len(cfg["seeds"]),
                        metavar="N", help="run repetitions 1 to N (default: all)")
    parser.add_argument("--out", type=Path, default=ROOT / "results")
    parser.add_argument("--force", action="store_true", help="run again even if a result exists")
    parser.add_argument("--port", type=int, help="edge broker port, the cloud broker uses the next one "
                        "(only to run quick checks side by side; run final experiments one at a time)")
    args = parser.parse_args()
    if args.port:
        cfg["mqtt"] |= {"edge_port": args.port, "cloud_port": args.port + 1}
    args.out = args.out.resolve()
    mosquitto = find_mosquitto()
    if sys.platform == "darwin":
        # Keep the Mac and its screen awake: when it idles, macOS delays timers to 10 ms and more.
        subprocess.Popen(["caffeinate", "-d", "-i", "-w", str(os.getpid())])

    # Repetition is the outer loop, so slow changes of the computer affect all architectures alike.
    todo = [(s, a, r) for r in range(1, args.reps + 1) for s in args.scenarios for a in args.archs]
    paths = {k: args.out / "raw" / k[0] / k[1] / f"rep{k[2]:02d}" for k in todo}
    if not args.force:
        todo = [k for k in todo if not (paths[k] / "metrics.json").exists()]
    seconds = sum(cfg["timing"].values()) + 4
    print(f"{len(todo)} runs to do, about {len(todo) * seconds / 60:.0f} min")
    failed = 0
    for i, key in enumerate(todo, 1):
        s, a, r = key
        print(f"[{i}/{len(todo)}] {s} {a:<6} rep{r:02d} ", end="", flush=True)
        try:
            m = execute(cfg, mosquitto, s, a, r, paths[key])
        except (RuntimeError, OSError, subprocess.TimeoutExpired) as e:
            failed += 1
            print(f"FAILED: {e}")
            continue
        latency = "n/a" if m["latency_mean_ms"] is None else f"{m['latency_mean_ms']:.1f} ms"
        print(f"latency {latency:>11} | delivered {m['delivery_ratio_pct']:6.2f}% | "
              f"{m['throughput_msg_s']:6.2f} msg/s | WAN {m['wan_bytes'] / 1000:7.1f} kB"
              + (f" | PROBLEM: {m['problems']}" if m["problems"] else ""))
        failed += bool(m["problems"])
        summarise(args.out)
    print(f"done, {failed} run(s) with a problem. Results: {args.out}")
    sys.exit(failed > 0)


if __name__ == "__main__":
    main()
