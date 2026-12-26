// How hard a race is. Normal is the game as it was first tuned; the others are measured against it.
// pace, bold: the rivals' speed on straights and in bends, times this. wait, chase: how much they ease off when ahead of you and push when behind.
// mean: how soon each kicks you unprovoked, at least and times. angry: how quickly they hit back. sting: how near to hitting back your blow brings them at once, times this. tell: seconds you see a swing coming. harm: how much a hit hurts you.
// cars: the most there are around you at once.
export const LEVELS = {
  easy: { name: 'Easy', about: 'Slower rivals who only hit back, few cars', pace: .87, bold: .98, wait: .24, chase: .12, mean: [0, 0], angry: .6, sting: .2, tell: .85, harm: .7, cars: 2 },
  normal: { name: 'Normal', about: 'A fair race', pace: 1, bold: 1, wait: .16, chase: .16, mean: [0, 1], angry: 1.1, sting: 1, tell: .6, harm: 1, cars: 4 },
  hard: { name: 'Hard', about: 'Fast rivals who all want a fight, busy road', pace: 1.15, bold: 1.02, wait: .15, chase: .28, mean: [.8, 2], angry: 2.2, sting: 1, tell: .5, harm: 1.4, cars: 6 },
};
export const levelId = id => typeof id === 'string' && Object.hasOwn(LEVELS, id) ? id : 'normal';
