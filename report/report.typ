// Compile from the project folder, after report.py:  typst compile --root . report/report.typ
#import "@preview/fletcher:0.5.8" as fletcher: diagram, node, edge
#import "/results/report/tables.typ": *

#let authors = "BECHAR Walid, BENALIA Mohamed"

#set document(title: "Edge-Cloud Intelligence for IoT", author: ("BECHAR Walid", "BENALIA Mohamed"))
#set page(paper: "a4", margin: 2.4cm)
#set text(lang: "en", size: 10.5pt)
#set par(justify: true, leading: 0.68em)
#set heading(numbering: "1.1")
#show heading: set block(above: 1.4em, below: 0.8em)
#show figure: set block(breakable: false, above: 1.4em, below: 1.4em)
#show figure.where(kind: table): set figure.caption(position: top)
#show figure.where(kind: table): set text(size: 9pt)
#show figure.where(kind: table): set par(justify: false)
#set table(stroke: (x: none, y: 0.5pt + luma(200)), inset: 5pt)
#show link: set text(fill: rgb("#1c5fb0"))

// ---------- cover ----------
#page(numbering: none)[
  #grid(columns: (1fr, auto), [*USTHB, Computer Science Department*\ Module: IoT, Ameur Imane], align(right)[5th Year Software Engineering\ 2026/2027])
  #line(length: 100%, stroke: 0.6pt)
  #v(1fr)
  #align(center)[
    #text(size: 24pt, weight: "bold")[Edge-Cloud Intelligence for IoT]
    #v(0.2em)
    #text(size: 14pt)[Design, Implementation and Experimental Performance Evaluation]
    #v(2.5em)
    #text(size: 12pt)[Final project report]
    #v(1em)
    #text(size: 12pt)[#authors]
  ]
  #v(1.6fr)
]
#counter(page).update(1)
#set page(numbering: "1")
#outline(depth: 2)
#pagebreak()

= Introduction and problem statement

An Internet of Things (IoT) application turns a continuous flow of small measurements into decisions. A greenhouse is a simple example: a hundred sensors report temperature and humidity every second, and when a zone becomes too hot or too humid, somebody or something must notice and open the vents. The rule is trivial. The difficult question is *where* it should run.

It can run in the cloud, on servers with plenty of capacity and a view of all the data, but every decision then depends on the network between the site and the cloud. It can run at the edge, on a small gateway next to the sensors, which stays independent of that network but keeps the data on site. It can also be divided between the two.

This project compares the three options, called *Cloud-only*, *Edge-only* and *Hybrid*, by experiment. We built a Python simulation in which the messages really travel through MQTT brokers and a network simulator really delays, drops, slows down and interrupts them. The three architectures process the same data, with the same decision rule, under the same seven network scenarios. Each combination is repeated ten times.

We want to answer three questions:

+ How does the place of the decision affect its latency and its reliability when the network degrades?
+ What does each architecture cost in network traffic, processor time and memory?
+ In which situations is each architecture the right choice?

The next section presents related work. @sec-architecture describes the requirements and the architectures, @sec-implementation the implementation and @sec-method the experimental method. The results follow in @sec-results and are discussed in @sec-discussion, before the limitations and the conclusion.

= Related work

*Cloud, fog and edge.* The NIST definition describes cloud computing as on-demand network access to a shared pool of configurable computing resources @mell2011. For IoT, this model offers storage and processing that a device cannot provide, and surveys of IoT technologies place it at the centre of many deployments @alfuqaha2015. It also places the network between a measurement and its processing. Bonomi et al. proposed fog computing to bring computation and storage closer to the devices, for applications that need low latency and are widely distributed @bonomi2012; NIST later published a conceptual model of it @iorga2018. Shi et al. present edge computing as processing data near its source, and discuss its effect on response time, bandwidth and privacy @shi2016. Satyanarayanan adds an argument that matters here: a nearby node can hide a cloud outage from its users @satya2017. In this report, "edge" means the gateway located on the same site as the sensors.

