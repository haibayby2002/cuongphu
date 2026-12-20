// Điền mục Thống kê ở chân trang: đang truy cập, hôm nay và tổng (xem worker.js).
// Mở file trực tiếp trên máy thì chỉ hiện dấu "–", vì số liệu nằm trên Cloudflare.
// Một lượt = một lần ghé thăm; quá 30 phút không mở trang thì lần sau tính là lượt mới.
(() => {
  const box = document.querySelector('#visits');
  if (!box || !location.protocol.startsWith('http') || !crypto.randomUUID) return;
  const KEY = 'cp-visit', IDLE = 30 * 60 * 1000;
  let mem = null, last = 0;
  function visitId() {
    let v = mem;
    try { v = JSON.parse(localStorage.getItem(KEY)) || mem; } catch {}
    if (!v || !v.id || !(Date.now() - v.t < IDLE)) v = { id: crypto.randomUUID() };
    v.t = Date.now();
    mem = v;
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {}
    return v.id;
  }
  async function ping() {
    if (document.hidden || Date.now() - last < 5000) return;
    last = Date.now();
    try {
      const r = await fetch('/api/visits', { method: 'POST', body: visitId() });
      if (!r.ok) return;
      const s = await r.json();
      for (const k of ['online', 'day', 'total']) box.querySelector(`[data-v=${k}]`).textContent = s[k].toLocaleString('vi-VN');
    } catch {} // không có mạng hoặc chạy ngoài Cloudflare: giữ nguyên, không báo lỗi
  }
  ping();
  setInterval(ping, 60000);
  document.addEventListener('visibilitychange', ping);
})();
