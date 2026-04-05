export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const net = await import('net')
    // Disable Happy Eyeballs (RFC 8305). Node v20+ cancels IPv4 connections
    // after 250ms to try IPv6, which fails immediately in WSL2 (no IPv6 route).
    // This reverts to pre-v20 behaviour: connect to first DNS result with a
    // normal timeout.
    net.setDefaultAutoSelectFamily(false)
  }
}
