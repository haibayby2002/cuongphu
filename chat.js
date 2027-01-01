// Khung chat tư vấn: hỏi vài câu có gợi ý sẵn, rồi khách để lại số điện thoại và bấm Gửi.
// Thông tin gửi tới email của công ty qua worker.js. Chưa gửi được thì mời khách nhắn Zalo hoặc Messenger.
// Muốn đổi câu hỏi hoặc lựa chọn thì sửa phần "Kịch bản" bên dưới.
(() => {
  const ROOT = new URL('.', document.currentScript.src).href;
  const KEY = 'cp-chat';

  /* ── Kịch bản ──
     Lựa chọn: [chữ trên nút, từ khoá nhận ra khi khách tự gõ (không dấu), mã nhóm] */
  const WANT = [
    ['Xây nhà', /xay|phan tho|tron goi/, 'build'],
    ['Thiết kế', /thiet ke|ban ve/, 'design'],
    ['Sửa chữa, cải tạo', /sua|cai tao|chong tham|nang tang/, 'repair'],
    ['Hoàn thiện nhà', /hoan thien/, 'finish'],
    ['Nhận báo giá', /bao gia/, 'quote'],
  ];
  const BUILDING = [
    ['Nhà ở', /nha (o|pho|cap|ong|hai|ba|\d)/],
    ['Căn hộ dịch vụ (CHDV)', /chdv|can ho|phong tro/],
    ['Biệt thự', /biet thu|villa/],
    ['Khách sạn', /khach san|hotel/],
    ['Nhà xưởng, nhà kho', /xuong|nha kho|nha may/],
    ['Công trình khác', /cong trinh khac/],
  ];
  const WHAT = {
    build: ['Bạn muốn xây gì?', BUILDING],
    design: ['Bạn cần thiết kế công trình nào?', BUILDING],
    finish: ['Bạn cần hoàn thiện công trình nào?', BUILDING],
    repair: ['Bạn cần sửa phần nào?', [
      ['Chống thấm', /tham/],
      ['Nâng tầng, mở rộng', /nang tang|mo rong/],
      ['Cải tạo toàn bộ', /toan bo/],
      ['Hạng mục khác', /hang muc khac/],
    ]],
    quote: ['Bạn cần báo giá phần nào?', [
      ['Xây trọn gói', /tron goi/],
      ['Phần thô', /phan tho/],
      ['Hoàn thiện', /hoan thien/],
    ]],
    other: ['Công trình của bạn thuộc loại nào?', BUILDING],
  };
  const AREA = [['Dưới 60 m²'], ['60–100 m²'], ['100–200 m²'], ['Trên 200 m²'], ['Chưa rõ']];
  const WHERE = [['TP.HCM', /hcm|ho chi minh|sai gon|quan \d+|thu duc/], ['Tỉnh miền Nam khác'], ['Chưa có đất', /chua co dat/]];
  // bài viết nên xem, theo nhóm nhu cầu
  const READ = {
    build: ['thong-tin/chuan-bi-truoc-khi-xay-nha.html', 'Chuẩn bị gì trước khi xây nhà?'],
    design: ['thong-tin/thiet-ke-kien-truc.html', 'Thiết kế kiến trúc'],
    repair: ['thong-tin/sua-chua-cai-tao.html', 'Sửa chữa và cải tạo nhà'],
    finish: ['thong-tin/thi-cong-hoan-thien.html', 'Thi công hoàn thiện'],
    other: ['thong-tin/tu-van-xay-dung.html', 'Tư vấn xây dựng'],
  };
  const pricing = () => [document.getElementById('pricing') ? '#pricing' : ROOT + '#pricing', 'Xem bảng báo giá'];
  const STEPS = ['want', 'what', 'area', 'where', 'contact', 'lead', 'done'];
  const LABELS = { want: 'Nhu cầu', what: 'Hạng mục', area: 'Diện tích', where: 'Khu vực', note: 'Ghi chú', name: 'Tên', phone: 'Điện thoại' };

  function question(step) {
    switch (step) {
      case 'want': return ['Bạn muốn?', WANT];
      case 'what': return WHAT[st.kind || 'other'];
      case 'area': return ['Diện tích khoảng bao nhiêu? Bạn có thể gõ kích thước, ví dụ 5 x 20 m.', AREA];
      case 'where': return ['Công trình ở khu vực nào?', WHERE];
      case 'contact': return ['Bạn có muốn Cường Phú liên hệ lại không?', [['Có, liên hệ lại cho tôi'], ['Để sau']]];
      case 'lead': return ['Bạn để lại số điện thoại, Cường Phú sẽ liên hệ lại.', []];
      default: return null;
    }
  }

  /* ── Trạng thái, giữ trong tab để chuyển trang không mất ── */
  const fresh = () => ({ log: [], step: 'want', kind: '', a: {}, open: false, seen: false, sent: false });
  let st = fresh();
  try { st = Object.assign(st, JSON.parse(sessionStorage.getItem(KEY))); } catch {}
  if (!STEPS.includes(st.step)) st = fresh();
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(st)); } catch {} };

  const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  const find = (opts, text) => opts.find(o => plain(o[0]) === plain(text)) || (opts === WANT && /bao gia/.test(plain(text)) && WANT.find(o => o[2] === 'quote')) || opts.find(o => o[1] && o[1].test(plain(text)));
  const PHONE = /(?<!\d)(?:\+?84|0)(?:[\s.-]?\d){9}(?!\d)/;
  const localPhone = s => s.replace(/\D/g, '').replace(/^84/, '0');
  const SIZE = /\d+([.,]\d+)?\s*(m2|m²|mét vuông)|\d+([.,]\d+)?\s*m?\s*[x×*]\s*\d+([.,]\d+)?/i;

  /* ── Giao diện ── */
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }
  const box = el('div', 'cp-chat');
  box.innerHTML = `
    <div class="cc-tease" hidden><button type="button" class="cc-tease-go">Bạn muốn xây nhà hay thiết kế? Trả lời vài câu để được tư vấn.</button><button type="button" class="cc-x" aria-label="Ẩn lời mời">×</button></div>
    <button type="button" class="cc-open" aria-expanded="false" aria-controls="ccPanel"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H10l-5 4v-4H4zM8 9h8M8 12h5"/></svg>Tư vấn nhanh</button>
    <section class="cc-panel" id="ccPanel" role="dialog" aria-label="Tư vấn nhanh" tabindex="-1" hidden>
      <header><div><strong>Tư vấn nhanh</strong><span>Trả lời tự động</span></div><button type="button" class="cc-reset">Làm lại</button><button type="button" class="cc-x cc-close" aria-label="Đóng khung chat">×</button></header>
      <div class="cc-log" role="log" aria-live="polite"></div>
      <form><input type="text" maxlength="300" autocomplete="off" aria-label="Nhập câu trả lời" enterkeyhint="send"><button type="submit">Gửi</button></form>
    </section>`;
  document.body.append(box);
  const q = s => box.querySelector(s);
  const panel = q('.cc-panel'), log = q('.cc-log'), form = q('form'), input = q('input'), opener = q('.cc-open'), tease = q('.cc-tease');

  function draw(m) {
    const e = el('div', 'cc-msg cc-' + m.who, m.text);
    if (m.link) {
      const a = el('a', '', m.link[1]);
      a.href = /^(#|http|file)/.test(m.link[0]) ? m.link[0] : ROOT + m.link[0];
      a.addEventListener('click', () => { if (innerWidth <= 900) toggle(false); });
      e.append(a);
    }
    log.append(e);
  }
  function say(who, text, link) {
    const m = { who, text, link };
    st.log.push(m);
    draw(m);
  }

  function message() {
    const lines = Object.keys(LABELS).filter(k => st.a[k]).map(k => LABELS[k] + ': ' + st.a[k]);
    return ['Chào Cường Phú, tôi cần tư vấn.', ...lines].join('\n');
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {}
    const t = el('textarea');
    t.value = text;
    panel.append(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove();
    return ok;
  }
  // lấy số Zalo và trang Messenger từ các nút sẵn có trên trang, khỏi phải sửa hai nơi
  const pageLink = (sel, fallback) => (document.querySelector(sel) || { href: fallback }).href.split('?')[0];

  function card() {
    const c = el('div', 'cc-card'), text = message();
    c.append(el('pre', '', text));
    const status = el('p', 'cc-status');
    status.setAttribute('role', 'status');
    const channel = (name, cls, href) => {
      const a = el('a', 'cc-send ' + cls, 'Gửi qua ' + name);
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener';
      a.dataset.cta = 'chat-' + name.toLowerCase();
      a.addEventListener('click', async () => {
        (window.dataLayer = window.dataLayer || []).push({ event: 'chat_lead', chat_channel: name }); // không gửi tên, số điện thoại
        status.textContent = await copy(text)
          ? `Đã sao chép nội dung. Dán vào khung chat ${name} rồi bấm gửi.`
          : `Hãy chọn và sao chép nội dung ở trên, rồi dán vào ${name}.`;
        log.scrollTop = log.scrollHeight;
      });
      return a;
    };
    c.append(
      channel('Zalo', 'cc-zalo', pageLink('a[data-zalo]', 'https://zalo.me/0937288636')),
      channel('Messenger', 'cc-mess', pageLink('a[href*="//m.me/"]', 'https://m.me/tinh.tho.ho.09')), // Messenger không điền sẵn chữ cho trang cá nhân, nên khách dán nội dung đã sao chép
      status);
    return c;
  }

  async function send() {
    const r = await fetch('/api/lead', {
      method: 'POST',
      body: JSON.stringify({ ...st.a, page: location.pathname }),
      signal: AbortSignal.timeout(20000),
    });
    if (!(await r.json()).ok) throw new Error('lead');
  }
  function leadForm() {
    const f = el('form', 'cc-card cc-lead');
    f.noValidate = true;
    f.innerHTML = `
      <label>Tên của bạn<input name="name" autocomplete="name" maxlength="80"></label>
      <label>Số điện thoại<input name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" aria-describedby="ccErr"></label>
      <p class="cc-err" id="ccErr" role="alert"></p>
      <button type="submit">Gửi</button>
      <p class="cc-status">Thông tin chỉ dùng để Cường Phú liên hệ tư vấn cho bạn.</p>`;
    const { name, phone } = f.elements, btn = f.querySelector('button'), err = f.querySelector('.cc-err');
    name.value = st.a.name || '';
    phone.value = st.a.phone || '';
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const p = phone.value.match(PHONE);
      phone.setAttribute('aria-invalid', !p);
      err.textContent = p ? '' : 'Số điện thoại có 10 chữ số, bắt đầu bằng 0.';
      if (!p) return phone.focus();
      st.a.name = name.value.trim();
      st.a.phone = localPhone(p[0]);
      save();
      btn.disabled = true;
      btn.textContent = 'Đang gửi…';
      const mine = st; // khách có thể bấm "Làm lại" trong lúc đang gửi
      try { await send(); mine.sent = true; } catch {}
      if (st !== mine) return;
      say('me', [st.a.name, st.a.phone].filter(Boolean).join(', '));
      if (st.sent) {
        (window.dataLayer = window.dataLayer || []).push({ event: 'chat_lead', chat_channel: 'Form' }); // không gửi tên, số điện thoại
        say('bot', `Đã gửi. Cảm ơn ${st.a.name || 'bạn'}, Cường Phú sẽ gọi lại qua số ${st.a.phone}. Cần gấp, bạn có thể nhắn ngay:`);
      } else say('bot', 'Chưa gửi được thông tin. Bạn gửi nội dung này qua Zalo hoặc Messenger giúp nhé:');
      st.step = 'done';
      prompt();
      panel.focus({ preventScroll: true });
    });
    return f;
  }

  // vẽ phần đang chờ khách: các nút lựa chọn hoặc thẻ gửi tin
  function prompt() {
    log.querySelectorAll('.cc-opts,.cc-card').forEach(e => e.remove());
    const now = question(st.step);
    form.hidden = st.step === 'lead' || st.sent; // mẫu để lại số có nút Gửi riêng
    if (!now) log.append(card());
    else if (st.step === 'lead') log.append(leadForm());
    else if (now[1].length) {
      const o = el('div', 'cc-opts');
      now[1].forEach(([label]) => {
        const b = el('button', '', label);
        b.type = 'button';
        b.addEventListener('click', e => {
          answer(label, true);
          const next = log.querySelector('.cc-opts button');
          if (st.step === 'lead') log.querySelector('.cc-lead input').focus();
          else if (e.detail === 0 && next) next.focus(); // đang dùng bàn phím
          else panel.focus({ preventScroll: true });
        });
        o.append(b);
      });
      log.append(o);
    }
    input.placeholder = st.step === 'done' ? 'Thêm ghi chú' : 'Chọn hoặc tự gõ câu trả lời';
    log.scrollTop = log.scrollHeight;
    save();
  }
  function ask() {
    const now = question(st.step);
    if (now) say('bot', now[0]);
    prompt();
  }
  function advance() {
    // bỏ qua những câu khách đã nói trước đó
    do st.step = STEPS[STEPS.indexOf(st.step) + 1]; while (st.a[st.step]);
    ask();
  }

  function answer(raw, picked) {
    say('me', raw);
    let text = raw;
    const step = st.step;
    let gavePhone = false;
    if (!picked) {
      const p = raw.match(PHONE);
      if (p) {
        gavePhone = true;
        st.a.phone = localPhone(p[0]);
        text = raw.replace(p[0], '').replace(/^[\s,.:-]+|[\s,.:-]+$/g, '');
        if (!text && step !== 'contact') {
          say('bot', 'Đã ghi số điện thoại của bạn.');
          return step === 'done' ? prompt() : ask();
        }
      }
      if (['want', 'what', 'area', 'where', 'contact'].includes(step) && !find(question(step)[1], text)) {
        const t = plain(text);
        if (/dia chi|van phong/.test(t)) { const e = document.querySelector('[data-address]'); say('bot', 'Văn phòng: ' + (e ? e.textContent : '42/38A Ung Văn Khiêm, Phường Thạnh Mỹ Tây, Thành phố Hồ Chí Minh')); return ask(); }
        if (/hotline|so dien thoai/.test(t)) { const e = document.querySelector('a[data-tel=phone]:not([data-icon])'); say('bot', 'Hotline: ' + (e ? e.textContent : '087 994 6868')); return ask(); }
        if (/\bgia\b|chi phi|bao nhieu tien/.test(t)) { say('bot', 'Giá tùy diện tích và gói vật tư. ', pricing()); return ask(); }
      }
    }

    if (step === 'contact') {
      const t = plain(text);
      if (/khong|de sau|chua|thoi/.test(t)) {
        say('bot', 'Không sao. Khi cần, bạn chỉ việc gửi nội dung dưới đây. Bạn có thể xem thêm: ', st.kind === 'quote' ? pricing() : READ[st.kind || 'other']);
        st.step = 'done';
        return prompt();
      }
      if (!gavePhone && !/^(co|ok|duoc|vang|da|u|dong y|yes)\b|lien he|goi/.test(t)) {
        say('bot', 'Bạn chọn giúp "Có" hoặc "Để sau" nhé.');
        return ask();
      }
      return advance();
    }
    if (step === 'done') {
      st.a.note = (st.a.note ? st.a.note + '. ' : '') + text;
      say('bot', 'Đã thêm vào nội dung gửi.');
      return prompt();
    }

    st.a[step] = text;
    if (step === 'want') {
      const w = find(WANT, text);
      st.kind = w ? w[2] : 'other';
    }
    if (!picked) {
      // câu dài như "xây biệt thự 200m2 ở quận 7" trả lời luôn các câu sau
      const later = k => STEPS.indexOf(k) > STEPS.indexOf(step) && !st.a[k];
      const hit = opts => (opts.find(o => o[1] && o[1].test(plain(text))) || [])[0];
      const size = text.match(SIZE);
      if (later('what') && hit(WHAT[st.kind][1])) st.a.what = hit(WHAT[st.kind][1]);
      if (later('area') && size) st.a.area = size[0];
      if (later('where') && hit(WHERE)) st.a.where = hit(WHERE);
    }
    advance();
  }

  /* ── Mở, đóng, làm lại ── */
  function start() {
    say('bot', 'Chào bạn! Chọn một gợi ý hoặc tự gõ câu trả lời.');
    ask();
  }
  function toggle(open, focus = true) {
    st.open = open;
    st.seen = true;
    tease.hidden = true;
    panel.hidden = !open;
    opener.hidden = open;
    opener.setAttribute('aria-expanded', open);
    if (open && !log.childElementCount) {
      if (st.log.length) { st.log.forEach(draw); prompt(); } else start();
    }
    if (open) log.scrollTop = log.scrollHeight;
    if (focus) (open ? panel : barBtn && innerWidth <= 900 ? barBtn : opener).focus({ preventScroll: true });
    save();
  }
  opener.addEventListener('click', () => toggle(true));
  // điện thoại: nút nằm trong thanh liên hệ dưới cùng để không che nội dung
  const bar = document.querySelector('.mob-bar');
  let barBtn = null;
  if (bar) {
    barBtn = el('button', 'mb cc-mb', 'Tư vấn');
    barBtn.type = 'button';
    barBtn.setAttribute('aria-controls', 'ccPanel');
    barBtn.addEventListener('click', () => toggle(true));
    bar.append(barBtn);
    box.classList.add('has-bar');
  }
  q('.cc-tease-go').addEventListener('click', () => toggle(true));
  q('.cc-tease .cc-x').addEventListener('click', () => { tease.hidden = true; st.seen = true; save(); });
  q('.cc-close').addEventListener('click', () => toggle(false));
  q('.cc-reset').addEventListener('click', () => {
    st = Object.assign(fresh(), { open: true, seen: true });
    log.textContent = '';
    start();
  });
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') toggle(false); });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    answer(text, false);
    if (st.step === 'lead') log.querySelector('.cc-lead input').focus();
  });

  if (st.open && innerWidth > 900) toggle(true, false); // chuyển trang trên máy tính: mở lại như cũ
  else if (!st.seen) setTimeout(() => { if (!st.seen) tease.hidden = false; }, 8000);
})();
