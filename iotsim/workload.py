"""Deterministic sensor workload.

The dataset depends only on (devices, seed, timing). It is written to disk once and
replayed unchanged for the three architectures.

Model, per device: a base climate, a slow sine drift and AR(1) noise. Now and then an
incident pushes temperature or humidity over the threshold for 5 to 12 seconds.
"""
import math
import random

from .common import write_csv

HEADER = ["device_id", "message_id", "offset_s", "temperature", "humidity", "light"]
INCIDENT_PROBABILITY = 1 / 150   # per device and per second


def clamp(x, low, high):
    return max(low, min(high, x))


def generate(devices, seed, warmup_s, duration_s):
    """Return rows sorted by send time. offset_s is relative to t=0; warm-up is negative."""
    rows = []
    for d in range(1, devices + 1):
        rng = random.Random(f"workload-{seed}-{d}")
        device = f"d{d:03d}"
        phase = rng.random()   # devices are not synchronised: each has its own instant in the second
        base_t, base_h, base_l = rng.uniform(20, 27), rng.uniform(40, 60), rng.uniform(200, 800)
        shift, period = rng.uniform(0, 2 * math.pi), rng.uniform(60, 180)
        noise_t = noise_h = 0.0
        incident, left = None, 0
        for k in range(warmup_s + duration_s):
            noise_t = 0.9 * noise_t + rng.gauss(0, 0.12)
            noise_h = 0.9 * noise_h + rng.gauss(0, 0.4)
            if left == 0 and rng.random() < INCIDENT_PROBABILITY:
                incident, left = rng.choice(["temperature", "temperature", "humidity"]), rng.randint(5, 12)
            wave = math.sin(shift + 2 * math.pi * k / period)
            t = base_t + 1.0 * wave + noise_t
            h = base_h - 3.0 * wave + noise_h
            if left:
                left -= 1
                if incident == "temperature":
                    t += 18
                else:
                    h += 50
            rows.append([
                device, f"{device}-{k:05d}", round(k - warmup_s + phase, 6),
                round(clamp(t, -40, 85), 2), round(clamp(h, 0, 100), 2),
                round(clamp(base_l + 30 * wave + rng.gauss(0, 5), 0, 100000), 1),
            ])
    rows.sort(key=lambda r: (r[2], r[0]))
    return rows


def save(path, rows):
    write_csv(path, HEADER, rows)