*Messaging.* MQTT is a publish/subscribe protocol in which a broker separates senders from receivers @mqtt311. Naik compares it with CoAP, AMQP and HTTP for IoT systems, and concludes that the choice depends on the requirements of the application @naik2017. MQTT defines three quality-of-service levels. We use level 1, "at least once", which can deliver a message twice, so a receiver must handle duplicates.

*Performance evaluation.* Two approaches are common. The first is modelling: iFogSim simulates IoT, edge and fog environments and measures the effect of resource management on latency, network use, energy and cost @gupta2017. The second is running real software: DeFog provides benchmarks to compare applications deployed on the cloud, on the edge, or on both @mcchesney2019. Aslanpour et al. review the metrics used in this field @aslanpour2020; ours (latency, throughput, delivery, overhead, processor and memory use, recovery time) belong to those families.

*Position of this work.* Our approach lies between the two. The programs, the brokers and the messages are real; only the devices and the wide-area network are simulated. This gives control over the network, and still exercises real protocol and processing code.

= Requirements and proposed architecture <sec-architecture>

== Requirements

The system must:

- simulate 10, 50 or 100 devices, each producing one measurement per second;
- exchange JSON messages through MQTT with QoS 1;
- run the same event-detection rule wherever the decision is taken;
- apply delay, loss, bandwidth limits and disconnection to the delivery of messages, not only report them;
- replay the same workload in the three architectures;
- account for every message, so that a missing one is always explained.

== Common structure

The three architectures use the same programs and the same path (@fig-common). Only the role of the gateway and of the cloud changes. Keeping the path identical avoids comparing two different pieces of software when we want to compare two locations of the decision.

#let box-node(pos, body, fill: white, ..args) = node(pos, align(center, text(size: 8.5pt, body)), fill: fill, stroke: 0.7pt + luma(110), corner-radius: 3pt, inset: 7pt, shape: fletcher.shapes.rect, ..args)
#let decides = rgb("#ffe2a8")
#let quiet = luma(240)
#let flow(gateway, cloud, uplink, gateway-fill, cloud-fill, link-stroke) = diagram(
  spacing: (9mm, 6mm),
  node-outset: 2pt,
  box-node((0, 0), [*Devices*\ 1 message/s]),
  box-node((1, 0), gateway, fill: gateway-fill),
  box-node((2, 0), [*Network*\ simulator], stroke: (paint: luma(110), thickness: 0.7pt, dash: "dashed")),
  box-node((4, 0), cloud, fill: cloud-fill),
  node((3, 0), box(width: 17mm)),
  edge((0, 0), (1, 0), "-|>", text(size: 7.5pt)[local]),
  edge((1, 0), (2, 0), "-|>", stroke: link-stroke),
  edge((2, 0), (4, 0), "-|>", text(size: 7.5pt, uplink), stroke: link-stroke),
)

#figure(
  diagram(
    spacing: (6.5mm, 7mm),
    node-outset: 2pt,
    box-node((0, 0), [*Devices*\ 10 to 100]),
    box-node((1, 0), [Edge\ broker], fill: quiet),
    box-node((2, 0), [*Edge\ gateway*]),
    box-node((3, 0), [Edge\ broker], fill: quiet),
    box-node((4, 0), [*Network\ simulator*], stroke: (paint: luma(110), thickness: 0.7pt, dash: "dashed")),
    box-node((5, 0), [Cloud\ broker], fill: quiet),
    box-node((6, 0), [*Cloud*\ SQLite]),
    ..range(6).map(i => edge((i, 0), (i + 1, 0), "-|>")),
  ),
  caption: [Path of a message. The edge broker is one program, drawn twice for clarity. Delay, loss, bandwidth and outage exist only in the network simulator.],
) <fig-common>

== Architecture A: Cloud-only

The gateway only provides connectivity. It forwards each message without opening it and takes no application decision. The cloud validates the measurement, applies the rule and stores the result. *The result is complete when the cloud has evaluated the rule.*

#figure(flow([*Gateway*\ relays], [*Cloud*\ validates, *decides*,\ stores], [all messages], white, decides, 1pt + black), caption: [Cloud-only. The coloured box takes the decision.]) <fig-cloud>

== Architecture B: Edge-only

