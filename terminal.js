// Theme toggle (dark terminal by default)
const themeBtn = document.getElementById('theme');
if (themeBtn) {
  themeBtn.onclick = () => {
    const isLight = document.body.classList.toggle('light');
    themeBtn.textContent = isLight ? 'theme: light' : 'theme: dark';
  };
}

// Interactive benchmark CLI snapshot (exact measured numbers from article)
const BENCH = {
  k3s: [
    '<span class="d">$ ./collect_k3s.py --fleet 50 --hz 10 --env k3s-local</span>',
    '<span class="k">cluster</span>      k3d single-node (Docker Desktop Linux VM · 20 vCPU / 7.57 GiB)',
    '<span class="k">scaling</span>      HPA workers <span class="v">2 → 5 pods in 55s</span> (API steady at 2 pods)',
    '<span class="k">throughput</span>   <span class="v">484.51 msg/s</span> received · <span class="v">484.06 rows/s</span> DB write',
    '<span class="k">latency</span>      p95 batch write = <span class="v">9.60 ms</span> · worker CPU 137–155m / 65–66 MiB'
  ].join('\n'),
  aws2: [
    '<span class="d">$ ./collect_aws.py --region ap-southeast-2 --workers 2</span>',
    '<span class="k">compute</span>      AWS ECS Fargate (0.25 vCPU / 512 MiB per task) + EC2 t3.small EMQX',
    '<span class="k">throughput</span>   <span class="v">485.15 msg/s</span> received · <span class="v">484.88 rows/s</span> RDS PostgreSQL',
    '<span class="k">latency</span>      p95 batch write = <span class="v">9.90 ms</span> · worker CPU <span class="w">~54%</span> (triggers scaling)'
  ].join('\n'),
  aws4: [
    '<span class="d">$ ./collect_aws.py --region ap-southeast-2 --workers 4</span>',
    '<span class="k">autoscaling</span>  ECS TargetTracking CPU 45% → scaled <span class="v">2 → 3 → 4 worker tasks</span>',
    '<span class="k">throughput</span>   <span class="v">486.71 msg/s</span> received · <span class="v">486.37 rows/s</span> RDS PostgreSQL',
    '<span class="k">latency</span>      p95 batch write = <span class="w">13.91 ms</span> · worker CPU dropped <span class="v">54% → 40%</span>'
  ].join('\n'),
  failover: [
    '<span class="d">$ ./failover-summary.sh --compare k3s aws-fargate</span>',
    '<span class="k">k3s-worker</span>   replacement pod Ready in <span class="v">7.4 s</span> (EMQX pod Ready: <span class="w">23.77 s</span>)',
    '<span class="k">ecs-worker</span>   replacement task RUNNING in <span class="w">31.05 s</span> (3 tasks kept <span class="v">30,420 msgs</span>)',
    '<span class="k">api-checks</span>   <span class="v">1,600 / 1,600</span> K3s + <span class="v">1,600 / 1,600</span> AWS requests · 0 HTTP errors'
  ].join('\n')
};

const benchOut = document.getElementById('bench-out');
const benchBtns = document.querySelectorAll('.bench-tabs button[data-bench]');
function showBench(key) {
  if (!benchOut || !BENCH[key]) return;
  benchOut.innerHTML = BENCH[key];
  benchBtns.forEach(b => b.classList.toggle('active', b.dataset.bench === key));
}
benchBtns.forEach(b => { b.onclick = () => showBench(b.dataset.bench); });
showBench('k3s');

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

// Decorate <pre> blocks with terminal header + copy button (DOM runtime only)
document.querySelectorAll('article pre').forEach(pre => {
  const text = pre.textContent.trim();
  const label = text.includes('──') ? 'ascii / data-flow' :
                text.startsWith('kubectl') || text.startsWith('cp ') ? 'shell / bash' :
                text.startsWith('$share') ? 'mqtt / topic' : 'docker / metadata';
  const wrap = document.createElement('div');
  wrap.className = 'term-pre';
  const bar = document.createElement('div');
  bar.className = 'term-pre-bar';
  const span = document.createElement('span');
  span.textContent = `$ ${label}`;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'copy';
  btn.onclick = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        btn.textContent = 'copied ✓';
        setTimeout(() => { btn.textContent = 'copy'; }, 1400);
      });
    }
  };
  bar.append(span, btn);
  pre.parentNode.insertBefore(wrap, pre);
  wrap.append(bar, pre);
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
