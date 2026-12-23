// Báo chuyển đổi Google Ads khi khách bấm vào bất kỳ link Zalo nào.
// Không chặn cú bấm: link vẫn mở bình thường kể cả khi thẻ Google bị chặn.
document.addEventListener('click', e => {
  const a = e.target.closest('a[href*="//zalo.me/"]');
  if (a && typeof gtag === 'function') gtag('event', 'conversion', {send_to: 'AW-18643578541/nT_xCIbPidMdEK3d-blF'});
}, true);