The gateway validates each measurement and applies the rule. Nothing is forwarded, so the network simulator and the cloud stay idle. The gateway keeps a local log of its decisions, which is used only for the measurements in this report. *The result is complete when the gateway has evaluated the rule.*

#figure(flow([*Gateway*\ validates,\ *decides*], [*Cloud*\ not used], [nothing], decides, quiet, (paint: luma(170), thickness: 0.7pt, dash: "dotted")), caption: [Edge-only.]) <fig-edge>

== Architecture C: Hybrid

The gateway validates and decides as in Edge-only, then selects what the cloud needs. It forwards a measurement if at least one of these conditions holds:

- it is an event;
- the temperature moved by at least 0.5 °C, or the humidity by at least 2 points, since the last value forwarded for that device;
- about 10 seconds have passed since that value, so the cloud knows that the device is alive.

The cloud stores the measurements and the events for later analysis. *The result is complete when the gateway has evaluated the rule.* The arrival of the data in the cloud is a second, separate result, and we report it separately.

#figure(flow([*Gateway*\ validates, *decides*,\ filters], [*Cloud*\ stores], [events and changes], decides, white, 1pt + black), caption: [Hybrid.]) <fig-hybrid>

= Implementation and technologies <sec-implementation>

== Technologies

The system is written in Python 3.12. It uses `paho-mqtt` for the MQTT clients, Eclipse Mosquitto as the broker, SQLite for the cloud storage, `psutil` for processor and memory measurements and `matplotlib` for the graphs. Two private brokers represent the two sides: one for the site, one for the cloud. Every component is a separate operating-system process, so that its resource use can be measured separately.

#figure(
  table(columns: (auto, 1fr), align: left,
    table.header([*File*], [*Role*]),
    [`config.yaml`], [All parameters: scenarios, seeds, rule, filter, buffer],
    [`run.py`], [Runs the experiments, measures processor and memory, resumes after an interruption],
    [`iotsim/workload.py`], [Generates the dataset from a seed],
    [`iotsim/devices.py`], [One MQTT connection per device; publishes the dataset on schedule],
    [`iotsim/rule.py`], [Validation, event detection and filter, shared by edge and cloud],
    [`iotsim/edge.py`], [Gateway: relay, local decision, forwarding and buffer],
    [`iotsim/network.py`], [Network simulator],
    [`iotsim/cloud.py`], [Cloud service and SQLite storage],
    [`iotsim/metrics.py`], [Follows every message and computes the metrics],
    [`check_results.py`], [Compares finished runs with theory],
    [`report.py`], [Produces the tables and graphs of this report],
  ),
  caption: [Organization of the source code],
)

== Messages and topics

Each measurement is one JSON object:

```json
{"device_id": "d001", "message_id": "d001-00012", "timestamp": 1797932150.123,
 "temperature": 24.31, "humidity": 48.2, "light": 512.4}
```

The `message_id` is unique in a run. It allows us to detect missing and duplicated messages. The `timestamp` is taken immediately before publication.

#figure(
  table(columns: (auto, 1fr), align: left,
    table.header([*Topic*], [*From, to*]),
    [`iot/devices/{id}/telemetry`], [Device to gateway],
    [`uplink/devices/{id}/telemetry`], [Gateway to network simulator],
    [`cloud/devices/{id}/telemetry`], [Network simulator to cloud],
    [`net/status`], [State of the link (`up` or `down`), network simulator to gateway],
  ),
  caption: [MQTT topics. All messages use QoS 1.],
)

== Decision rule and validation

A measurement is an *event* if its temperature is strictly above 35 °C or its humidity strictly above 85%. Edge and cloud import the same function, so the rule cannot differ between architectures. Before the rule, validation rejects a message that is not correct JSON, lacks a required field or contains a physically impossible value.

== Edge gateway and buffer

When the link goes down, the gateway stores the messages to forward in a first-in, first-out buffer. When the link returns, it sends them, oldest first. The buffer works in the same way for Cloud-only and Hybrid; otherwise, S7 would compare buffers instead of architectures. Its limit of 10 000 messages is higher than the 7 000 messages of the longest run, so it never overflows in our experiments.

== Network simulator <sec-network>

