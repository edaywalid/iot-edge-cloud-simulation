"""Fast tests of the logic, without MQTT. Run: python -m pytest"""
import json
from pathlib import Path
from types import SimpleNamespace

import pytest
import yaml

from iotsim import workload
from iotsim.common import wire_size
from iotsim.edge import Gateway
from iotsim.network import Link
from iotsim.rule import RedundancyFilter, detect, parse

CFG = yaml.safe_load((Path(__file__).parent.parent / "config.yaml").read_text())


def measurement(**changes):
    m = {"device_id": "d001", "message_id": "d001-00001", "timestamp": 100.0,
         "temperature": 22.0, "humidity": 50.0, "light": 300.0}
    return m | changes


def link(delay_ms=20, loss=0.0, bandwidth_bps=1_000_000, outage=None):
    result = Link({"delay_ms": delay_ms, "loss": loss, "bandwidth_bps": bandwidth_bps}, seed=1)
    result.outage = outage
    return result


# --- assignment values ---

def test_scenarios_match_the_assignment():
    got = {k: (s["devices"], s["delay_ms"], s["loss"], s["bandwidth_bps"], s.get("outage_s"))
           for k, s in CFG["scenarios"].items()}
    assert got == {
        "S1": (10, 20, 0, 1_000_000, None), "S2": (50, 20, 0, 1_000_000, None),
        "S3": (100, 20, 0, 1_000_000, None), "S4": (100, 200, 0, 1_000_000, None),
        "S5": (100, 20, 0.05, 1_000_000, None), "S6": (100, 20, 0, 64_000, None),
        "S7": (100, 20, 0, 1_000_000, [20, 50])}
    assert CFG["timing"]["warmup_s"] == 10 and CFG["timing"]["duration_s"] == 60
    assert len(set(CFG["seeds"])) >= 10 and CFG["mqtt"]["qos"] == 1


# --- workload ---

def test_workload_is_reproducible_and_complete():
    a = workload.generate(100, 1001, 10, 60)
    assert a == workload.generate(100, 1001, 10, 60)
    assert a != workload.generate(100, 1002, 10, 60)
    assert len({r[1] for r in a}) == 7000
    assert sum(r[2] >= 0 for r in a) == 6000
    assert [r[2] for r in a] == sorted(r[2] for r in a)


@pytest.mark.parametrize("seed", CFG["seeds"])
def test_workload_has_some_events_in_every_repetition(seed):
    rows = [r for r in workload.generate(10, seed, 10, 60) if r[2] >= 0]
    share = sum(bool(detect({"temperature": r[3], "humidity": r[4]}, CFG["rule"])) for r in rows) / len(rows)
    assert 0 < share < 0.2


# --- rule, validation, filter ---

def test_rule_is_strictly_above_threshold():
    assert detect(measurement(temperature=35.0, humidity=85.0), CFG["rule"]) == []
    assert detect(measurement(temperature=35.01), CFG["rule"]) == ["HIGH_TEMPERATURE"]
    assert detect(measurement(humidity=85.01), CFG["rule"]) == ["HIGH_HUMIDITY"]


@pytest.mark.parametrize("bad", [
    b"not json", b"[]", b"\xff\xfe", b"{}",
    json.dumps(measurement(temperature=200)).encode(),
    json.dumps(measurement(temperature="22")).encode(),
    json.dumps(measurement(temperature=float("nan"))).encode(),
    json.dumps(measurement(temperature=True)).encode(),
    json.dumps(measurement(message_id="")).encode(),
    json.dumps(measurement(timestamp=None)).encode()])
def test_invalid_measurements_are_rejected(bad):
    assert parse(bad, CFG["validation"]) is None


def test_light_is_optional():
    m = measurement()
    del m["light"]
    assert parse(json.dumps(m), CFG["validation"]) == m


def test_filter():
    f = RedundancyFilter(CFG["filter"])
    assert f.keep(measurement(), [])                                    # first value
    assert not f.keep(measurement(timestamp=101, temperature=22.3), [])
    assert f.keep(measurement(timestamp=102, temperature=22.5), [])     # deadband
    assert f.keep(measurement(timestamp=103, temperature=22.5), ["X"])  # event
    assert not f.keep(measurement(timestamp=104, temperature=22.5), [])
    assert f.keep(measurement(timestamp=113, temperature=22.5), [])     # heartbeat


# --- network link against theory ---

def test_link_delay_and_transmission_time():
    start, end, lost, arrival = link().transmit(10.0, 250, "a")   # 2000 bits at 1 Mbps = 2 ms
    assert (start, lost) == (10.0, False)
    assert end == pytest.approx(10.002) and arrival == pytest.approx(10.022)


