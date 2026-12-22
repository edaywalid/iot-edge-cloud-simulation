# Edge-Cloud Intelligence for IoT

Where should an IoT decision be taken: in the cloud, on a gateway next to the sensors, or on both?
This project compares **Cloud-only**, **Edge-only** and **Hybrid** by experiment: real MQTT messages, a
controlled network, 7 scenarios, 210 runs.

**[Open the live demo](https://edaywalid.github.io/iot-edge-cloud-simulation/)** |
[Report (PDF)](report/report.pdf) | [Slides (PDF)](presentation/slides.pdf) | [All result tables](results/report/tables.md)

[![Three greenhouses during a 30 s internet cut: Cloud-only does not react, Edge-only and Hybrid do](report/images/viewer_cut.png)](https://edaywalid.github.io/iot-edge-cloud-simulation/?step=7)

*A 30 s internet cut in the 3D viewer. Red zones need action and nobody knows; blue zones were noticed.
The viewer replays measured data; plants, vents and hardware are illustration.*

## Main results

Means over 10 repetitions.

| | Cloud-only | Edge-only | Hybrid |
|---|---:|---:|---:|
| Latency, normal network, 100 devices (S3) | 24.7 ms | 0.79 ms | 0.82 ms |
| Latency, 200 ms network delay (S4) | 204.7 ms | 0.86 ms | 0.74 ms |
| Messages decided, 5% loss (S5) | 95.1% | 100% | 100% |
| Messages decided, 64 kbit/s link (S6) | 45.0% | 100% | 100% |
| Incidents noticed in time, 30 s cut (S7) | 60.5% | 100% | 100% |
| Data sent to the cloud in 60 s (S3) | 972 kB | 0 | 192 kB |

After the cut, Cloud-only delivers 100% of its messages, yet misses about 40% of the incidents.
All processes run on one computer and only the gateway-to-cloud link is degraded: see the limitations in the report.

## Repository

| Path | Content |
|---|---|
| `iotsim/` | devices, gateway, network simulator, cloud service, metrics |
| `run.py`, `config.yaml` | experiment runner; scenarios, parameters and seeds |
| `check_results.py`, `report.py` | comparison with theory; tables and graphs |
| `viewer/`, `view.py` | 3D viewer and its local server |
| `results/` | raw data of every run, summaries, graphs |
| `report/`, `presentation/` | report and slides (Typst sources and PDF) |
| `tests/` | automatic tests |

## Install

Prerequisites: Python 3.10 or newer, and the Mosquitto MQTT broker (`brew install mosquitto`,
`apt install mosquitto`, or the Windows installer). Do not start Mosquitto yourself: `run.py` starts
two private brokers on ports 18830 and 18831. If it is not found, set the `MOSQUITTO` environment
variable to the path of the program.

```
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

## Run

```
python -m pytest                                          # logic tests, seconds
python run.py --scenarios S7 --archs hybrid --reps 1      # one experiment, about 80 s
python run.py                                             # all 210 runs, about 4.6 h
python check_results.py                                   # compare the results with theory
python report.py                                          # tables and graphs, in results/report/
```

`run.py` skips finished runs, so an interrupted campaign continues with the same command. `--force`
runs again. Run the final campaign on an otherwise idle computer, plugged in.

## 3D viewer

Online: <https://edaywalid.github.io/iot-edge-cloud-simulation/>. Locally, without internet:

```
python view.py
```

Opens a guided story in the browser (10 short steps), then a free view of every scenario. Both replay the
measured runs: the same greenhouse under the three architectures, side by side. It uses `results/`, or the bundled copy of the first repetition while there are no results. It works offline
and only reads finished runs, so it cannot affect a measurement. Links such as
`?scenario=S7&t=42&paused&focus=0&part=gateway` open an exact view, and `?step=7` a step of the story: useful for slides.

Measured: every message, its timing and fate, queues and alarms. Illustration only: plants, vents, the
hardware models and the travel time of the dots.

`viewer/tour.js` holds the story, `replay.js` the data logic, `greenhouse.js` and `hardware.js` the 3D models, `main.js` the page.
Three.js (MIT licence) is included in `viewer/vendor`.

## How it works

```
devices -> edge broker -> gateway -> edge broker -> network simulator -> cloud broker -> cloud
        (local network, no added effect)            (delay, loss, bandwidth, outage)
```

| Topic | From, to |
|---|---|
| `iot/devices/{id}/telemetry` | device to gateway |
| `uplink/devices/{id}/telemetry` | gateway to network simulator |
| `cloud/devices/{id}/telemetry` | network simulator to cloud |
| `net/status` | link state (`up`, `down`), network simulator to gateway |

| Mode | Decision taken by | Result complete when | Sent to the cloud |
|---|---|---|---|
| cloud | cloud | the cloud has evaluated the rule | everything |
| edge | gateway | the gateway has evaluated the rule | nothing |
| hybrid | gateway | the gateway has evaluated the rule | events and non-redundant data |

All parameters and seeds are in `config.yaml`.

## Definitions

- **Latency**: from the instant the device creates the measurement (`timestamp`) to the decision.
- **Window**: messages generated from t=0 to t=60 s. Warm-up traffic is excluded from the metrics, but
  it does use the link, so in S6 a queue already exists at t=0.
- **Grace**: a message still undecided at t=65 s counts as not delivered.
- **Duplicates**: detected by `message_id`, counted apart, never counted as extra deliveries.
- **WAN bytes**: MQTT PUBLISH packets on the simulated link, lost ones included. TCP/IP headers and
  acknowledgements are not included.
- **Loss (S5)**: applied once per message on the simulated link, after the edge broker acknowledged it,
  so MQTT QoS 1 does not repair it. `network.max_attempts` above 1 enables retransmission.
- **Outage (S7)**: the gateway stores messages and sends them, oldest first, when the link returns.
- **CPU**: process CPU time over the window; 100% is one full core. **Memory**: mean resident size.

## Results

`results/runs.csv` has one row per run, `results/summary.csv` the mean and standard deviation.
`results/report/` has the graphs (SVG, PNG) and tables (`tables.typ`, `tables.md`) of the report; `report.py`
warns while repetitions are missing or a run had a problem.
Each `results/raw/{scenario}/{arch}/repNN/` has `messages.csv` (one row per message, with its fate),
`cloud.db`, `run.json` (exact parameters), `metrics.json` and `trace_buffer.csv` (gateway buffer).

`results/rejected/` keeps the 23 runs of the first pass that failed the timing check. They were repeated with the
same seeds and are not used in the results (report, section 5.7). `results/run_first_pass.log` and
`results/run.log` are the logs of the first pass and of the repeats.

## Report and presentation

```
typst compile --root . report/report.typ             # after report.py
typst compile --root . presentation/slides.typ
```

Both need [Typst](https://typst.app).

## Authors

BECHAR Walid and BENALIA Mohamed, USTHB, IoT module, 2026/2027.