The simulator is the only place where network effects are applied. It receives each message from the edge broker, holds it, and publishes it to the cloud broker when the simulated link delivers it. It models one link that transmits one message at a time:

+ transmission starts when the message has arrived, the previous transmission has ended and the link is up;
+ it lasts $8 s \/ B$, for a message of $s$ bytes and a bandwidth of $B$ bits per second;
+ at the end, the message is lost with probability $p$; otherwise it arrives after the propagation delay $D$.

A lost message has still used the link. A transmission that would be cut by the outage starts again when the link returns. The size $s$ is that of the complete MQTT PUBLISH packet.

The decision to lose a message is drawn from the seed and the message identifier, not from the order of arrival. The same repetition therefore always loses the same messages, and Cloud-only and Hybrid lose the same ones among those that both send.

== Cloud service

The cloud receives the messages, removes duplicates and stores measurements and events in SQLite. Storage runs in its own thread, so that writing to disk never delays a decision.

= Experimental methodology <sec-method>

== Workload

The dataset depends only on the number of devices and the seed. It is written to a file once, then replayed for each architecture. Each device has its own base climate, to which we add a slow variation and random noise. Now and then, an incident raises its temperature by 18 °C or its humidity by 50 points for 5 to 12 seconds. With 100 devices, events represent on average 5.3% of the measurements (from 4.4% to 7.0% depending on the seed). Each device sends at its own instant within the second, because real devices are not synchronized.

== Scenarios

#figure(
  table(columns: (auto, 1fr, auto, auto, auto, auto), align: (left, left, right, right, right, right),
    table.header([], [*Scenario*], [*Devices*], [*Delay*], [*Loss*], [*Bandwidth*]),
    [S1], [Baseline small scale], [10], [20 ms], [0%], [1 Mbps],
    [S2], [Medium scale], [50], [20 ms], [0%], [1 Mbps],
    [S3], [Large scale], [100], [20 ms], [0%], [1 Mbps],
    [S4], [High latency], [100], [200 ms], [0%], [1 Mbps],
    [S5], [Message loss], [100], [20 ms], [5%], [1 Mbps],
    [S6], [Limited bandwidth], [100], [20 ms], [0%], [64 kbps],
    [S7], [Temporary disconnection, from 20 s to 50 s], [100], [20 ms], [0%], [1 Mbps],
  ),
  caption: [Scenarios. The delay is one-way.],
) <tab-scenarios>

== Procedure

A run starts new processes, waits until all are connected, then gives them a common start time. It has a warm-up of 10 s, a measured window of 60 s and a grace period of 5 s, during which messages already sent can still arrive. Each of the 21 combinations is repeated 10 times with the seeds 1001 to 1010, which gives 210 runs. Runs are executed one at a time. The repetition is the outer loop, so a slow change in the state of the computer affects the three architectures in the same way. The programs report their progress in the terminal:

#block[
#show raw: set text(size: 7pt)
```
[1/210] S1 cloud  rep01 latency     25.7 ms | delivered 100.00% |  10.00 msg/s | WAN    97.2 kB
[2/210] S1 edge   rep01 latency      0.6 ms | delivered 100.00% |  10.00 msg/s | WAN     0.0 kB
[3/210] S1 hybrid rep01 latency      0.7 ms | delivered 100.00% |  10.00 msg/s | WAN    19.7 kB
```
]

The experiments run on an Apple M1 Pro computer with 16 GB of memory, macOS 26.6, Python 3.12.14 and Mosquitto 2.1.4.

== Interpretation of the assignment <sec-choices>

Three points of the assignment leave a choice. We made the following ones, and they influence the results.

*Place of the network effects.* Delay, loss, bandwidth and outage apply between the gateway and the cloud. The sensors and the gateway share a site, and their local link adds no effect. As a consequence, the Edge-only decision does not depend on the scenario. The delay is applied only once.

*Loss and QoS 1.* In S5, a message lost on the simulated link stays lost. QoS 1 protects each exchange between a client and its broker, and the loss happens between the two brokers. Retransmission on the link exists as an option (`max_attempts`) but is disabled.

