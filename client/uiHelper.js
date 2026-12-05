document.addEventListener('DOMContentLoaded', () => {
  const tooltip = document.getElementById('tooltip-global');

  // ── Tooltip system ─────────────────────────────────────────────────────
  // Default: show data-tooltip-info if available, otherwise aria-label
  // Shift+hover: always show aria-label (short name) even if info exists
  document.querySelectorAll('button[aria-label]').forEach(btn => {
    btn.addEventListener('mouseenter', (event) => {
      tooltip.classList.remove('show');
      tooltip.style.visibility = 'hidden';
      tooltip.style.left = '0';
      tooltip.style.top = '0';

      const info = btn.dataset.tooltipInfo;
      const useInfo = !event.shiftKey && info;
      tooltip.textContent = useInfo ? info : btn.getAttribute('aria-label');

      const mainColor = getComputedStyle(document.documentElement).getPropertyValue('--mainColor').trim();
      tooltip.style.backgroundColor = useInfo ? (mainColor || '#FF4B4B') : '#333';
      tooltip.style.color = useInfo ? '#111' : '#FFF';

      tooltip.classList.add('show');

      const rect = btn.getBoundingClientRect();
      const tipRect = tooltip.getBoundingClientRect();

      let top = rect.top - tipRect.height - 4;
      let left = rect.left;
      if (left + tipRect.width > window.innerWidth - 4) left = window.innerWidth - tipRect.width - 4;
      if (left < 4) left = 4;
      if (top < 4) top = rect.bottom + 4;

      tooltip.style.top = `${top}px`;
      tooltip.style.left = `${left}px`;
      tooltip.style.visibility = 'visible';
    });

    btn.addEventListener('mouseleave', () => {
      tooltip.classList.remove('show');
    });
  });

  // ── Show / hide tool names (remembered) ────────────────────────────────
  const root = document.getElementById('qtp');
  const toggleBtn = document.getElementById('toggle-names');

  function setNames(on) {
    root.classList.toggle('show-names', on);
    try { localStorage.setItem('qtp_names', on ? '1' : '0'); } catch (e) {}
  }

  // Names are on unless the user turned them off (key renamed so the new default applies)
  let saved = null;
  try { saved = localStorage.getItem('qtp_names'); } catch (e) {}
  setNames(saved !== '0');

  toggleBtn.addEventListener('click', () => {
    setNames(!root.classList.contains('show-names'));
  });

  // ── Collapsible cards (click the title; remembered) ────────────────────
  let folded = {};
  try { folded = JSON.parse(localStorage.getItem('qtp_folded') || '{}') || {}; } catch (e) { folded = {}; }
  document.querySelectorAll('.card').forEach(card => {
    const key = card.getAttribute('aria-label');
    const title = card.querySelector('.card-title');
    if (!key || !title) return;
    title.setAttribute('role', 'button');
    title.setAttribute('tabindex', '0');
    title.title = 'Click to fold / unfold';
    const apply = () => {
      card.classList.toggle('collapsed', !!folded[key]);
      title.setAttribute('aria-expanded', folded[key] ? 'false' : 'true');
    };
    apply();
    const toggle = () => {
      folded[key] = !folded[key];
      try { localStorage.setItem('qtp_folded', JSON.stringify(folded)); } catch (e) {}
      apply();
    };
    title.addEventListener('click', toggle);
    title.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
  });
});
