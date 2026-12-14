import { test } from "node:test";
import assert from "node:assert/strict";
import { isPrivateAddress, isPublicUrl } from "./ssrf.ts";

const dns = (map: Record<string, string[]>) => async (host: string) => {
  if (!map[host]) throw new Error("ENOTFOUND");
  return map[host];
};

test("#366: private, loopback, link-local, CGNAT and mapped addresses are private", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.31.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0",
    "198.18.0.1", "224.0.0.1", "::1", "::", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe", "64:ff9b::7f00:1"]) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  for (const ip of ["93.184.216.34", "203.0.113.10", "2606:4700::1111", "::ffff:5db8:d822"]) assert.equal(isPrivateAddress(ip), false, ip);
});

test("#366: literals, local names and names that resolve inward are refused", async () => {
  const resolve = dns({ "acme.app.n8n.cloud": ["93.184.216.34"], "evil.example": ["169.254.169.254"], "mixed.example": ["93.184.216.34", "10.0.0.5"], "v6.example": ["::ffff:10.0.0.1"] });
  assert.equal(await isPublicUrl("https://acme.app.n8n.cloud/api/v1/workflows", resolve), true);
  for (const url of ["https://[::ffff:127.0.0.1]/", "https://[::1]/", "https://127.1/", "https://2130706433/", "https://metadata.google.internal/",
    "https://foo.localhost/", "https://localhost./", "https://evil.example/", "https://mixed.example/", "https://v6.example/", "https://unknown.example/", "not a url"]) {
    assert.equal(await isPublicUrl(url, resolve), false, url);
  }
});