*Warm-up.* Warm-up messages are excluded from the metrics, but they use the link as in reality. In S6, a queue therefore already exists when the measurement starts.

== Metrics

#figure(
  table(columns: (auto, 1fr, auto), align: left,
    table.header([*Metric*], [*Measurement*], [*Unit*]),
    [End-to-end latency], [From the `timestamp` of the measurement to the instant after the rule was evaluated, at the edge or in the cloud. Decided messages only.], [ms],
    [Throughput], [Unique messages decided during the window, divided by 60 s], [msg/s],
    [Delivery ratio], [Unique messages of the window decided before the end of the grace period, divided by messages generated], [%],
    [Data loss ratio], [100% minus the delivery ratio], [%],
    [Network overhead], [Bytes of the PUBLISH packets sent from the gateway to the cloud during the window, lost ones included. The traffic from devices to gateway is reported separately.], [kB],
    [Processor use], [Processor time of a process during the window, divided by 60 s. 100% is one full core.], [%],
    [Memory], [Mean resident memory of the process, sampled every second], [MB],
    [Incidents noticed in time], [Our addition. An incident is a series of consecutive events of one device. It is noticed in time if the first decision about it is taken before the device is back to normal.], [%],
    [Recovery time], [S7: from the return of the link until the last message generated during the outage is decided. For Hybrid, also until its data is in the cloud.], [s],
  ),
  caption: [Metrics and measurement methods],
) <tab-metrics>

All processes share the clock of the computer, so timestamps from different processes can be subtracted. Duplicates are identified by their `message_id`, counted separately, and never increase delivery or throughput. Every table gives the mean and the sample standard deviation over the repetitions.

== Predictions from the model <sec-predictions>

The link model is simple enough to calculate the main Cloud-only results before the experiment. This gives us a reference: a large difference between prediction and measurement would reveal an error in the implementation. Pilot runs give an average packet of $s = 162$ bytes.

*Normal conditions (S1 to S3).* A transmission takes $8 times 162 \/ 10^6 = 1.3$ ms. The latency must be slightly above $20 + 1.3 = 21.3$ ms. With 100 devices the link is used at 13%, so the number of devices should have almost no effect. S4 should give slightly more than 201.3 ms.

*Loss (S5).* The Cloud-only delivery ratio should be close to 95%.

*Limited bandwidth (S6).* A transmission now takes $8 times 162 \/ 64000 = 20.25$ ms, so the link carries at most 49.4 messages per second, while the devices produce 100. The queue grows without limit. A message generated at time $t$ finds a queue that has been growing for $t + 10$ seconds, and waits about
$ W(t) = (100 - 49.4) / 49.4 dot (t + 10) approx 1.025 (t + 10) " seconds". $
It is decided before the end of the run, at 65 s, only if $t + W(t) < 65$, that is $t < 27$ s. The delivery ratio should therefore be $27 \/ 60 = 45%$, with an average latency close to 24 s for the messages that are decided.

*Disconnection (S7).* During 30 s, 3 000 messages are stored. Sending them takes $3000 times 1.296 "ms" = 3.89$ s, plus the propagation delay: the recovery time should be 3.91 s.

*Edge-only and Hybrid.* Their decisions do not use the link. Their latency should be the same in all scenarios, and only contain local transport and processing. With the seeds used, the filter forwards on average 17.9% of the measurements with 100 devices.

== Verification

Before the experiments, we checked the system at three levels. Automatic tests cover the rule, the filter, the buffer and the link model. Each run then checks itself: all messages must be accounted for, all decisions must equal the known truth of the dataset, and the devices and the network simulator must respect their schedule (99% of the actions less than 10 ms late). Finally, `check_results.py` compares the finished runs with the theory above. In 42 pilot runs, two for each combination, no check failed. These pilot runs are not part of the results.

*Rejected runs.* A run that fails the timing check is rejected and repeated with the same seed. The limit of 10 ms was fixed before the experiments. In the first pass, 23 of the 210 runs were rejected and one stopped because of an error in the shutdown of the MQTT library, after its measurements. Sixteen of the 23 were consecutive, in a period when the computer was idle and its screen went off. The probable cause is that the operating system makes its timers less precise in this state; we did not prove it. We repeated the 24 runs with the screen kept on, and all of them passed. The rejected runs are kept in `results/rejected/`.

