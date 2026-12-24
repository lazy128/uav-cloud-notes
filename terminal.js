const themeBtn = document.getElementById('theme');
if (themeBtn) {
  themeBtn.onclick = () => {
    const isLight = document.body.classList.toggle('light');
    themeBtn.textContent = isLight ? 'theme: light' : 'theme: dark';
  };
}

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
