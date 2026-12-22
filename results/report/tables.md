### Results of S1, baseline small scale (n = 10). Latency covers decided messages only

| Metric | Cloud-only | Edge-only | Hybrid |
|---|---:|---:|---:|
| End-to-end latency, mean (ms) | 26.8 ± 1.2 | 0.95 ± 0.31 | 0.94 ± 0.40 |
| End-to-end latency, 95th percentile (ms) | 31.6 ± 2.1 | 2.43 ± 0.94 | 2.34 ± 1.22 |
| Throughput (messages/s) | 10.00 ± 0.01 | 10.0 ± 0.0 | 10.0 ± 0.0 |
| Message delivery ratio (%) | 100.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| Data loss ratio (%) | 0 | 0 | 0 |
| Network overhead, gateway to cloud (kB) | 97.2 ± 0.0 | 0 | 18.9 ± 2.4 |
| Network overhead, devices to gateway (kB) | 96.0 ± 0.0 | 96.0 ± 0.0 | 96.0 ± 0.0 |
| Forwarded messages that reached the cloud (%) | 100.0 ± 0.0 | n/a | 100.0 ± 0.0 |
| CPU, gateway process (% of one core) | 0.52 ± 0.14 | 0.31 ± 0.11 | 0.36 ± 0.13 |
| CPU, cloud process (% of one core) | 0.65 ± 0.20 | 0.03 ± 0.01 | 0.25 ± 0.10 |
| Memory, gateway process (MB) | 18.7 ± 4.0 | 16.9 ± 2.8 | 17.9 ± 2.1 |
| Memory, cloud process (MB) | 19.6 ± 4.0 | 14.6 ± 2.7 | 17.2 ± 2.4 |

### Results of S2, medium scale (n = 10). Latency covers decided messages only

| Metric | Cloud-only | Edge-only | Hybrid |
|---|---:|---:|---:|
| End-to-end latency, mean (ms) | 25.4 ± 0.7 | 0.82 ± 0.25 | 0.80 ± 0.24 |
| End-to-end latency, 95th percentile (ms) | 30.7 ± 1.4 | 1.99 ± 0.76 | 2.12 ± 0.75 |
| Throughput (messages/s) | 50.0 ± 0.0 | 50.0 ± 0.0 | 50.0 ± 0.0 |
| Message delivery ratio (%) | 100.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| Data loss ratio (%) | 0 | 0 | 0 |
| Network overhead, gateway to cloud (kB) | 486.0 ± 0.1 | 0 | 97.0 ± 5.6 |
| Network overhead, devices to gateway (kB) | 480.0 ± 0.1 | 480.0 ± 0.1 | 479.9 ± 0.1 |
| Forwarded messages that reached the cloud (%) | 100.0 ± 0.0 | n/a | 100.0 ± 0.0 |
| CPU, gateway process (% of one core) | 2.13 ± 0.53 | 1.13 ± 0.31 | 1.37 ± 0.36 |
| CPU, cloud process (% of one core) | 1.62 ± 0.45 | 0.02 ± 0.01 | 0.54 ± 0.15 |
| Memory, gateway process (MB) | 17.6 ± 3.0 | 18.0 ± 2.0 | 17.9 ± 3.0 |
| Memory, cloud process (MB) | 19.3 ± 3.1 | 15.2 ± 1.6 | 18.9 ± 2.4 |

### Results of S3, large scale (n = 10). Latency covers decided messages only

| Metric | Cloud-only | Edge-only | Hybrid |
|---|---:|---:|---:|
| End-to-end latency, mean (ms) | 24.7 ± 0.8 | 0.79 ± 0.28 | 0.82 ± 0.17 |
| End-to-end latency, 95th percentile (ms) | 28.8 ± 2.0 | 2.21 ± 1.00 | 2.24 ± 0.63 |
| Throughput (messages/s) | 100.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| Message delivery ratio (%) | 100.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| Data loss ratio (%) | 0 | 0 | 0 |
| Network overhead, gateway to cloud (kB) | 971.9 ± 0.1 | 0 | 192.5 ± 8.3 |
| Network overhead, devices to gateway (kB) | 959.9 ± 0.1 | 959.9 ± 0.1 | 960.0 ± 0.1 |
| Forwarded messages that reached the cloud (%) | 100.0 ± 0.0 | n/a | 100.0 ± 0.0 |
| CPU, gateway process (% of one core) | 3.45 ± 0.98 | 1.88 ± 0.55 | 2.66 ± 0.59 |
| CPU, cloud process (% of one core) | 2.41 ± 0.74 | 0.02 ± 0.01 | 0.85 ± 0.24 |
| Memory, gateway process (MB) | 17.9 ± 2.7 | 17.0 ± 2.3 | 18.9 ± 3.0 |
| Memory, cloud process (MB) | 19.6 ± 2.5 | 14.3 ± 1.9 | 18.7 ± 3.0 |