*Corrected check.* The comparison with theory first ignored the short queue that forms on the link in S6 for Hybrid, and reported one valid run as too slow. We added the mean waiting time of a queue with random arrivals and constant service time to the expected value. The measurements were not changed.

= Results <sec-results>

#let graph(name, caption, width: 100%) = figure(image("/results/report/" + name + ".svg", width: width), caption: caption, placement: auto)

All values are means and standard deviations over 10 repetitions. The 210 runs pass all the checks of the previous section. No duplicate was observed, and every decision taken was correct.

== Comparison with the predictions

#figure(
  table(columns: (1fr, auto, auto), align: (left, right, right),
    table.header([*Cloud-only result*], [*Predicted*], [*Measured*]),
    [Latency in S1, S2, S3], [slightly above 21.3 ms], [26.8, 25.4, 24.7 ms],
    [Latency in S4], [slightly above 201.3 ms], [204.7 ms],
    [Delivery ratio in S5], [95%], [95.1%],
    [Throughput in S6], [49.4 msg/s], [49.4 msg/s],
    [Delivery ratio in S6], [45%], [45.0%],
    [Latency in S6, decided messages], [about 24 s], [24.1 s],
    [Recovery time in S7], [3.91 s], [3.92 s],
  ),
  caption: [Predictions of @sec-predictions and measurements],
) <tab-predictions>

The measurements agree with the model (@tab-predictions). The difference of 3 to 5 ms in latency is the time spent in the brokers, the programs and the operating system, which the model ignores.

== Latency

#table-latency
#graph("latency", [Mean end-to-end latency. Error bars: one standard deviation.])

Edge-only and Hybrid decide in less than 1 ms on average in all scenarios. Their differences are smaller than one standard deviation, so the two architectures are equivalent on this metric. Cloud-only needs about 25 ms under normal conditions and follows the delay of the link: 205 ms in S4.

The number of devices has little effect on Cloud-only between S1 and S3, because the link is used at 13% at most. The latency even decreases slightly, from 26.8 to 24.7 ms. A probable explanation is that a nearly idle computer wakes its programs less quickly; we did not verify it.

#graph("latency_over_time", [Latency during the first repetition of S6 and S7: median for each second of generation.]) <fig-time>

@fig-time shows two different ways of failing. In S6, the waiting time grows continuously: the first measured message already waits 10 s, and those generated after 27 s are not decided before the end. In S7, a message generated just after the cut waits 30 s, a message generated just before the return waits about 4 s, and the latency is normal again a few seconds later. S6 is a permanent overload, S7 a temporary one.

== Delivery and throughput

#table-delivery
#graph("throughput", [Throughput. S1 and S2 have fewer devices.])

Cloud-only loses decisions in two scenarios. In S5, 4.9% of the messages disappear on the link. In S6, 55% are still waiting at the end; they are late rather than lost, but useless for a rapid reaction. In S7, the buffer of the gateway saves all messages. Edge-only and Hybrid take all their decisions in all scenarios.

For Hybrid, the arrival of data in the cloud must be examined separately. It suffers from S5 in the same way: only 95.1% of the forwarded messages arrive. In S6, on the other hand, all of them arrive, because the filter keeps the load below the capacity of the link.

== Incidents noticed in time

A delivery ratio of 100% does not guarantee that the application is useful: a decision can arrive too late. @fig-viewer shows such a situation in our 3D viewer, and the following table measures it.

#table-alarms

In S7, Cloud-only delivers all the messages, but notices only 60.5% of the incidents before they end. In S6, it notices almost none. In S5, losing 5% of the messages has nearly no effect (99.8%), because an incident lasts several seconds and the next message replaces the lost one.

#figure(placement: auto, image("images/viewer_cut.png", width: 92%),
  caption: [S7 at 42 s, first repetition, in the 3D viewer. Red zones need action and nobody knows; blue zones were noticed. Each box is ten stored messages. The viewer replays measured data; the plants, vents and hardware are illustration.]) <fig-viewer>

== Network overhead

