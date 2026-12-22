// The guided story: one idea per step. Numbers come from the measured runs, never from this text.
//   run: scenario   from, to: replay seconds   speed   show: visible greenhouses   focus: greenhouse, or null for all
//   siteOnly: hide the server and the internet link
//   text: shown at once   after(stats, summaries): shown when the replay reaches `to`
export const STEPS = [
  { run: 'S3', from: 2, to: 60, speed: 0.5, show: [0], focus: 0, siteOnly: true, labels: ['sensor'],
    title: 'A greenhouse with 100 sensors',
    text: 'Every sensor measures its zone once per second and sends a message. The yellow dots are those messages.' },
  { run: 'S3', from: 8, to: 60, speed: 0.5, show: [0], focus: 0, siteOnly: true, labels: ['sensor', 'zone'],
    title: 'Sometimes a zone gets too hot or too humid',
    text: 'Then somebody must notice and open the roof vents, before the plants suffer. The question of this project: which computer should notice?' },
  { run: 'S3', from: 8, to: 60, speed: 0.5, show: [0], focus: 0, tags: true, labels: ['gateway', 'cloud', 'link'],
    title: 'Option 1: a server far away decides',
    text: 'This is Cloud-only. Every message crosses the internet, and the server raises the alarm. Follow the red dots: they carry the alarms.' },
  { run: 'S3', from: 8, to: 60, speed: 0.5, show: [1], focus: 1, tags: true, labels: ['gateway', 'cloud'],
    title: 'Option 2: a small computer on site decides',
    text: 'This is Edge-only. The gateway next to the greenhouse raises the alarm itself. Nothing goes to the internet.' },
  { run: 'S3', from: 8, to: 60, speed: 0.5, show: [2], focus: 2, tags: true, labels: ['gateway', 'cloud', 'link'],
    title: 'Option 3: both work together',
    text: 'This is Hybrid. The gateway raises the alarm, then sends only the important messages to the server.' },
  { run: 'S3', from: 5, to: 60, speed: 1, show: [0, 1, 2], focus: null, tags: true,
    title: 'With good internet, all three work',
    text: 'Same sensors, same weather, three options. Blue means the alarm was raised and the vents are open. So does the choice matter?' },
  { run: 'S7', from: 17, to: 42, speed: 2, show: [0, 1, 2], focus: null, tags: true,
    title: 'Now we cut the internet for 30 seconds',
    text: 'Watch the greenhouse on the left.',
    after: s => `On the left, ${s[0].unseen} zones are red: they need help and nobody knows. ${s[0].waiting} messages are stuck; each box is 10 of them. The other two still react.` },
  { run: 'S7', from: 42, to: 60, speed: 1, show: [0, 1, 2], focus: null, tags: true,
    title: 'The internet comes back',
    text: 'The stuck messages finally reach the server.',
    after: (s, r) => `Nothing was lost, but it was late: Cloud-only raised only ${r[0].inTime} of ${r[0].incidents} alarms while they still mattered. The other two raised ${r[1].inTime} and ${r[2].inTime}.` },
  { run: 'S6', from: 15, to: 50, speed: 3, show: [0, 1, 2], focus: null, tags: true,
    title: 'What if the internet is just very slow?',
    text: 'The line now carries only 64 kbps. Cloud-only sends more than that, so its messages queue up.',
    after: (s, r) => `The queue never empties. Cloud-only raised ${r[0].inTime} of ${r[0].incidents} alarms in time. Hybrid sends less, so the same line is enough for it.` },
  { run: 'S7', from: 60, to: 60, speed: 1, show: [0, 1, 2], focus: null, tags: true, verdict: true,
    title: 'So which one is best?', text: 'It depends on what you need. That is the conclusion of the project.' },
];

export function verdict(summaries) {
  const times = Math.round(summaries[0].sent / summaries[2].sent);
  const rows = [
    ['Cloud-only', 'The server receives all the data.', 'Blind when the internet fails or is too slow.'],
    ['Edge-only', 'Reacts at once, even without internet.', 'The server keeps no data.'],
    ['Hybrid', `Reacts at once, and sends about ${times} times less data than Cloud-only.`, 'More complex. The server gets only part of the data.'],
  ];
  return `<div class="verdict">${rows.map(([name, good, bad]) =>
    `<div><h3>${name}</h3><p class="good">${good}</p><p class="bad">${bad}</p></div>`).join('')}</div>`;
}
