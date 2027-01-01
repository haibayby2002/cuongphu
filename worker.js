// Đếm lượt truy cập và gửi thông tin khách từ khung chat qua email cho cuongphu.com.
// Các trang web vẫn là file tĩnh; chỉ /api/* chạy qua đây.
import { DurableObject } from 'cloudflare:workers';

const DAY = 24 * 60 * 60 * 1000;
const VN = 7 * 60 * 60 * 1000; // giờ Việt Nam UTC+7, "hôm nay" tính từ 0 giờ
const ONLINE = 130 * 1000;      // trang gửi tín hiệu mỗi 60 giây; quá 130 giây không thấy là đã rời đi
const IP_WINDOW = 10 * 60 * 1000;
const IP_MAX_NEW = 30;          // mỗi IP tối đa 30 lượt mới trong 10 phút, tránh bị bơm số
const LEAD_IP_MAX = 5;          // mỗi IP tối đa 5 khách trong 10 phút
const LEAD_HOUR_MAX = 40;       // cả trang tối đa 40 khách mỗi giờ, tránh bị gửi rác
const LEAD_FIELDS = [['name', 'Tên'], ['phone', 'Điện thoại'], ['want', 'Nhu cầu'], ['what', 'Hạng mục'],
  ['area', 'Diện tích'], ['where', 'Khu vực'], ['note', 'Ghi chú'], ['page', 'Trang']];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (url.pathname !== '/api/visits' && url.pathname !== '/api/lead') return new Response('Not found', { status: 404 });
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
    if (request.headers.get('Origin') !== url.origin) return new Response('Forbidden', { status: 403 });
    if (url.pathname === '/api/lead') return lead(request, env);
    const id = (await request.text()).slice(0, 64);
    if (!UUID.test(id)) return new Response('Bad request', { status: 400 });
    const counter = env.COUNTER.get(env.COUNTER.idFromName('site'));
    const stats = await counter.ping(id, request.headers.get('CF-Connecting-IP') || '');
    return Response.json(stats, { headers: { 'Cache-Control': 'no-store' } });
  },
};

// Gửi một khách mới tới các địa chỉ trong LEAD_TO (secret trên Cloudflare, cách nhau bằng dấu phẩy).
// Mỗi địa chỉ phải được xác nhận trong Cloudflare > Email Service > Destination Addresses.
async function lead(request, env) {
  const reply = (ok, status) => Response.json({ ok }, { status, headers: { 'Cache-Control': 'no-store' } });
  let d;
  try { d = JSON.parse((await request.text()).slice(0, 8000)); } catch {}
  const row = LEAD_FIELDS.map(([k]) => String((d && d[k]) || '').slice(0, 300));
  const [name, phone] = row;
  if (!/^0\d{9}$/.test(phone)) return reply(false, 400);
  try {
    const counter = env.COUNTER.get(env.COUNTER.idFromName('site'));
    if (!await counter.allowLead(request.headers.get('CF-Connecting-IP') || '')) return reply(false, 429);
    const mail = {
      from: { email: 'website@cuongphu.com', name: 'Website Cường Phú' },
      subject: 'Khách mới từ website: ' + (name || phone).replace(/\s+/g, ' ').slice(0, 80),
      text: LEAD_FIELDS.map((f, i) => f[1] + ': ' + (row[i] || '-')).join('\n'),
    };
    // gửi riêng từng người: một địa chỉ chưa xác nhận không làm hỏng các địa chỉ còn lại
    const to = env.LEAD_TO.split(',').map(s => s.trim()).filter(Boolean);
    const sent = await Promise.allSettled(to.map(async addr => env.EMAIL.send({ ...mail, to: addr })));
    sent.forEach((r, i) => { if (r.status === 'rejected') console.error('lead người nhận', i + 1, r.reason.code || '', r.reason.message); });
    if (!sent.some(r => r.status === 'fulfilled')) return reply(false, 502);
    return reply(true, 200);
  } catch (err) {
    console.error('lead', err.code || '', err.message); // không ghi thông tin khách vào log
    return reply(false, 502);
  }
}

export class VisitCounter extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.online = new Map(); // mã lượt truy cập → lần cuối thấy
    this.ips = new Map();    // chỉ giữ trong bộ nhớ, không lưu IP
    this.leadIps = new Map();
    this.sql.exec('CREATE TABLE IF NOT EXISTS visits (id TEXT PRIMARY KEY, at INTEGER NOT NULL) WITHOUT ROWID');
    this.sql.exec('CREATE TABLE IF NOT EXISTS total (k INTEGER PRIMARY KEY, n INTEGER NOT NULL)');
    this.sql.exec('INSERT OR IGNORE INTO total VALUES (1, 0)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS leads (at INTEGER NOT NULL)'); // chỉ lưu giờ gửi, để giới hạn số lượng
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

  allowLead(ip) {
    const now = Date.now(), hour = 60 * 60 * 1000;
    if (!this.allow(ip, now, this.leadIps, LEAD_IP_MAX)) return false;
    this.sql.exec('DELETE FROM leads WHERE at <= ?', now - hour);
    if (this.sql.exec('SELECT COUNT(*) AS n FROM leads').one().n >= LEAD_HOUR_MAX) return false;
    this.sql.exec('INSERT INTO leads VALUES (?)', now);
    return true;
  }

  allow(ip, now, ips = this.ips, max = IP_MAX_NEW) {
    for (const [k, v] of ips) if (now - v.from > IP_WINDOW) ips.delete(k);
    const v = ips.get(ip) || { from: now, n: 0 };
    ips.set(ip, v);
    return ++v.n <= max;
  }
}
