// The roads. Pure data, shared with the server. How each one's land is shaped is in track.js, how it looks in world.js.
//
// segments: [length m, radius m (+ right, - left, 0 straight), grade]. The last four lie past the finish.
// line: instead of segments, a road that really exists, baked by tools/bake_road.py.
// cans: [s, d] of the blue canisters. Each lies at the start of a straight, so there is room to use it. Below zero is the oncoming lane.
import { TUNA } from './tuna.js';

export const COURSES = {
  coast: {
    name: 'Coast', about: 'Sunny cliffs above the sea', lift: 12,
    segments: [
      [170, 0, .06], [90, 90, .08], [60, 0, .08], [110, -80, .08], [80, 0, .09],
      [70, 55, .08], [50, 0, .08], [90, -60, .08], [150, 0, .105], [80, 48, .08],
      [50, 0, .07], [95, -50, .08], [130, 0, .10], [130, 110, .09], [60, 0, .08],
      [75, -45, .07], [80, 0, .08], [70, 45, .08], [160, 0, .10], [100, -90, .08],
      [90, 0, .08], [90, 70, .07], [170, 0, .05],
      [140, -130, .02], [160, 0, .02], [160, 140, .02], [200, 0, .02],
    ],
    cans: [[290, -1.9], [470, 3.3], [1130, 1.6], [1512, 3.3], [1760, 2.6], [1930, -1.9]],
  },
  mountain: {
    name: 'Mountains', about: 'Misty pines, steep and twisty', lift: 150,
    segments: [
      [120, 0, .08], [75, 50, .10], [40, 0, .09], [80, -48, .10], [50, 0, .10],
      [85, 47, .09], [90, 0, .115], [80, -55, .10], [30, 0, .09], [70, 50, .10],
      [110, 0, .12], [95, -50, .09], [60, 0, .10], [80, 60, .11], [30, 0, .10],
      [85, -50, .10], [130, 0, .12], [80, 47, .09], [50, 0, .10], [90, -60, .11],
      [40, 0, .10], [80, 52, .10], [100, 0, .12], [75, -46, .09], [60, 0, .10],
      [90, 80, .10], [80, 0, .10], [80, -55, .10], [170, 0, .06],
      [140, 130, .02], [160, 0, .02], [160, -140, .02], [200, 0, .02],
    ],
    cans: [[320, 3.3], [545, -1.9], [830, 1.6], [1190, 3.3], [1560, 2.6], [1835, -1.9]],
  },
  tuna: {
    name: 'Tuna Canyon', about: 'A real road in California, steep and twisty, down to the sea', line: TUNA,
    cans: [[446, 2.6], [1010, 3.3], [1190, -1.9], [1360, 1.6], [1700, 2.6], [2145, 1.6]],
  },
};
export const AFTER_FINISH = 4;
export const courseId = id => typeof id === 'string' && Object.hasOwn(COURSES, id) ? id : 'coast';
