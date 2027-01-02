// Stable scene keys are also save checkpoints. The v1 chapter counter used to
// include unrelated races and jobs, so it cannot identify an Act 1 clear.
const chapters = [
  [
    'Naya Shehar',
    {
      train: 'On the train',
      notification: 'A message',
      smile: 'A familiar face',
      flashback: 'Flashback',
      arrival: 'Patna Junction',
      walkToAuto: 'Auto stand',
      autoRide: 'Across Patna',
      mamaArrival: 'Mamaji’s house',
      bulletRide: 'Ride to Digha',
      chaiEnding: 'Chai',
      convoy: 'Marine Drive',
    },
  ],
  [
    'Apni Kamai',
    { twoWeeks: 'Digha', mandir: 'Mahavir Mandir', firstShift: 'First order', eveningShift: 'Evening shift' },
  ],
  [
    'Raat Ka Haadsa',
    {
      lastOrder: 'Last delivery',
      rideHome: 'Marine Drive',
      confrontation: 'The blue car',
      assault: '11:30 PM',
      morningAfter: 'Digha',
      thana: 'Digha Police Station',
    },
  ],
];
export const checkpoints = new Map(
  chapters.flatMap(([title, scenes], i) =>
    Object.entries(scenes).map(([id, detail]) => [id, { title, detail, number: i + 1 }])
  )
);

export function resumeAct(s) {
  if (s.run?.id === 'arrival' && checkpoints.has(s.run.scene)) return s.run.scene;
  if (s.act1Complete === true) return null;
  if (s.run?.id === 'arrival') return 'train';
  return s.records.arrival?.wins || s.chapter > 0 ? 'convoy' : null;
}

// Credited on leaving each shift, in the same save as the next checkpoint.
export const earnings = {
  firstShift: { next: 'eveningShift', amount: 48 },
  eveningShift: { next: 'lastOrder', amount: 612 },
  lastOrder: { next: 'rideHome', amount: 824 },
};