### Results of S4, high latency (n = 10). Latency covers decided messages only

| Metric | Cloud-only | Edge-only | Hybrid |
|---|---:|---:|---:|
| End-to-end latency, mean (ms) | 204.7 ± 0.6 | 0.86 ± 0.25 | 0.74 ± 0.25 |
| End-to-end latency, 95th percentile (ms) | 209.4 ± 1.5 | 2.24 ± 0.91 | 1.90 ± 0.77 |
| Throughput (messages/s) | 100.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| Message delivery ratio (%) | 100.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| Data loss ratio (%) | 0 | 0 | 0 |
| Network overhead, gateway to cloud (kB) | 971.9 ± 0.1 | 0 | 192.5 ± 8.3 |
| Network overhead, devices to gateway (kB) | 959.9 ± 0.0 | 959.9 ± 0.1 | 960.0 ± 0.0 |
| Forwarded messages that reached the cloud (%) | 100.0 ± 0.0 | n/a | 100.0 ± 0.0 |
| CPU, gateway process (% of one core) | 3.80 ± 0.97 | 2.18 ± 0.57 | 2.41 ± 0.74 |
| CPU, cloud process (% of one core) | 2.67 ± 0.71 | 0.03 ± 0.01 | 0.76 ± 0.27 |
| Memory, gateway process (MB) | 18.2 ± 3.2 | 19.9 ± 3.3 | 18.0 ± 2.8 |
| Memory, cloud process (MB) | 20.1 ± 3.1 | 16.4 ± 2.9 | 17.7 ± 2.6 |

### Results of S5, message loss (n = 10). Latency covers decided messages only

| Metric | Cloud-only | Edge-only | Hybrid |
|---|---:|---:|---:|
| End-to-end latency, mean (ms) | 24.9 ± 0.8 | 0.79 ± 0.21 | 0.92 ± 0.43 |
| End-to-end latency, 95th percentile (ms) | 30.4 ± 3.7 | 1.99 ± 0.65 | 2.81 ± 2.32 |
| Throughput (messages/s) | 95.1 ± 0.2 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| Message delivery ratio (%) | 95.1 ± 0.2 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| Data loss ratio (%) | 4.91 ± 0.22 | 0 | 0 |
| Network overhead, gateway to cloud (kB) | 971.9 ± 0.1 | 0 | 192.5 ± 8.3 |
| Network overhead, devices to gateway (kB) | 959.9 ± 0.1 | 959.9 ± 0.0 | 959.9 ± 0.0 |
| Forwarded messages that reached the cloud (%) | 95.1 ± 0.2 | n/a | 95.1 ± 0.6 |
| CPU, gateway process (% of one core) | 3.48 ± 0.87 | 2.13 ± 0.59 | 2.63 ± 0.69 |
| CPU, cloud process (% of one core) | 2.35 ± 0.67 | 0.03 ± 0.01 | 0.82 ± 0.25 |
| Memory, gateway process (MB) | 17.5 ± 3.6 | 18.9 ± 2.9 | 19.8 ± 3.2 |
| Memory, cloud process (MB) | 19.5 ± 3.8 | 15.2 ± 2.8 | 19.8 ± 3.3 |

### Results of S6, limited bandwidth (n = 10). Latency covers decided messages only

| Metric | Cloud-only | Edge-only | Hybrid |
|---|---:|---:|---:|
| End-to-end latency, mean (ms) | 24141 ± 22 | 0.79 ± 0.21 | 0.78 ± 0.29 |
| End-to-end latency, 95th percentile (ms) | 36600 ± 41 | 2.15 ± 0.81 | 2.12 ± 1.10 |
| Throughput (messages/s) | 49.4 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| Message delivery ratio (%) | 45.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| Data loss ratio (%) | 55.0 ± 0.0 | 0 | 0 |
| Network overhead, gateway to cloud (kB) | 480.0 ± 0.1 | 0 | 192.4 ± 8.3 |
| Network overhead, devices to gateway (kB) | 959.9 ± 0.1 | 959.9 ± 0.1 | 959.9 ± 0.1 |
| Forwarded messages that reached the cloud (%) | 45.0 ± 0.0 | n/a | 100.0 ± 0.0 |
| CPU, gateway process (% of one core) | 3.98 ± 0.91 | 2.07 ± 0.52 | 2.54 ± 0.87 |
| CPU, cloud process (% of one core) | 1.88 ± 0.48 | 0.03 ± 0.01 | 0.83 ± 0.33 |
| Memory, gateway process (MB) | 19.8 ± 3.1 | 18.7 ± 2.4 | 20.2 ± 3.4 |
| Memory, cloud process (MB) | 20.7 ± 2.7 | 15.6 ± 2.1 | 20.0 ± 3.1 |

