"""Cloud simulator: receives forwarded messages and stores them in SQLite.

cloud  : the cloud validates, detects events and takes the application decision.
hybrid : the decision was already taken at the edge; the cloud stores data and events.
edge   : receives nothing.
"""
import queue
import sqlite3
import threading
import time

from .common import CLOUD, connect, disconnect, load_run, ready_and_wait_start, wait_stop, write_csv
from .rule import detect, parse

SCHEMA = """
CREATE TABLE measurements (message_id TEXT PRIMARY KEY, device_id TEXT, timestamp REAL,
                           temperature REAL, humidity REAL, light REAL, received REAL);
CREATE TABLE events (message_id TEXT, device_id TEXT, type TEXT, detected_by TEXT,
                     PRIMARY KEY (message_id, type));
"""


class CloudService:
    def __init__(self, run):
        self.run = run
        self.seen = set()
        self.trace = []
        self.to_store = queue.Queue()

    def on_message(self, msg):
        received = time.time()
        m = parse(msg.payload, self.run["validation"])
        if m is None:
            self.trace.append(["", received, "", "", "invalid"])
            return
        if m["message_id"] in self.seen:
            self.trace.append([m["message_id"], received, "", "", "duplicate"])
            return
        self.seen.add(m["message_id"])
        decided = ""
        if self.run["arch"] == "cloud":
            events = detect(m, self.run["rule"])
            decided = time.time()   # END of end-to-end latency for cloud-only
        else:
            events = m.get("events", [])
        self.trace.append([m["message_id"], received, decided, "|".join(events), "stored"])
        self.to_store.put((m, events, received))

    def store_loop(self, path):
        """Storage has its own thread: disk commits never delay a decision."""
        db = sqlite3.connect(path)
        db.executescript(SCHEMA)
        by = "cloud" if self.run["arch"] == "cloud" else "edge"
        stopping = False
        while not stopping:
            time.sleep(0.5)
            batch = []
            while not self.to_store.empty():
                batch.append(self.to_store.get())
            if batch and batch[-1] is None:
                stopping = True
                batch.pop()
            with db:
                db.executemany("INSERT INTO measurements VALUES (?,?,?,?,?,?,?)", [
                    (m["message_id"], m["device_id"], m["timestamp"], m["temperature"],
                     m["humidity"], m.get("light"), received) for m, _, received in batch])
                db.executemany("INSERT INTO events VALUES (?,?,?,?)", [
                    (m["message_id"], m["device_id"], e, by) for m, events, _ in batch for e in events])
        db.close()


def main():
    run, out = load_run()
    service = CloudService(run)
    writer = threading.Thread(target=service.store_loop, args=(out / "cloud.db",))
    writer.start()
    client = connect("cloud", run["mqtt"]["cloud_port"], [CLOUD.format("+")],
                     service.on_message, run["mqtt"]["qos"])
    ready_and_wait_start()
    wait_stop()
    disconnect(client)
    service.to_store.put(None)
    writer.join()
    write_csv(out / "trace_cloud.csv", ["message_id", "received", "decided", "events", "action"],
              service.trace)


if __name__ == "__main__":
    main()
