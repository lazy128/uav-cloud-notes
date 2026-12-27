// Theme toggle (dark terminal by default)
const themeBtn = document.getElementById('theme');
if (themeBtn) {
  themeBtn.onclick = () => {
    const isLight = document.body.classList.toggle('light');
    themeBtn.textContent = isLight ? 'theme: light' : 'theme: dark';
  };
}

// Wrap article images in terminal viewer frames + click-to-zoom lightbox (DOM runtime only)
const lb = document.getElementById('lightbox');
const lbImg = document.getElementById('lb-img');
const lbTitle = document.getElementById('lb-title');
const lbOpen = document.getElementById('lb-open');
const lbClose = document.getElementById('lb-close');

function closeLb() { if (lb) lb.classList.remove('open'); }
if (lbClose) lbClose.onclick = closeLb;
if (lb) lb.onclick = e => { if (e.target === lb) closeLb(); };
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLb(); });

document.querySelectorAll('article > a').forEach(link => {
  const img = link.querySelector('img');
  if (!img) return;
  const src = img.getAttribute('src') || '';
  const frame = document.createElement('div');
  frame.className = 'term-img';
  const bar = document.createElement('div');
  bar.className = 'term-img-bar';
  bar.innerHTML = `<span class="fname">[IMG] ${src}</span><span class="zoom-hint">click to zoom ⤢</span>`;
  link.parentNode.insertBefore(frame, link);
  frame.append(bar, link);

  link.addEventListener('click', e => {
    if (!lb || !lbImg) return;
    e.preventDefault();
    lbImg.src = link.href;
    lbImg.alt = img.alt || src;
    if (lbTitle) lbTitle.textContent = `[IMG] ${src} — ${img.alt || ''}`;
    if (lbOpen) lbOpen.href = link.href;
    lb.classList.add('open');
  });
});

// Sticky tmux active tab highlight + read progress bar
const navLinks = [...document.querySelectorAll('.tmux-nav a[href^="#"]')];
const sections = navLinks.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
if ('IntersectionObserver' in window && sections.length) {
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        navLinks.forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + entry.target.id));
      }
    });
  }, { rootMargin: '-15% 0px -70% 0px' });
  sections.forEach(s => observer.observe(s));
}

const prog = document.getElementById('read-progress');
if (prog) {
  window.addEventListener('scroll', () => {
    const h = document.documentElement.scrollHeight - window.innerHeight;
    prog.style.width = h > 0 ? Math.min(100, (window.scrollY / h) * 100) + '%' : '0%';
  }, { passive: true });
}

// One fleet poll per interval, on one shared IP. This estimate makes no requests.
const tabs = document.getElementById('tab-slider');
const period = document.getElementById('period-slider');
function estimatePolls() {
  const total = Math.round(Number(tabs.value) * 300 / Number(period.value));
  const limit = 3000;
  const fmt = new Intl.NumberFormat('vi-VN');
  document.getElementById('tab-count').textContent = tabs.value;
  document.getElementById('period-count').textContent = period.value + ' s';
  const fill = document.getElementById('poll-fill');
  fill.style.width = Math.min(100, total * 100 / limit) + '%';
  fill.style.background = total > limit ? '#ffad65' : '#4adeb5';
  const message = total === limit ? 'vừa chạm ngưỡng'
    : total > limit ? 'vượt ngưỡng ' + fmt.format(total - limit) + ' lượt'
    : 'còn ' + fmt.format(limit - total) + ' lượt tới ngưỡng';
  document.getElementById('poll-result').textContent = fmt.format(total) + ' yêu cầu · ' + message;
}
tabs.addEventListener('input', estimatePolls);
period.addEventListener('input', estimatePolls);
document.getElementById('reset-poll').onclick = () => {
  tabs.value = '30';
  period.value = '3';
  estimatePolls();
};
estimatePolls();