def test_link_never_exceeds_its_bandwidth():
    limited = link(bandwidth_bps=64_000)
    ends = [limited.transmit(0.0, 200, str(i))[1] for i in range(400)]
    assert ends[-1] == pytest.approx(400 * 200 * 8 / 64_000)


def test_link_loss_rate_and_reproducibility():
    draws = [link(loss=0.05).transmit(0, 100, f"m{i}")[2] for i in range(20_000)]
    assert sum(draws) / len(draws) == pytest.approx(0.05, abs=0.005)   # 3 sigma = 0.0046
    assert draws == [link(loss=0.05).transmit(9, 500, f"m{i}")[2] for i in range(20_000)]


def test_link_outage():
    cut = link(outage=(20.0, 50.0))
    assert cut.transmit(19.0, 125, "before")[0] == 19.0
    assert cut.transmit(19.9995, 125, "interrupted")[0] == 50.0       # needs 1 ms: cut, starts again
    assert cut.transmit(30.0, 125, "during")[0] == pytest.approx(50.001)
    assert cut.transmit(60.0, 125, "after")[0] == 60.0


def test_wire_size():
    assert wire_size("a/b", b"x" * 10) == 1 + 1 + 2 + 3 + 2 + 10
    assert wire_size("a/b", b"x" * 200) == 1 + 2 + 2 + 3 + 2 + 200


# --- gateway ---

def gateway(arch, **changes):
    sent = []
    run = {k: CFG[k] for k in ("validation", "rule", "filter")} | {
        "arch": arch, "gateway": CFG["gateway"] | changes}
    return Gateway(run, lambda topic, payload: sent.append(json.loads(payload)["message_id"])), sent


def feed(g, i, **changes):
    payload = json.dumps(measurement(message_id=f"m{i}", timestamp=100.0 + i, **changes)).encode()
    g.on_message(SimpleNamespace(topic="iot/devices/d001/telemetry", payload=payload))


def status(g, state):
    g.on_message(SimpleNamespace(topic="net/status", payload=state))


def test_cloud_mode_relays_without_any_decision():
    g, sent = gateway("cloud")
    feed(g, 1, temperature=50)
    assert sent == ["m1"] and g.trace[0][2] == "" and g.trace[0][3] == ""


def test_edge_mode_decides_and_forwards_nothing():
    g, sent = gateway("edge")
    feed(g, 1, temperature=50)
    assert sent == [] and g.trace[0][3] == "HIGH_TEMPERATURE"


def test_hybrid_forwards_events_only_once_and_filters_the_rest():
    g, sent = gateway("hybrid")
    feed(g, 1)
    feed(g, 2)
    feed(g, 3, temperature=50)
    feed(g, 3, temperature=50)   # QoS 1 duplicate
    assert sent == ["m1", "m3"]
    assert [r[4] for r in g.trace] == ["forwarded", "filtered", "forwarded", "duplicate"]


def test_buffer_keeps_order_through_an_outage():
    g, sent = gateway("cloud")
    feed(g, 1)
    status(g, b"down")
    feed(g, 2)
    feed(g, 3)
    assert sent == ["m1"]
    status(g, b"up")
    feed(g, 4)
    assert sent == ["m1", "m2", "m3", "m4"]


def test_full_buffer_drops_the_oldest():
    g, sent = gateway("cloud", buffer_limit=2)
    status(g, b"down")
    for i in (1, 2, 3):
        feed(g, i)
    status(g, b"up")
    assert sent == ["m2", "m3"] and g.trace[0][4] == "dropped"


def test_buffer_can_be_disabled():
    g, sent = gateway("cloud", buffer_during_outage=False)
    status(g, b"down")
    feed(g, 1)
    status(g, b"up")
    assert sent == [] and g.trace[0][4] == "dropped"


# --- retransmission option ---

def test_lost_messages_are_retransmitted_when_enabled():
    import threading
    import time

    from iotsim.network import NetworkSimulator
    delivered = []
    sim = NetworkSimulator(link(delay_ms=1, loss=0.5, bandwidth_bps=100_000_000),
                           lambda topic, payload: delivered.append(json.loads(payload)["message_id"]), 20, 0.005)
    worker = threading.Thread(target=sim.loop)
    worker.start()
    for i in range(200):
        sim.on_message(SimpleNamespace(topic="uplink/devices/d001/telemetry",
                                       payload=json.dumps({"message_id": f"m{i}"}).encode()))
    end = time.time() + 5
    while len(delivered) < 200 and time.time() < end:
        time.sleep(0.01)
    sim.stop()
    worker.join()
    assert sorted(delivered) == sorted(f"m{i}" for i in range(200))   # all arrive, none twice
    assert len(sim.trace) > 300                                       # about 2 attempts each