### Results of S7, temporary disconnection (n = 10). Latency covers decided messages only

| Metric | Cloud-only | Edge-only | Hybrid |
|---|---:|---:|---:|
| End-to-end latency, mean (ms) | 8644 ± 11 | 0.88 ± 0.18 | 0.86 ± 0.17 |
| End-to-end latency, 95th percentile (ms) | 27432 ± 12 | 2.41 ± 0.68 | 2.43 ± 0.61 |
| Throughput (messages/s) | 100.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| Message delivery ratio (%) | 100.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| Data loss ratio (%) | 0 | 0 | 0 |
| Network overhead, gateway to cloud (kB) | 971.9 ± 0.1 | 0 | 192.5 ± 8.3 |
| Network overhead, devices to gateway (kB) | 959.9 ± 0.1 | 959.9 ± 0.0 | 960.0 ± 0.1 |
| Forwarded messages that reached the cloud (%) | 100.0 ± 0.0 | n/a | 100.0 ± 0.0 |
| CPU, gateway process (% of one core) | 3.05 ± 0.81 | 2.20 ± 0.38 | 2.57 ± 0.47 |
| CPU, cloud process (% of one core) | 1.78 ± 0.49 | 0.03 ± 0.01 | 0.55 ± 0.09 |
| Memory, gateway process (MB) | 21.1 ± 3.2 | 19.3 ± 2.9 | 19.3 ± 3.4 |
| Memory, cloud process (MB) | 21.0 ± 3.6 | 15.5 ± 2.6 | 19.4 ± 3.8 |
| Recovery time, decisions (s) | 3.92 ± 0.01 | 0 | 0 |
| Recovery time, cloud data (s) | 3.92 ± 0.01 | n/a | 0.79 ± 0.05 |

### Mean end-to-end latency in ms, all scenarios (decided messages only)

| Scenario | Cloud-only | Edge-only | Hybrid |
|---|---:|---:|---:|
| S1: Baseline small scale | 26.8 ± 1.2 | 0.95 ± 0.31 | 0.94 ± 0.40 |
| S2: Medium scale | 25.4 ± 0.7 | 0.82 ± 0.25 | 0.80 ± 0.24 |
| S3: Large scale | 24.7 ± 0.8 | 0.79 ± 0.28 | 0.82 ± 0.17 |
| S4: High latency | 204.7 ± 0.6 | 0.86 ± 0.25 | 0.74 ± 0.25 |
| S5: Message loss | 24.9 ± 0.8 | 0.79 ± 0.21 | 0.92 ± 0.43 |
| S6: Limited bandwidth | 24141 ± 22 | 0.79 ± 0.21 | 0.78 ± 0.29 |
| S7: Temporary disconnection | 8644 ± 11 | 0.88 ± 0.18 | 0.86 ± 0.17 |

### Message delivery ratio in %, all scenarios

| Scenario | Cloud-only | Edge-only | Hybrid |
|---|---:|---:|---:|
| S1: Baseline small scale | 100.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| S2: Medium scale | 100.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| S3: Large scale | 100.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| S4: High latency | 100.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| S5: Message loss | 95.1 ± 0.2 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| S6: Limited bandwidth | 45.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| S7: Temporary disconnection | 100.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |

### Incidents noticed before the zone was back to normal in %, all scenarios

| Scenario | Cloud-only | Edge-only | Hybrid |
|---|---:|---:|---:|
| S1: Baseline small scale | 100.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| S2: Medium scale | 100.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| S3: Large scale | 100.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| S4: High latency | 100.0 ± 0.0 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| S5: Message loss | 99.8 ± 0.8 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| S6: Limited bandwidth | 0.48 ± 1.02 | 100.0 ± 0.0 | 100.0 ± 0.0 |
| S7: Temporary disconnection | 60.5 ± 7.1 | 100.0 ± 0.0 | 100.0 ± 0.0 |

### Data sent from gateway to cloud in kB, all scenarios

| Scenario | Cloud-only | Edge-only | Hybrid |
|---|---:|---:|---:|
| S1: Baseline small scale | 97.2 ± 0.0 | 0 | 18.9 ± 2.4 |
| S2: Medium scale | 486.0 ± 0.1 | 0 | 97.0 ± 5.6 |
| S3: Large scale | 971.9 ± 0.1 | 0 | 192.5 ± 8.3 |
| S4: High latency | 971.9 ± 0.1 | 0 | 192.5 ± 8.3 |
| S5: Message loss | 971.9 ± 0.1 | 0 | 192.5 ± 8.3 |
| S6: Limited bandwidth | 480.0 ± 0.1 | 0 | 192.4 ± 8.3 |
| S7: Temporary disconnection | 971.9 ± 0.1 | 0 | 192.5 ± 8.3 |
