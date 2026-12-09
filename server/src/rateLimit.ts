// Token bucket sederhana per pemain per jenis pesan.
export class RateLimiter {
  private buckets = new Map<string, { tokens: number; at: number }>();
  constructor(private limits: Record<string, { perSec: number; burst: number }>) {}

  allow(key: string, type: string): boolean {
    const lim = this.limits[type] ?? this.limits.default;
    const k = `${key}:${type}`;
    const now = Date.now();
    const b = this.buckets.get(k) ?? { tokens: lim.burst, at: now };
    b.tokens = Math.min(lim.burst, b.tokens + ((now - b.at) / 1000) * lim.perSec);
    b.at = now;
    if (b.tokens < 1) {
      this.buckets.set(k, b);
      return false;
    }
    b.tokens -= 1;
    this.buckets.set(k, b);
    return true;
  }

  forget(key: string): void {
    for (const k of this.buckets.keys()) if (k.startsWith(`${key}:`)) this.buckets.delete(k);
  }
}
