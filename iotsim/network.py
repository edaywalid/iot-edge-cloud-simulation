"""Network simulator: the only place where network effects are applied.

It is the edge-to-cloud (WAN) link. It takes each message from the edge broker, holds it,
and publishes it to the cloud broker when, and only if, the simulated link delivers it.
The device-to-gateway link is a local network with no added effect, so no delay counts twice.

Link model, one FIFO link:
    transmission starts when the message has arrived, the link is free and the link is up
    transmission lasts  size * 8 / bandwidth
    the message is then lost with probability `loss`, or arrives one propagation delay later
A lost message still used the link. A transmission that the outage would cut starts again
when the link returns.
"""
import heapq
import itertools
import json
import random
import threading
import time

from .common import (CLOUD, NET_STATUS, UPLINK, connect, device_of, disconnect, load_run,
                     ready_and_wait_start, sleep_until, wait_stop, wire_size, write_csv)


class Link:
    """Pure timing model, without I/O, so it can be tested against theory."""

    def __init__(self, scenario, seed):
        self.delay = scenario["delay_ms"] / 1000
        self.loss = scenario["loss"]
        self.bandwidth = scenario["bandwidth_bps"]
        self.seed = seed
        self.outage = None   # (start, end) in epoch seconds
        self.free_at = 0.0

    def transmit(self, now, size, message_id, attempt=1):
        """Return (tx_start, tx_end, lost, arrival)."""
        start = max(now, self.free_at)
        end = start + size * 8 / self.bandwidth
        if self.outage and start < self.outage[1] and end > self.outage[0]:
            start = self.outage[1]
            end = start + size * 8 / self.bandwidth
        self.free_at = end
        # The draw depends on the message, not on arrival order: a run is reproducible and
        # cloud-only and hybrid lose the same messages when both send them.
        lost = random.Random(f"loss-{self.seed}-{message_id}-{attempt}").random() < self.loss
        return start, end, lost, end + self.delay


class NetworkSimulator:
    def __init__(self, link, publish, max_attempts, retry_timeout):
        self.link, self.publish = link, publish
        self.max_attempts, self.retry_timeout = max_attempts, retry_timeout
        self.heap, self.order = [], itertools.count()
        self.cond = threading.Condition()
        self.running = True
        self.trace = []   # [id, attempt, bytes, arrived, tx_start, tx_end, status, due, delivered]

    def on_message(self, msg):
        now = time.time()
        topic = CLOUD.format(device_of(msg.topic))
        message_id = json.loads(msg.payload)["message_id"]
        with self.cond:
            self._send(now, topic, msg.payload, message_id, 1)
            self.cond.notify()

    def _send(self, now, topic, payload, message_id, attempt):
        size = wire_size(topic, payload)
        start, end, lost, due = self.link.transmit(now, size, message_id, attempt)
        row = [message_id, attempt, size, now, start, end, "lost" if lost else "queued", due, ""]
        self.trace.append(row)
        if not lost:
            self._push(due, lambda: self._deliver(topic, payload, row))
        elif attempt < self.max_attempts:
            self._push(end + self.retry_timeout, lambda: self._send(
                time.time(), topic, payload, message_id, attempt + 1))

    def _push(self, when, action):
        heapq.heappush(self.heap, (when, next(self.order), action))

    def _deliver(self, topic, payload, row):
        row[6], row[8] = "delivered", time.time()
        self.publish(topic, payload)

    def loop(self):
        with self.cond:
            while self.running:
                if not self.heap:
                    self.cond.wait()
                elif (left := self.heap[0][0] - time.time()) > 0:
                    self.cond.wait(left)
                else:
                    heapq.heappop(self.heap)[2]()

    def stop(self):
        with self.cond:
            self.running = False
            self.cond.notify()


def main():
    run, out = load_run()
    qos, scenario = run["mqtt"]["qos"], run["scenario"]
    cloud = connect("network-out", run["mqtt"]["cloud_port"])
    link = Link(scenario, run["seed"])
    sim = NetworkSimulator(link, lambda t, p: cloud.publish(t, p, qos=qos),
                           run["network"]["max_attempts"], run["network"]["retry_timeout_s"])
    edge = connect("network-in", run["mqtt"]["edge_port"], [UPLINK.format("+")], sim.on_message, qos)

    t0 = ready_and_wait_start()
    worker = threading.Thread(target=sim.loop)
    if "outage_s" in scenario:
        link.outage = tuple(t0 + s for s in scenario["outage_s"])

        def announce():
            for when, state in zip(link.outage, ("down", "up")):
                sleep_until(when)
                edge.publish(NET_STATUS, state, qos=1, retain=True)
        threading.Thread(target=announce, daemon=True).start()
    worker.start()
    wait_stop()
    sim.stop()
    worker.join()
    disconnect(edge)
    disconnect(cloud)
    write_csv(out / "trace_network.csv", ["message_id", "attempt", "bytes", "arrived", "tx_start",
                                          "tx_end", "status", "due", "delivered"], sim.trace)


if __name__ == "__main__":
    main()
