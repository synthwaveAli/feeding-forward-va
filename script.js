/* =========================================================
   Feeding Forward VA — Interactions
   ========================================================= */
const SHEET_WEB_APP_URL = window.GOOGLE_SHEET_WEB_APP_URL || '';

(function () {
  'use strict';

  // ---------- AOS ----------
  if (window.AOS) {
    AOS.init({
      duration: 800,
      easing: 'ease-out-cubic',
      once: true,
      offset: 80,
    });
    document.documentElement.classList.add('aos-ready');
  }

  // ---------- Lucide icons ----------
  if (window.lucide) lucide.createIcons();

  // ---------- Theme toggle ----------
  const themeToggle = document.getElementById('themeToggle');
  let stored = null;
  try {
    stored = localStorage.getItem('ffva-theme');
  } catch (error) {}
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const setTheme = (t) => {
    document.documentElement.setAttribute('data-theme', t);
    if (themeToggle) {
      themeToggle.setAttribute('aria-label', t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
      themeToggle.innerHTML = t === 'dark'
        ? '<i data-lucide="sun"></i>'
        : '<i data-lucide="moon"></i>';
      if (window.lucide) lucide.createIcons();
    }
    try {
      localStorage.setItem('ffva-theme', t);
    } catch (error) {}
  };
  setTheme(['light', 'dark'].includes(stored) ? stored : (prefersDark ? 'dark' : 'light'));
  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme') || 'light';
      setTheme(cur === 'dark' ? 'light' : 'dark');
    });
  }

  // ---------- Sticky nav ----------
  const nav = document.getElementById('nav');
  const onScroll = () => {
    if (!nav) return;
    nav.classList.toggle('scrolled', window.scrollY > 30);
    // back to top
    const tt = document.getElementById('toTop');
    if (tt) tt.classList.toggle('visible', window.scrollY > 500);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // ---------- Mobile menu ----------
  const navToggle = document.getElementById('navToggle');
  const navMobile = document.getElementById('navMobile');
  if (navToggle && navMobile) {
    const setMenuOpen = (open) => {
      navMobile.classList.toggle('open', open);
      navMobile.hidden = !open;
      navToggle.classList.toggle('open', open);
      navToggle.setAttribute('aria-expanded', String(open));
      navToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    };
    navToggle.addEventListener('click', () => {
      setMenuOpen(navMobile.hidden);
    });
    navMobile.querySelectorAll('a').forEach((a) =>
      a.addEventListener('click', () => {
        setMenuOpen(false);
      })
    );
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !navMobile.hidden) {
        setMenuOpen(false);
        navToggle.focus();
      }
    });
    document.addEventListener('click', (event) => {
      if (!navMobile.hidden && !nav.contains(event.target)) setMenuOpen(false);
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth > 1024) setMenuOpen(false);
    });
  }

  // ---------- Active link highlight on scroll ----------
  const sections = Array.from(document.querySelectorAll('main section[id]'));
  const navLinks = document.querySelectorAll('.nav__link');
  const setActive = () => {
    let current = '';
    sections.forEach((s) => {
      const top = s.offsetTop - 120;
      if (window.scrollY >= top) current = s.id;
    });
    navLinks.forEach((l) => {
      const activeTarget = current === 'volunteer' && location.hash === '#events' ? 'events' : current;
      l.style.color = '';
      l.removeAttribute('aria-current');
      if (l.getAttribute('href') === '#' + activeTarget) {
        l.setAttribute('aria-current', 'location');
        l.style.color = 'var(--link)';
        l.style.background = 'var(--blue-50)';
      } else {
        l.style.background = '';
      }
    });
  };
  window.addEventListener('scroll', setActive, { passive: true });
  window.addEventListener('hashchange', setActive);
  setActive();

  // ---------- Counter animation ----------
  const counters = document.querySelectorAll('.stat-card__num');
  const animateCounter = (el) => {
    if (el.dataset.done) return;
    const target = parseInt(el.dataset.count, 10) || 0;
    const suffix = el.dataset.suffix || '';
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.textContent = target.toLocaleString() + suffix;
      el.dataset.done = '1';
      return;
    }
    const duration = 1800;
    const start = performance.now();
    const ease = (t) => 1 - Math.pow(1 - t, 3);
    const step = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const v = Math.floor(ease(p) * target);
      el.textContent = v.toLocaleString() + (p === 1 ? suffix : '');
      if (p < 1) requestAnimationFrame(step);
      else el.dataset.done = '1';
    };
    requestAnimationFrame(step);
  };
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && animateCounter(e.target)),
      { threshold: 0.4 }
    );
    counters.forEach((c) => io.observe(c));
  } else {
    counters.forEach(animateCounter);
  }

  // ---------- Back to top ----------
  const toTop = document.getElementById('toTop');
  if (toTop) toTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

  document.querySelectorAll('.js-register').forEach((button) => {
    button.addEventListener('click', () => {
      openVolunteerModal(button.dataset.session || 'Volunteer Session');
    });
  });

})();

// ---------- Toast helper ----------
function showToast(message, isError) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.replaceChildren();
  const icon = document.createElement('i');
  icon.setAttribute('data-lucide', isError ? 'alert-circle' : 'check-circle-2');
  const text = document.createElement('span');
  text.textContent = message;
  t.append(icon, text);
  if (window.lucide) lucide.createIcons();
  t.hidden = false;
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(t._timer);
  t._timer = setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => (t.hidden = true), 300);
  }, 3800);
}

const sessionAvailability = new Map();
let availabilityRequest = 0;
let registrationPending = false;
let modalTrigger = null;
let modalBackground = [];

