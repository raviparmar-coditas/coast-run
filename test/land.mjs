// Reads a real road's heights from disk, the way the browser reads them from the server.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { COURSES } from '../src/courses.js';
import { makeLand, unpack } from '../src/land.js';

export function readLand(track) {
  return track.land ??= makeLand(track, unpack(gunzipSync(readFileSync(new URL(`../assets/land/${track.id}.bin`, import.meta.url))), COURSES[track.id].line));
}
