// Compile from the project folder, after report.py:  typst compile --root . presentation/slides.typ
#set document(title: "Edge-Cloud Intelligence for IoT", author: ("BECHAR Walid", "BENALIA Mohamed"))
#set page(width: 32cm, height: 18cm, margin: (x: 1.8cm, top: 1.5cm, bottom: 1.3cm), numbering: "1", number-align: right)
#set text(lang: "en", size: 20pt, font: "Helvetica Neue")
#set par(leading: 0.7em)
#set list(spacing: 0.9em)
#set table(stroke: (x: none, y: 0.6pt + luma(200)), inset: 9pt)
#let slide(title, body) = page[#text(size: 29pt, weight: "bold", title) #v(0.3em) #body]
#let graph(name, ..args) = align(center, image("/results/report/" + name + ".svg", ..args))
#let shot(name, ..args) = align(center, image("/report/images/" + name + ".png", ..args))
#let note(body) = text(size: 16pt, fill: luma(90), body)

#page(numbering: none)[
  #note[USTHB, 5th Year Software Engineering, IoT module, 2026/2027]
  #v(1fr)
  #text(size: 42pt, weight: "bold")[Edge-Cloud Intelligence for IoT]

  #text(size: 24pt)[Where should an IoT decision be taken?]
  #v(1fr)
  BECHAR Walid, BENALIA Mohamed
]

#slide[A simple rule, a difficult question][
  #grid(columns: (1fr, 1.25fr), gutter: 1cm,
    [
      A greenhouse with 100 sensors, one measurement per second each.

      *Rule:* above 35 °C or 85% humidity, raise an alarm.

      *Question:* where should this rule run?
      - in the cloud
      - on the gateway, next to the sensors
      - on both
    ],
    shot("viewer_edge", width: 100%))
]

#slide[Three architectures, same data, same rule][
  #table(columns: (auto, 1fr, 1fr), align: left,
    table.header([], [*Who decides*], [*What crosses the internet*]),
    [*Cloud-only*], [The cloud], [Every measurement],
    [*Edge-only*], [The gateway], [Nothing],
    [*Hybrid*], [The gateway], [Events, main changes, and at least one message every 10 s])
  #v(0.5em)
  In Hybrid, the gateway forwards about 18% of the measurements.
]

#slide[Real messages, controlled network][
  #let b(t, c: luma(240)) = box(fill: c, stroke: 0.7pt + luma(120), radius: 4pt, inset: 11pt, align(center, text(size: 17pt, t)))
  #v(0.6em)
  #align(center, grid(columns: 7, column-gutter: 9pt, align: horizon,
    b[Devices], [→], b[Edge broker\ + gateway], [→], b(c: rgb("#ffe2a8"))[Network simulator\ delay, loss, bandwidth, cut], [→], b[Cloud broker\ + cloud service]))
  #v(0.6em)
  - Python programs in separate processes, two Mosquitto brokers, MQTT QoS 1
  - Network defects apply only between the gateway and the cloud
  - During a cut, the gateway stores messages and sends them later
]

#slide[Seven scenarios, 210 runs][
  #set text(size: 18pt)
  #table(columns: (auto, 1fr, auto), align: left, inset: 7pt,
    table.header([], [*Scenario*], [*Devices*]),
    [S1, S2, S3], [Normal network: 20 ms, 1 Mbit/s], [10, 50, 100],
    [S4], [High latency: 200 ms], [100],
    [S5], [Message loss: 5%], [100],
    [S6], [Limited bandwidth: 64 kbit/s], [100],
    [S7], [Connection cut for 30 s], [100])
  7 scenarios × 3 architectures × 10 repetitions, 60 s measured after a 10 s warm-up.

  Same seeds for all, one run at a time. 24 runs were repeated: 23 failed our timing check, one stopped at shutdown.
]

#slide[Results agree with the theory][
  #set text(size: 18pt)
  #table(columns: (1fr, auto, auto), align: (left, right, right), inset: 8pt,
    table.header([*Cloud-only*], [*Calculated before*], [*Measured*]),
    [Latency, normal network (S3)], [a little above 21.3 ms], [24.7 ms],
    [Latency, S4], [a little above 201.3 ms], [204.7 ms],
    [Delivery, S5], [95%], [95.1%],
    [Delivery, S6], [45%], [45.0%],
    [Recovery, S7], [3.91 s], [3.92 s])
  The extra 3 to 5 ms is the time spent in the brokers and programs.
]

#slide[At the edge, the network no longer matters][
  #graph("latency", height: 10.4cm)
  Edge-only and Hybrid: below 1 ms on average. Cloud-only: from 25 ms to 24 s.
]

#slide[Two ways to fail][
  #graph("latency_over_time", height: 9.2cm)
  - *S6:* the queue grows without end. 55% of the messages are not decided in time.
  - *S7:* up to 30 s of waiting, then normal again after 3.92 s.
]

#slide[100% delivered, and still too late][
  #grid(columns: (1.55fr, 1fr), gutter: 0.9cm,
    shot("viewer_cut", width: 100%),
    [
      During the cut (S7), Cloud-only delivers *100%* of its messages.

      It notices only *60.5%* of the incidents before they end.

      Edge-only and Hybrid notice *100%*.
    ])
  #note[Our 3D viewer replays measured data. Plants, vents and hardware are illustration.]
]

#slide[Hybrid: 80% less traffic than Cloud-only][
  #graph("overhead", height: 10.8cm)
  In S6, this is the difference between an overloaded link and one used at 40%.
]

#slide[Processor: messages cost more than decisions][
  #graph("cpu", height: 9.6cm)
  The gateway works most in Cloud-only, where it decides nothing: it must forward everything. The variation between runs is large.
]

#slide[Which architecture to choose?][
  #table(columns: (1fr, auto), align: left,
    table.header([*Situation*], [*Choice*]),
    [Isolated site, no central use of the data], [*Edge-only*],
    [Rapid reaction and central history], [*Hybrid*],
    [Reliable link, all raw data needed, nothing urgent], [*Cloud-only*])
  #v(0.4em)
  For our greenhouse: *Hybrid*. The cost is a filtered view in the cloud and a more complex gateway.
]

#slide[Limits and next steps][
  #grid(columns: (1fr, 1fr), gutter: 1.2cm,
    [*Limits*
      - The network is a model, and all runs on one computer
      - The local network is assumed perfect
      - The gateway never fails
    ],
    [*Next steps*
      - Send events first after a cut
      - Group or compress messages
      - Test on real devices
    ])
]

#page[
  #v(1fr)
  #text(size: 34pt, weight: "bold")[A system can lose nothing\ and still be useless when it is needed.]
  #v(0.6em)
  #text(size: 24pt)[Decide close to the sensors. Send the cloud what matters.]
  #v(1fr)
  Demonstration, then questions.
]
