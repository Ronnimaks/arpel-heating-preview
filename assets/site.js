/* АРПЕЛ — поведение страниц: заставка, смена сцен, появление блоков, форма заявки. */
(function () {
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var store = {
    get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }
  };

  /* ---------- Заставка: один раз за визит ---------- */
  var intro = document.querySelector('.intro');
  function start() { document.body.classList.add('ready'); runScenes(); }
  if (intro) {
    if (reduce || store.get('arpel-intro')) {
      intro.classList.add('gone');
      start();
    } else {
      store.set('arpel-intro', '1');
      var closed = false;
      var close = function () {
        if (closed) return; closed = true;
        intro.classList.add('out');
        setTimeout(function () { intro.classList.add('gone'); }, 800);
        setTimeout(start, 250);
      };
      intro.addEventListener('click', close);
      setTimeout(close, 1700);
    }
  } else {
    start();
  }

  /* ---------- Шапка становится плотной при прокрутке ---------- */
  var nav = document.querySelector('.nav');
  function onScroll() { if (nav) nav.classList.toggle('solid', window.scrollY > 40); }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- Сцены первого экрана ---------- */
  function runScenes() {
    var scenes = [].slice.call(document.querySelectorAll('.scene'));
    var marks = [].slice.call(document.querySelectorAll('.reel button'));
    if (scenes.length < 2) return;
    var i = 0, timer = null, DUR = 6000;
    document.documentElement.style.setProperty('--dur', DUR + 'ms');
    function show(n) {
      i = (n + scenes.length) % scenes.length;
      // склейка: новая сцена сменяет старую сразу, без растворения
      scenes.forEach(function (s, k) { s.classList.toggle('on', k === i); });
      marks.forEach(function (m, k) {
        m.classList.remove('on');
        m.classList.toggle('done', k < i);
        m.setAttribute('aria-current', k === i ? 'true' : 'false');
      });
      void (marks[i] && marks[i].offsetWidth); // перезапуск полосы
      if (marks[i]) marks[i].classList.add('on');
      clearTimeout(timer);
      timer = setTimeout(function () { show(i + 1); }, DUR);
    }
    marks.forEach(function (m, k) { m.addEventListener('click', function () { show(k); }); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) clearTimeout(timer); else show(i);
    });
    show(0);
  }

  /* ---------- Появление при прокрутке ---------- */
  var items = document.querySelectorAll('.reveal, .door');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.target.classList.contains('door')) {
          e.target.classList.toggle('inview', e.isIntersecting && e.intersectionRatio > 0.55);
        } else if (e.isIntersecting) {
          e.target.classList.add('shown');
          io.unobserve(e.target);
        }
      });
    }, { threshold: [0, 0.15, 0.55, 0.8] });
    items.forEach(function (el) { io.observe(el); });
  } else {
    items.forEach(function (el) { el.classList.add('shown'); });
  }

  /* ---------- Источник заявки: страница, реклама, откуда пришёл ---------- */
  var params = new URLSearchParams(location.search);
  var utm = {};
  ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].forEach(function (k) {
    if (params.get(k)) utm[k] = params.get(k);
  });
  if (Object.keys(utm).length) store.set('arpel-utm', JSON.stringify(utm));
  if (!store.get('arpel-ref')) store.set('arpel-ref', document.referrer || 'прямой заход');
  if (!store.get('arpel-landing')) store.set('arpel-landing', location.pathname);

  /* ---------- Форма ---------- */
  document.querySelectorAll('form[data-lead]').forEach(function (form) {
    var phone = form.querySelector('input[type=tel]');
    if (phone) phone.addEventListener('input', function () {
      var d = phone.value.replace(/\D/g, '');
      if (d.charAt(0) === '8') d = '7' + d.slice(1);
      if (d && d.charAt(0) !== '7') d = '7' + d;
      d = d.slice(0, 11);
      var out = d ? '+7' : '';
      if (d.length > 1) out += ' ' + d.slice(1, 4);
      if (d.length > 4) out += ' ' + d.slice(4, 7);
      if (d.length > 7) out += '-' + d.slice(7, 9);
      if (d.length > 9) out += '-' + d.slice(9, 11);
      phone.value = out;
    });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var digits = (phone && phone.value.replace(/\D/g, '')) || '';
      var note = form.querySelector('.form-note');
      if (digits.length !== 11) {
        note.textContent = 'Проверьте номер телефона: нужно 10 цифр после +7.';
        note.hidden = false; phone.focus(); return;
      }
      if (form.elements.consent && !form.elements.consent.checked) {
        note.textContent = 'Отметьте согласие на обработку персональных данных — без него мы не можем принять заявку.';
        note.hidden = false; return;
      }
      // Заявка уходит вместе с источником: журнал на сервере + Телеграм-чат (api/lead.php)
      var lead = {
        name: (form.elements.name && form.elements.name.value) || '',
        phone: phone.value,
        interest: (form.querySelector('input[name=interest]:checked') || {}).value || '',
        page: location.pathname,
        landing: store.get('arpel-landing'),
        referrer: store.get('arpel-ref'),
        utm: JSON.parse(store.get('arpel-utm') || '{}'),
        consent: true,
        website: (form.elements.website && form.elements.website.value) || ''
      };
      var btn = form.querySelector('button[type=submit]');
      var label = btn.textContent;
      btn.disabled = true; btn.textContent = 'Отправляем…';
      note.hidden = true;
      fetch('/api/lead.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(lead) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok) throw j; }); })
        .then(function () {
          form.reset();
          note.textContent = 'Спасибо! Заявка отправлена, мы перезвоним вам в ближайшее время.';
          note.hidden = false;
          if (window.ym && window.ARPEL_YM) window.ym(window.ARPEL_YM, 'reachGoal', 'lead');
        })
        .catch(function () {
          note.innerHTML = 'Заявка пока не ушла - позвоните нам: <a href="tel:+79295768740">+7 929 576-87-40</a>';
          note.hidden = false;
        })
        .then(function () { btn.disabled = false; btn.textContent = label; });
    });
  });
})();
