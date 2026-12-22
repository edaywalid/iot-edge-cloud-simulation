"""Helpers shared by every process: MQTT client, start/stop protocol, traces.

All processes run on one computer, so time.time() is one common clock and
timestamps taken in different processes can be subtracted directly.
"""
import csv
import json
import os
import socket
import sys
import threading
import time
import traceback
from pathlib import Path

import paho.mqtt.client as mqtt

TELEMETRY = "iot/devices/{}/telemetry"   # device -> gateway, on the edge broker
UPLINK = "uplink/devices/{}/telemetry"   # gateway -> network simulator, on the edge broker
CLOUD = "cloud/devices/{}/telemetry"     # network simulator -> cloud, on the cloud broker
NET_STATUS = "net/status"                # link state "up"/"down", retained, on the edge broker


def load_run():
    """Read the run description that run.py passes as the only argument."""
    path = Path(sys.argv[1])
    return json.loads(path.read_text()), path.parent


def connect(name, port, subscriptions=(), on_message=None, qos=1):
    """Return a connected client with its network thread running and subscriptions active."""
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=name)
    client.max_inflight_messages_set(1000)
    # Without TCP_NODELAY, small packets can wait up to 40 ms and distort latency.
    client.on_socket_open = lambda c, u, s: s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    ready = threading.Event()

    def on_connect(c, userdata, flags, reason, props):
        if reason.is_failure:
            print(f"{name}: connection refused: {reason}", file=sys.stderr)
        elif subscriptions:
            c.subscribe([(topic, qos) for topic in subscriptions])
        else:
            ready.set()

    client.on_connect = on_connect
    client.on_subscribe = lambda *args: ready.set()
    if on_message:
        def guarded(c, userdata, msg):
            # paho would otherwise kill its thread silently and the run would look like data loss.
            try:
                on_message(msg)
            except Exception:
                traceback.print_exc()
                os._exit(1)
        client.on_message = guarded
    client.connect("127.0.0.1", port, keepalive=120)
    client.loop_start()
    if not ready.wait(15):
        raise RuntimeError(f"{name}: no MQTT connection on port {port}")
    return client


def stop_loop(client):
    try:
        client.loop_stop()
    except AttributeError:
        pass   # paho 2.1 race: its thread ended by itself between its own check and join


def disconnect(client):
    client.disconnect()
    stop_loop(client)


def ready_and_wait_start():
    """Tell run.py this process is ready, then block until it sends t0 (epoch of t=0)."""
    print("READY", flush=True)
    word, t0 = sys.stdin.readline().split()
    assert word == "START"
    return float(t0)


def wait_stop():
    """Block until run.py says STOP. End of file (runner died) also stops the process."""
    sys.stdin.readline()


def sleep_until(t):
    while (left := t - time.time()) > 0:
        time.sleep(left)


def device_of(topic):
    return topic.split("/")[-2]


def wire_size(topic, payload):
    """Bytes of an MQTT 3.1.1 QoS 1 PUBLISH packet (TCP/IP headers are not included)."""
    remaining = 2 + len(topic.encode()) + 2 + len(payload)
    length_field, n = 1, remaining
    while n > 127:
        n //= 128
        length_field += 1
    return 1 + length_field + remaining


def write_csv(path, header, rows):
    with open(path, "w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(header)
        writer.writerows(rows)


def read_csv(path):
    with open(path, newline="") as f:
        return list(csv.DictReader(f))
