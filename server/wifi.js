import { networkInterfaces } from 'node:os';

// This computer's address on the WiFi, for the link friends open. VPNs and virtual machines have addresses too: skip them.
export function wifi(nets = networkInterfaces()) {
  const real = Object.entries(nets).filter(([n]) => !/^(lo|utun|tun|tap|ppp|ipsec|wg|tailscale|docker|br-|bridge|veth|vmnet|vbox|virbr|awdl|llw|anpi|vEthernet)/i.test(n))
    .flatMap(([n, l]) => l.filter(a => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map(a => [/^(en0|wl|wi-?fi)/i.test(n) ? 0 : 1, a.address]));
  return real.sort((a, b) => a[0] - b[0])[0]?.[1] ?? null;
}
