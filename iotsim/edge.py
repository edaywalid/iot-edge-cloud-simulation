"""Edge gateway.

cloud  : pure relay. It never opens the payload and takes no application decision.
edge   : validates, detects events and decides locally. Nothing is forwarded.
hybrid : validates, detects and decides locally, then forwards events and non-redundant data.

In the two forwarding modes the gateway stores messages while the link is down and
sends them, oldest first, when it returns.
"""
import json
import time
from collections import deque

from .common import (NET_STATUS, TELEMETRY, UPLINK, connect, device_of, disconnect, load_run,
                     ready_and_wait_start, wait_stop, write_csv)
from .rule import RedundancyFilter, detect, parse


class Gateway:
    def __init__(self, run, publish):
        self.run, self.mode, self.publish = run, run["arch"], publish
        self.filter = RedundancyFilter(run["filter"])
        self.link_up = True
        self.buffer = deque()
        self.seen = set()
        self.trace = []   # [payload, received, decided, events, action]
        self.buffer_log = []   # [time, what, depth]

    # Every method runs in the single MQTT thread, so no lock is needed.
    def on_message(self, msg):
        if msg.topic == NET_STATUS:
            self.on_link(msg.payload == b"up")
        else:
            self.on_telemetry(device_of(msg.topic), msg.payload)

    def on_telemetry(self, device, payload):
        received = time.time()
        if self.mode == "cloud":
            self.forward(device, payload, [payload, received, "", "", ""])
            return
        m = parse(payload, self.run["validation"])
        if m is None:
            self.trace.append([payload, received, "", "", "invalid"])
            return
        if m["message_id"] in self.seen:   # QoS 1 may deliver twice: decide only once
            self.trace.append([payload, received, "", "", "duplicate"])
            return
        self.seen.add(m["message_id"])
        events = detect(m, self.run["rule"])
        decided = time.time()   # END of end-to-end latency for edge-only and hybrid
        row = [payload, received, decided, "|".join(events), "local"]
        if self.mode == "hybrid":
            if self.filter.keep(m, events):
                m["events"] = events
                self.forward(device, json.dumps(m, separators=(",", ":")).encode(), row)
                return
            row[4] = "filtered"
        self.trace.append(row)

    def forward(self, device, payload, row):
        self.trace.append(row)
        if self.link_up:
            row[4] = "forwarded"
            self.publish(UPLINK.format(device), payload)
        elif not self.run["gateway"]["buffer_during_outage"]:
            row[4] = "dropped"
        else:
            if len(self.buffer) >= self.run["gateway"]["buffer_limit"]:
                self.buffer.popleft()[2][4] = "dropped"
            row[4] = "buffered"
            self.buffer.append((device, payload, row))

    def on_link(self, up):
        if up == self.link_up:
            return
        self.link_up = up
        self.buffer_log.append([time.time(), "link_up" if up else "link_down", len(self.buffer)])
        if up:
            while self.buffer:
                device, payload, _ = self.buffer.popleft()
                self.publish(UPLINK.format(device), payload)


def main():
    run, out = load_run()
    qos, port = run["mqtt"]["qos"], run["mqtt"]["edge_port"]
    # Separate connections for receiving and sending, so a flush cannot block reception.
    sender = connect("gateway-out", port)
    gateway = Gateway(run, lambda topic, payload: sender.publish(topic, payload, qos=qos))
    receiver = connect("gateway-in", port, [TELEMETRY.format("+"), NET_STATUS],
                       gateway.on_message, qos)
    ready_and_wait_start()
    wait_stop()
    disconnect(receiver)
    disconnect(sender)

    rows = []
    for payload, *rest in gateway.trace:
        m = parse(payload, run["validation"])
        rows.append([m["message_id"] if m else "", *rest])
    write_csv(out / "trace_edge.csv", ["message_id", "received", "decided", "events", "action"], rows)
    write_csv(out / "trace_buffer.csv", ["time", "what", "depth"], gateway.buffer_log)


if __name__ == "__main__":
    main()
