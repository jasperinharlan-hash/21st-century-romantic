// Inlined before the module graph. This must work without Vite, storage or WebGL.
(() => {
  let ready = false;
  let pending = '';
  const show = (message) => {
    pending = message;
    const panel = document.getElementById('boot-panel');
    if (!panel) return;
    panel.hidden = !message;
    panel.querySelector('span').textContent = message;
  };
  const timeout = setTimeout(() => {
    if (!ready && !pending) show('海面还在加载，可以继续等待');
  }, 12000);
  window.cinemaBoot = {
    fail(error) {
      clearTimeout(timeout);
      if (error) console.error('Cinema initialization or rendering failed', error);
      show('画面未能加载，请检查网络或浏览器的图形加速设置');
    },
    lost() {
      clearTimeout(timeout);
      show('画面暂时中断，正在恢复');
    },
    awaitGesture() {
      clearTimeout(timeout);
      show('');
      if (ready) return;
      const intro = document.getElementById('cinema-intro');
      if (intro) intro.classList.add('awaiting-gesture');
      const prompt = document.getElementById('intro-tap-prompt');
      if (prompt) prompt.hidden = false;
    },
    rendered() {
      clearTimeout(timeout);
      show('');
      if (ready) return;
      ready = true;
      const intro = document.getElementById('cinema-intro');
      if (intro) {
        intro.classList.remove('awaiting-gesture');
        intro.classList.add('is-revealed');
      }
      const prompt = document.getElementById('intro-tap-prompt');
      if (prompt) prompt.hidden = true;
    },
  };
  window.addEventListener('error', (event) => {
    if (!ready && (event.target?.tagName === 'SCRIPT' || event.error)) {
      window.cinemaBoot.fail();
    }
  }, true);
  window.addEventListener('vite:preloadError', () => window.cinemaBoot.fail());
  document.addEventListener('click', (event) => {
    if (event.target.id === 'boot-retry') location.reload();
  });
  document.addEventListener('DOMContentLoaded', () => show(pending), { once: true });
})();