#table-overhead
#graph("overhead", [Traffic from gateway to cloud in 60 s.])

Hybrid sends 192 kB in S3 where Cloud-only sends 972 kB, that is 80% less. It forwards about 18% of the measurements, and its messages are a little longer because they contain the detected events. The value varies more between repetitions, because it depends on the data. In S6, Cloud-only sends 480 kB, which is exactly the capacity of the link during 60 s. The traffic between devices and gateway is the same in the three architectures: 960 kB with 100 devices.

== Processor and memory

#graph("cpu", [Processor use of the gateway and of the cloud service.])
#graph("memory", [Memory of the gateway and of the cloud service.])

In S3, the gateway uses 1.9% of a core in Edge-only, 2.7% in Hybrid and 3.5% in Cloud-only. This order may be surprising: the gateway works most where it decides nothing. Receiving and sending a message through MQTT costs more than evaluating our simple rule. For the same reason, the cloud service uses 0.9% in Hybrid and 2.4% in Cloud-only. The standard deviations are large, about a quarter of the values, so only the clear differences should be interpreted.

Memory is between 14 and 21 MB everywhere, with a deviation of about 3 MB. It is mostly the Python interpreter itself, and does not separate the architectures clearly.

== Recovery after the disconnection

After the return of the link, Cloud-only needs 3.92 s to decide the 3 000 waiting messages. Edge-only and Hybrid have no waiting decision. Hybrid has less data to send, so the cloud is up to date after 0.79 s, five times earlier than with Cloud-only.

== Detailed results by scenario

#table-s1
#table-s2
#table-s3
#table-s4
#table-s5
#table-s6
#table-s7

= Comparative analysis and discussion <sec-discussion>

== The place of the decision matters more than the load

Our first question concerned latency and reliability. The results show a simple principle: a decision inherits the defects of every link it depends on. The Cloud-only decision depends on the wide-area link, so each degraded scenario degrades it. The decisions of Edge-only and Hybrid do not, so no scenario affects them. In contrast, multiplying the number of devices by ten changes almost nothing as long as the link has free capacity.

This independence is partly a consequence of our assumption of a perfect local network (@sec-choices). What we measured is not that the edge is always reliable, but that it is independent of the wide-area network.

== Not all network defects are equal

For Cloud-only, the four degraded scenarios have very different consequences:

- *Delay (S4)* is harmless here. A reaction after 205 ms is sufficient for a greenhouse, and all incidents are noticed. It would not be sufficient to stop a machine.
- *Random loss (S5)* has little effect when measurements are frequent, because the next one compensates for the lost one. It would matter for a unique message, such as a button press.
- *Disconnection (S7)* is serious but temporary. The buffer protects the data, not the reaction: all messages arrive, but 40% of the incidents are noticed too late.
- *Insufficient bandwidth (S6)* is the worst case. The system does not slow down a little: beyond the capacity, the queue grows without end. A buffer does not help, it only hides the problem.

The delivery ratio alone would classify S5 as worse than S7 for Cloud-only (95% against 100%). For the application, the opposite is true. The metrics must therefore be read together.

== What Hybrid gains, and what it costs

Hybrid reacts as fast as Edge-only and gives the cloud the events and the main changes with 80% less traffic than Cloud-only. This reduction does more than save bandwidth: in S6, it is the difference between a link that is overloaded and one that is used at about 40%.

It has three costs. The cloud receives a filtered view: small variations are missing, which could be a problem for a precise analysis. The gateway is more complex, because it must validate, decide, filter and store. Finally, the cloud copy still depends on the link: in S5, it loses 5% of the forwarded messages, including events that the site has already handled.

== Which architecture for which situation

#figure(
  table(columns: (1fr, auto, 1.4fr), align: left,
    table.header([*Situation*], [*Choice*], [*Reason*]),
    [Reaction needed even without network; no central use of the data], [Edge-only], [Same latency as Hybrid, no traffic, simplest gateway],
    [Rapid reaction, and history or supervision of several sites], [Hybrid], [Local decision and useful data in the cloud with 80% less traffic],
    [Reliable and sufficient link; all raw data needed; no urgent reaction], [Cloud-only], [Complete data and logic in one place, easier to update],
    [Slow or expensive link], [Edge-only or Hybrid], [Cloud-only collapses beyond the capacity of the link],
  ),
  caption: [Recommended architecture by situation],
)

