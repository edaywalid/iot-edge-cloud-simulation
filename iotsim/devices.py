"""IoT device simulator: one MQTT connection per device, one measurement per second."""
import json
import time

from .common import (TELEMETRY, connect, disconnect, load_run, read_csv, ready_and_wait_start,
                     sleep_until, stop_loop, wait_stop, wire_size, write_csv)


def main():
    run, out = load_run()
    qos = run["mqtt"]["qos"]
    rows = read_csv(run["workload"])
    names = sorted({r["device_id"] for r in rows})
    clients = {n: connect(f"device-{n}", run["mqtt"]["edge_port"]) for n in names}

    t0 = ready_and_wait_start()
    trace = []
    for r in rows:
        # Absolute schedule: a late message never shifts the following ones.
        planned = t0 + float(r["offset_s"])
        sleep_until(planned)
        topic = TELEMETRY.format(r["device_id"])
        generated = time.time()   # START of end-to-end latency
        payload = json.dumps({
            "device_id": r["device_id"], "message_id": r["message_id"], "timestamp": generated,
            "temperature": float(r["temperature"]), "humidity": float(r["humidity"]),
            "light": float(r["light"]),
        }, separators=(",", ":")).encode()
        clients[r["device_id"]].publish(topic, payload, qos=qos)
        trace.append([r["message_id"], planned, generated, wire_size(topic, payload)])

    wait_stop()
    for c in clients.values():
        c.disconnect()
    for c in clients.values():
        stop_loop(c)
    write_csv(out / "trace_devices.csv", ["message_id", "planned", "generated", "bytes"], trace)


if __name__ == "__main__":
    main()
