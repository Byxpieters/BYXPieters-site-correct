(function () {
  // Menu op mobiel
  var knop = document.getElementById('navToggle');
  var links = document.getElementById('navLinks');
  function menu(open) {
    links.classList.toggle('open', open);
    knop.classList.toggle('open', open);
    knop.setAttribute('aria-expanded', String(open));
    document.body.style.overflow = open ? 'hidden' : '';
  }
  if (knop && links) {
    knop.addEventListener('click', function () { menu(!links.classList.contains('open')); });
    links.addEventListener('click', function (e) { if (e.target.closest('a')) menu(false); });
  }

  // Privacybeleid openen vanaf het formulier
  var privacy = document.getElementById('privacyModal');
  var link = document.getElementById('privacyLink');
  if (privacy && link) {
    link.addEventListener('click', function (e) { e.preventDefault(); privacy.classList.add('open'); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') privacy.classList.remove('open'); });
  }

  // Balk onderaan op mobiel: weg zodra het formulier in beeld komt
  var balk = document.getElementById('fietsBalk');
  var vak = document.getElementById('reserveer');
  if (balk && vak) {
    var zetBalk = function () {
      balk.classList.toggle('weg', vak.getBoundingClientRect().top < window.innerHeight - 80);
    };
    window.addEventListener('scroll', zetBalk, { passive: true });
    window.addEventListener('resize', zetBalk);
    zetBalk();
  }

  // Formulier via Web3Forms, zoals op de homepage
  var form = document.getElementById('fietsForm');
  var status = document.getElementById('fietsStatus');
  if (!form) return;
  var onderwerp = form.elements.subject;

  function zetOnderwerp() {
    var k = form.querySelector('input[name="keuze"]:checked');
    onderwerp.value = k.getAttribute('data-onderwerp') + ': ' + onderwerp.getAttribute('data-fiets');
  }
  form.addEventListener('change', zetOnderwerp);

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    zetOnderwerp();
    var verstuur = form.querySelector('button[type="submit"]');
    var tekst = verstuur.textContent;
    var reservatie = form.querySelector('input[name="keuze"]:checked').getAttribute('data-onderwerp') === 'Reservatie';
    verstuur.disabled = true;
    verstuur.textContent = 'Bezig met versturen';
    status.className = 'fiets-formstatus';
    status.textContent = '';
    fetch(form.action, { method: 'POST', body: new FormData(form) })
      .then(function (r) { return r.json(); })
      .then(function (r) {
        if (!r.success) throw new Error();
        status.classList.add('goed');
        status.textContent = reservatie
          ? 'Je aanvraag is verstuurd. Ik bevestig zo snel mogelijk, met de betaalgegevens voor het voorschot.'
          : 'Je aanvraag is verstuurd. Ik neem zo snel mogelijk contact op.';
        form.reset();
        zetOnderwerp();
      })
      .catch(function () {
        status.classList.add('fout');
        status.textContent = 'Je aanvraag is niet verstuurd. Probeer het opnieuw, of bel of app me op +32 499 03 26 80.';
      })
      .then(function () {
        verstuur.disabled = false;
        verstuur.textContent = tekst;
      });
  });
})();