For the greenhouse of our example, Hybrid is the best compromise: the vents open without waiting for the network, and the history remains available.

= Limitations and threats to validity

*The network is a model.* The delay is constant, losses are independent and the link has no other users. Real networks have variable delay and losses that come in bursts. The model also works on complete messages, whereas a real network loses packets, which TCP would retransmit.

*Everything runs on one computer.* The processes share its processor, so they can disturb each other. The local latency, below one millisecond on average, depends partly on the scheduling of the operating system. Differences of a fraction of a millisecond between Edge-only and Hybrid should not be interpreted. A real gateway would also be slower than this computer, so the processor results compare the architectures but do not predict the load of real equipment.

*The local network is ideal.* We assume a perfect link between sensors and gateway (@sec-choices). If this link were poor, the three architectures would all suffer, and the advantage of Edge-only would be smaller.

*The gateway never fails.* It is a single point of failure in the three architectures. Our scenarios do not measure this risk, which is more serious when the gateway also takes the decisions.

*Latency covers only decided messages.* In S6, more than half of the Cloud-only messages are still waiting when the run ends. Their final latency is unknown, so the average latency is optimistic and must be read together with the delivery ratio.

*The run length influences S6.* The queue grows for as long as the run lasts. The values of S6 describe a run of this length, not a stable state.

*The decision is simple.* The rule examines one measurement at a time. A decision that needs data from several sites, or a large model, could favour the cloud. The latency also ends at the decision: the return of a command to an actuator, which would add one more delay to Cloud-only, is not included.

*Overhead is partial.* We count PUBLISH packets, but not acknowledgements or TCP/IP headers. The relative comparison remains valid for messages of similar size, but the real traffic would be higher.

*No physical measurement.* This is a software simulation. It says nothing about radio energy or the accuracy of real sensors.

= Conclusion and possible improvements

We built a simulation in which real MQTT messages cross a controlled network, and compared three places for the same decision in 210 runs. The measurements agree with the values calculated in advance, which gives confidence in the implementation.

The answers to our three questions are the following. First, the decision is as reliable as the links it depends on: at the edge, it takes less than 1 ms on average in all scenarios; in the cloud, it takes 25 ms in good conditions, 24 s when the bandwidth is insufficient, and up to 30 s during a disconnection. Second, Hybrid reduces the traffic to the cloud by 80% compared with Cloud-only, and the processor cost comes mainly from the messages exchanged, not from the decision. Third, no architecture is the best everywhere: Edge-only suits an isolated site, Cloud-only suits complete data on a reliable link, and Hybrid suits applications that need both a rapid reaction and a central history.

The most useful lesson for us is about measurement. After a disconnection, Cloud-only delivers 100% of its messages and still misses 40% of the incidents. A system can lose nothing and be useless at the moment when it is needed.

Several extensions would complete this work:

- *Batching or compression.* Grouping several measurements in one message, or using a compact format instead of JSON, would reduce the load that saturates the link in S6.
- *Priority for events.* After an outage, sending events before ordinary measurements would let the cloud see what matters first.
- *Retransmission.* Enabling it in S5 would show the price of a complete delivery in delay and traffic.
- *Other QoS levels.* QoS 0 and QoS 2 could be compared under the same scenarios.
- *Real devices.* A few microcontrollers and a small gateway would show how far the simulation is from reality.

#bibliography("references.bib", title: "References", style: "ieee")

#set heading(numbering: none)
= Appendix: reproducing the experiments

```
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m pytest                                        # logic tests
python run.py --scenarios S7 --archs hybrid --reps 1    # one experiment, about 80 s
python run.py                                           # all 210 runs, about 4.6 h
python check_results.py                                 # comparison with theory
python report.py                                        # tables and graphs
```

Mosquitto must be installed. The seeds are 1001 to 1010, for repetitions 1 to 10. Running the same repetition again replays the same dataset and loses the same messages; the timings vary slightly.
