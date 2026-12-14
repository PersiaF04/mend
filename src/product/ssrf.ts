/**
 * Outbound guard for "test connection" (#366): Mend's server calls a URL a user typed,
 * so the host must be public. Names are resolved and every address is checked;
 * IPv4-mapped IPv6 is checked as IPv4. Redirects stay off at the fetch.
 */
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

export type Resolve = (host: string) => Promise<string[]>;

export const resolveAll: Resolve = async (host) => (await lookup(host, { all: true, verbatim: true })).map((a) => a.address);

const blocked = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) blocked.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["64:ff9b::", 96], ["2002::", 16]] as const) blocked.addSubnet(net, bits, "ipv6");

/** The IPv4 inside an IPv4-mapped IPv6 address (`::ffff:a.b.c.d` or `::ffff:7f00:1`), else undefined. */
function mappedV4(ip: string): string | undefined {
  const m = /^::ffff:(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/i.exec(ip);
  if (!m) return undefined;
  if (m[1]) return m[1];
  const n = (parseInt(m[2]!, 16) << 16) | parseInt(m[3]!, 16);
  return [24, 16, 8, 0].map((s) => (n >>> s) & 255).join(".");
}

export function isPrivateAddress(ip: string): boolean {
  const v4 = mappedV4(ip);
  if (v4) return blocked.check(v4, "ipv4");
  const kind = isIP(ip);
  return kind === 0 || blocked.check(ip, kind === 4 ? "ipv4" : "ipv6");
}

const LOCAL_NAME = /(^|\.)(localhost|local|internal|localdomain|home\.arpa)$|^metadata(\.|$)/i;

/** True when every address `url`'s host resolves to is public. Never throws. */
export async function isPublicUrl(url: string, resolve: Resolve = resolveAll): Promise<boolean> {
  let host: string;
  try {
    host = new URL(url).hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  } catch {
    return false;
  }
  if (!host || LOCAL_NAME.test(host)) return false;
  if (isIP(host)) return !isPrivateAddress(host);
  try {
    const addrs = await resolve(host);
    return addrs.length > 0 && addrs.every((a) => !isPrivateAddress(a));
  } catch {
    return false;
  }
}