function renderAvailability(sessions) {
  document.querySelectorAll('.js-register').forEach((button) => {
    const card = button.closest('.event-card');
    const availability = sessions.find((item) => item.session === button.dataset.session);
    if (!availability || availability.capacity !== 5 ||
        !Number.isInteger(availability.filled) || availability.filled < 0) {
      throw new Error('Invalid availability response');
    }
    sessionAvailability.set(availability.session, availability);
    card.querySelector('.event-availability').textContent = `${availability.filled} of ${availability.capacity} spots filled`;
    card.querySelector('.event-progress span').style.width = Math.min(100, availability.filled / availability.capacity * 100) + '%';
    button.disabled = availability.filled >= availability.capacity;
    button.textContent = button.disabled ? 'Session Full' : 'Register';
    card.querySelector('.js-refresh').hidden = true;
  });
}

function availabilityUnavailable() {
  sessionAvailability.clear();
  document.querySelectorAll('.js-register').forEach((button) => {
    const card = button.closest('.event-card');
    card.querySelector('.event-availability').textContent = 'Availability unavailable. Please try again.';
    card.querySelector('.event-progress span').style.width = '0%';
    card.querySelector('.js-refresh').hidden = false;
    button.disabled = true;
    button.textContent = 'Registration unavailable';
  });
}

async function sheetRequest(options = {}) {
  if (!SHEET_WEB_APP_URL) throw new Error('Registration is not connected yet.');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(SHEET_WEB_APP_URL, {
      ...options,
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error('Unable to reach registration. Please try again.');
    const result = await response.json();
    if (typeof result.ok !== 'boolean' || (result.ok && !Array.isArray(result.sessions))) {
      throw new Error('Registration is not connected yet.');
    }
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

async function refreshAvailability() {
  const request = ++availabilityRequest;
  try {
    const result = await sheetRequest();
    if (request !== availabilityRequest || registrationPending) return;
    if (!result.ok) throw new Error(result.error);
    renderAvailability(result.sessions);
  } catch (error) {
    if (request === availabilityRequest && !registrationPending) availabilityUnavailable();
  }
}

document.querySelectorAll('.js-refresh').forEach((button) => {
  button.addEventListener('click', refreshAvailability);
});
refreshAvailability();
setInterval(() => {
  if (!document.hidden && !registrationPending) refreshAvailability();
}, 30000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !registrationPending) refreshAvailability();
});

function openVolunteerModal(session) {
  const availability = sessionAvailability.get(session);
  if (!availability || availability.filled >= availability.capacity) return;
  const m = document.getElementById('volunteerModal');
  if (!m || !m.hidden) return;
  const input = document.getElementById('volunteerSession');
  const title = m.querySelector('h3');
  if (input) input.value = session || '';
  if (title) title.textContent = `Register for ${session}`;
  document.getElementById('registrationStatus').textContent = '';
  modalTrigger = document.activeElement;
  m.hidden = false;
  modalBackground = Array.from(document.body.children)
    .filter((element) => element !== m && element.id !== 'toast' && !['SCRIPT', 'STYLE'].includes(element.tagName))
    .map((element) => ({ element, inert: element.inert }));
  modalBackground.forEach(({ element }) => { element.inert = true; });
  document.body.style.overflow = 'hidden';
  m.querySelector('input[name="name"]').focus();
}

function closeVolunteerModal() {
  if (registrationPending) return;
  const m = document.getElementById('volunteerModal');
  if (!m) return;
  m.hidden = true;
  modalBackground.forEach(({ element, inert }) => { element.inert = inert; });
  modalBackground = [];
  document.body.style.overflow = '';
  if (modalTrigger && !modalTrigger.disabled) modalTrigger.focus();
}

async function handleVolunteerRegistration(form) {
  if (registrationPending || !form.reportValidity()) return;
  const payload = Object.fromEntries(new FormData(form).entries());
  const button = form.querySelector('button[type="submit"]');
  const status = document.getElementById('registrationStatus');
  registrationPending = true;
  availabilityRequest++;
  button.disabled = true;
  button.textContent = 'Saving registration...';
  status.textContent = 'Waiting for Google Sheets confirmation...';
  let confirmed = false;
  try {
    const result = await sheetRequest({
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });
    if (Array.isArray(result.sessions)) renderAvailability(result.sessions);
    if (!result.ok) throw new Error(result.error || 'Registration was not saved. Please try again.');
    if (result.needsEmailVerification === true) {
      throw new Error('Registration setup is out of date. Please contact the organizer.');
    }
    confirmed = true;
    form.reset();
    status.textContent = '';
    showToast(`Thanks ${payload.name}! Your registration is confirmed in Google Sheets.`);
  } catch (error) {
    status.textContent = ['AbortError', 'TimeoutError'].includes(error.name) || error instanceof TypeError || error instanceof SyntaxError
      ? 'Could not confirm your registration. Your details are still here. Please retry; duplicate signups will not be added.'
      : error.message;
  } finally {
    registrationPending = false;
    button.disabled = false;
    button.textContent = 'Submit Registration';
    if (confirmed) closeVolunteerModal();
    refreshAvailability();
  }
}

document.addEventListener('keydown', (e) => {
  const modal = document.getElementById('volunteerModal');
  if (modal.hidden) return;
  if (e.key === 'Escape') closeVolunteerModal();
  if (e.key === 'Tab') {
    const controls = Array.from(modal.querySelectorAll('button:not(:disabled), input:not([type="hidden"]):not(:disabled), select:not(:disabled)'))
      .filter((element) => !element.closest('[hidden]'));
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }
});
