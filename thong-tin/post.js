// Dùng chung cho các bài trong thư mục thong-tin/
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
$('#yr').textContent = new Date().getFullYear();

/* ── Menu di động, nút lên đầu trang ── */
const navBtn = $('#navBtn'), mobNav = $('#mobNav'), btt = $('#btt');
function toggleMenu(open) {
  mobNav.classList.toggle('open', open);
  navBtn.setAttribute('aria-expanded', open);
  navBtn.setAttribute('aria-label', open ? 'Đóng menu' : 'Mở menu');
}
navBtn.addEventListener('click', () => toggleMenu(!mobNav.classList.contains('open')));
mobNav.addEventListener('click', e => { if (e.target.closest('a')) toggleMenu(false); });
addEventListener('scroll', () => btt.classList.toggle('show', scrollY > 500), {passive: true});
btt.addEventListener('click', () => scrollTo({top: 0}));

/* ── Xem hình lớn ── */
const lb = $('#lightbox'), lbImg = $('img', lb), lbCap = $('p', lb), pics = $$('.post figure img');
let at = 0;
function showImage(i) {
  at = (i + pics.length) % pics.length;
  lbImg.src = pics[at].src;
  lbImg.alt = lbCap.textContent = pics[at].alt;
}
function openImage(i) {
  showImage(i);
  document.body.style.overflow = 'hidden';
  lb.showModal();
}
pics.forEach((img, i) => {
  img.tabIndex = 0;
  img.setAttribute('role', 'button');
  img.setAttribute('aria-haspopup', 'dialog');
  img.addEventListener('click', () => openImage(i));
  img.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openImage(i); }
  });
});
$('#lbPrev').addEventListener('click', () => showImage(at - 1));
$('#lbNext').addEventListener('click', () => showImage(at + 1));
lb.addEventListener('keydown', e => {
  const step = {ArrowLeft: -1, ArrowRight: 1}[e.key];
  if (step) { e.preventDefault(); showImage(at + step); }
});
let x0 = 0, y0 = 0;
lb.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, {passive: true});
lb.addEventListener('touchend', e => {
  const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) showImage(at + (dx < 0 ? 1 : -1));
}, {passive: true});
lb.addEventListener('click', e => { if (e.target !== lbImg && !e.target.closest('.lb-nav')) lb.close(); });
lb.addEventListener('close', () => { document.body.style.overflow = ''; });
