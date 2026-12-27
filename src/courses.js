// The roads. Pure data, shared with the server. How each one's land is shaped is in track.js, how it looks in world.js.
//
// segments: [length m, radius m (+ right, - left, 0 straight), grade]. The last four lie past the finish.
// line: instead of segments, a road that really exists, baked by tools/bake_road.py.
// places: from here on, the land is like this on the left and on the right (kinds are in track.js); before the first one it is sea left, hill right.
// arches: [from, to] the road goes through rock: a tunnel if long. falls: [s, side] water comes down beside the road.
// ramps: [s, d] of the wooden ramps. At the edges, on straights, with room to land.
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
    cans: [[290, -1.9], [470, 3.3], [1130, 1.6], [1512, 3.3], [1760, 2.6], [1930, -1.9]], ramps: [[448, 3.7], [770, -3.7], [1200, 3.7], [1700, -3.7], [1926, 3.7]],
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
    cans: [[320, 3.3], [545, -1.9], [830, 1.6], [1190, 3.3], [1560, 2.6], [1835, -1.9]], ramps: [[480, 3.7], [760, -3.7], [1230, 3.7], [1686, -3.7], [2000, 3.7]],
  },
  sunset: {
    name: 'Sunset Point', about: 'A ridge with the sea on both sides, then right round the bay', lift: 9,
    segments: [
      [150, 0, .08], [110, 95, .08], [60, 0, .09], [110, -80, .08], [230, 0, .11], [70, -120, .09], [70, 120, .09], [120, 0, .10],
      [300, -92, .085], [110, 0, .10], [80, 60, .08], [50, 0, .08], [150, 85, .08], [130, 0, .11],
      [80, -55, .08], [40, 0, .08], [80, 62, .08], [140, 0, .10], [150, -90, .08], [210, 0, .06],
      [140, -160, .02], [160, 0, .02], [160, 160, .02], [200, 0, .02],
    ],
    places: [[415, 'fall', 'fall'], [915, 'cliff', 'rise'], [1290, 'fall', 'rise'], [1625, 'rise', 'fall'], [2085, 'fall', 'fall']], arches: [[628, 642], [2042, 2054]],
    cans: [[455, 2.6], [806, -1.9], [1246, 3.3], [1622, 1.6], [1962, 2.6], [2268, -1.9]], ramps: [[268, 3.7], [520, -3.7], [1250, -3.7], [1650, 3.7], [2000, -3.7]],
  },
  island: {
    name: 'Palm Island', about: 'Jungle, a waterfall gorge, then out across the lagoon', lift: 4.7,
    segments: [
      [130, 0, .07], [70, -50, .08], [30, 0, .08], [75, 48, .08], [90, 0, .10], [80, -52, .08], [25, 0, .08], [80, 50, .08],
      [120, 0, .10], [170, 70, .08], [60, 0, .09], [80, -55, .08], [100, 0, .10], [190, -75, .08],
      [70, 0, .08], [70, 60, .07], [25, 0, .07], [80, -60, .07], [200, 0, .06], [130, 120, .055], [120, 0, .055], [130, -120, .055], [170, 0, .05],
      [140, 160, .012], [160, 0, .012], [160, -160, .012], [200, 0, .012],
    ],
    places: [[70, 'flat', 'flat'], [585, 'wall', 'wall'], [728, 'fall', 'rise'], [1105, 'cliff', 'rise'], [1530, 'fall', 'fall']], falls: [[640, 1], [682, -1], [1050, 1]], arches: [[1318, 1330]],
    cans: [[322, 2.6], [596, -1.9], [882, 3.3], [1022, 1.6], [1562, 2.6], [1890, -1.9]], ramps: [[336, 3.7], [1048, -3.7], [1700, 3.7], [2000, -3.7]],
  },
  cliffs: {
    name: 'Green Cliffs', about: 'The dragon’s back, a tunnel through the rock and a deep gorge', lift: 58,
    segments: [
      [150, 0, .08], [80, 58, .08], [60, 0, .09], [75, -60, .08], [210, 0, .12], [80, 75, .09], [60, 0, .09], [230, -84, .085],
      [220, 0, .115], [90, 80, .08], [110, 0, .11], [130, 85, .085], [170, 0, .11], [75, -48, .08], [30, 0, .08], [75, 48, .08], [30, 0, .08], [75, -50, .08],
      [150, 0, .11], [150, 78, .085], [60, 0, .09], [120, -70, .08], [170, 0, .06],
      [140, 160, .02], [160, 0, .02], [160, -160, .02], [200, 0, .02],
    ],
    places: [[290, 'cliff', 'cliff'], [650, 'cliff', 'rise'], [962, 'wall', 'wall'], [1130, 'cliff', 'rise'], [1590, 'wall', 'wall'], [1970, 'cliff', 'cliff']], arches: [[468, 480], [985, 1110], [1740, 1752]],
    cans: [[372, -1.9], [520, 3.3], [956, 1.6], [1306, 2.6], [1606, -1.9], [2060, 3.3]], ramps: [[420, 3.7], [1296, -3.7], [1550, 3.7], [2010, -3.7]],
  },
  tuna: {
    name: 'Tuna Canyon', about: 'A real road in California, steep and twisty, down to the sea', line: TUNA,
    cans: [[446, 2.6], [1010, 3.3], [1190, -1.9], [1360, 1.6], [1700, 2.6], [2145, 1.6]], ramps: [[1060, 3.7], [1160, -3.7], [1400, -3.7], [2272, 3.7]],
  },
};
export const AFTER_FINISH = 4;
export const courseId = id => typeof id === 'string' && Object.hasOwn(COURSES, id) ? id : 'coast';
