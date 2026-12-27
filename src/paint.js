// Who paints the picture. On a computer whose browser has WebGPU this is src/webgpu.js; everywhere else it stays null and
// the older WebGL shaders, written next to each material, do the work.
export const paint = { gpu: null };
