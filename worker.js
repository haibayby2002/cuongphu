// Đếm lượt truy cập cho cuongphu.com. Các trang web vẫn là file tĩnh; chỉ /api/* chạy qua đây.
import { DurableObject } from 'cloudflare:workers';

const DAY = 24 * 60 * 60 * 1000;
const VN = 7 * 60 * 60 * 1000; // giờ Việt Nam UTC+7, "hôm nay" tính từ 0 giờ
const ONLINE = 130 * 1000;      // trang gửi tín hiệu mỗi 60 giây; quá 130 giây không thấy là đã rời đi
const IP_WINDOW = 10 * 60 * 1000;
const IP_MAX_NEW = 30;          // mỗi IP tối đa 30 lượt mới trong 10 phút, tránh bị bơm số
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (url.pathname !== '/api/visits') return new Response('Not found', { status: 404 });
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
    if (request.headers.get('Origin') !== url.origin) return new Response('Forbidden', { status: 403 });
    const id = (await request.text()).slice(0, 64);
    if (!UUID.test(id)) return new Response('Bad request', { status: 400 });
    const counter = env.COUNTER.get(env.COUNTER.idFromName('site'));
    const stats = await counter.ping(id, request.headers.get('CF-Connecting-IP') || '');
    return Response.json(stats, { headers: { 'Cache-Control': 'no-store' } });
  },
};

export class VisitCounter extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.online = new Map(); // mã lượt truy cập → lần cuối thấy
    this.ips = new Map();    // chỉ giữ trong bộ nhớ, không lưu IP
    this.sql.exec('CREATE TABLE IF NOT EXISTS visits (id TEXT PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID');
    this.sql.exec('CREATE TABLE IF NOT EXISTS total (k INTEGER PRIMARY KEY, n INTEGER NOT NULL)');
    this.sql.exec('INSERT OR IGNORE INTO total VALUES (1, 0)');
  }

  ping(id, ip) {
    const now = Date.now();
    for (const [k, t] of this.online) if (now - t > ONLINE) this.online.delete(k);
    const known = this.sql.exec('SELECT 1 FROM visits WHERE id = ?', id).toArray().length > 0;
    if (known || this.allow(ip, now)) {
      this.online.set(id, now);
      if (!known) {
        this.sql.exec('DELETE FROM visits WHERE at <= ?', now - DAY);
        this.sql.exec('INSERT INTO visits VALUES (?, ?)', id, now);
        this.sql.exec('UPDATE total SET n = n + 1 WHERE k = 1');
      }
    }
    return {
      online: this.online.size,
      day: this.sql.exec('SELECT COUNT(*) AS n FROM visits WHERE at >= ?', Math.floor((now + VN) / DAY) * DAY - VN).one().n,
      total: this.sql.exec('SELECT n FROM total WHERE k = 1').one().n,
    };
  }

  allow(ip, now) {
    for (const [k, v] of this.ips) if (now - v.from > IP_WINDOW) this.ips.delete(k);
    const v = this.ips.get(ip) || { from: now, n: 0 };
    this.ips.set(ip, v);
    return ++v.n <= IP_MAX_NEW;
  }
}
