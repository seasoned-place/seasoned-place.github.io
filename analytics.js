// One GA4 web stream serves both articles. An empty ID keeps the integration off.
const measurementId = 'G-DRTKH18FSR';
const params = new URLSearchParams(location.search);
if (/^G-[A-Z0-9]+$/.test(measurementId) &&
    location.origin === 'https://seasoned-place.github.io' &&
    !params.has('edit') && !params.has('review') && !params.has('preview')) {
  setupAnalytics();
}

function setupAnalytics() {
  const storageKey = 'seasoned-analytics';
  const disableKey = 'ga-disable-' + measurementId;
  let started = false;
  let enabled = false;
  const panel = document.createElement('aside');
  panel.className = 'analytics-choice';
  panel.setAttribute('aria-label', 'Analytics preferences');
  panel.hidden = true;
  panel.innerHTML = `
    <div>
      <p>Allow Google Analytics cookies to measure visits, approximate locations and research link clicks?</p>
      <details>
        <summary>Privacy details</summary>
        <p class="analytics-status" hidden></p>
        <p>With your permission, Google receives page views, sections viewed, research link clicks,
          the referring site and browser information. Google uses your IP address to estimate your region.
          We use these reports to improve the project pages. Advertising features are off.</p>
        <p>This browser remembers your choice for both pages. Change it any time under Privacy in the footer.
          <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">How Google uses data</a></p>
      </details>
    </div>
    <div class="analytics-actions">
      <button type="button" value="no">Decline</button>
      <button type="button" value="yes">Allow</button>
    </div>`;
  const privacy = document.createElement('button');
  privacy.type = 'button';
  privacy.className = 'analytics-settings';
  privacy.textContent = 'Privacy';
  const separator = document.createElement('span');
  separator.setAttribute('aria-hidden', 'true');
  separator.textContent = '·';
  document.querySelector('footer').append(separator, privacy);
  document.body.append(panel);

  function gtag() { window.dataLayer.push(arguments); }
  function enable() {
    enabled = true;
    window[disableKey] = false;
    if (started) {
      gtag('consent', 'update', {analytics_storage:'granted'});
      return;
    }
    started = true;
    window.dataLayer = window.dataLayer || [];
    gtag('consent', 'default', {
      analytics_storage:'denied', ad_storage:'denied', ad_user_data:'denied', ad_personalization:'denied'
    });
    gtag('consent', 'update', {analytics_storage:'granted'});
    // Set these before initialization so the first page view also omits query strings.
    gtag('set', {
      allow_google_signals:false,
      allow_ad_personalization_signals:false,
      cookie_domain:'none',
      page_location:document.querySelector('link[rel="canonical"]').href,
      page_referrer:document.referrer ? new URL(document.referrer).origin : ''
    });
    gtag('js', new Date());
    gtag('config', measurementId);
    const tag = document.createElement('script');
    tag.async = true;
    tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId;
    document.head.append(tag);
    observeArticle(name => { if (enabled) gtag('event', name); });
  }

  function disable() {
    enabled = false;
    window[disableKey] = true;
    if (started) gtag('consent', 'update', {analytics_storage:'denied'});
    try {
      for (const name of ['_ga', '_ga_' + measurementId.slice(2)]) {
        document.cookie = name + '=; Max-Age=0; Path=/; Secure; SameSite=Lax';
      }
    } catch {} // Cookies may be blocked by the browser.
  }

  let choice;
  try { choice = localStorage.getItem(storageKey); } catch {}
  function apply(value) {
    choice = value;
    if (value === 'yes') enable();
    else disable();
    panel.hidden = true;
  }
  function choose(value) {
    try { localStorage.setItem(storageKey, value); } catch {}
    apply(value);
  }
  for (const button of panel.querySelectorAll('button')) {
    button.onclick = () => {
      const expanded = panel.querySelector('details').open;
      choose(button.value);
      if (expanded && privacy.getBoundingClientRect().top < innerHeight) privacy.focus({preventScroll:true});
    };
  }
  privacy.onclick = () => {
    const status = panel.querySelector('.analytics-status');
    status.hidden = !choice;
    status.textContent = 'Analytics is ' + (enabled ? 'on' : 'off') + ' in this browser.';
    panel.hidden = false;
    panel.querySelector('details').open = true;
    panel.querySelector('summary').focus({preventScroll:true});
  };
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape' && choice) {
      panel.hidden = true;
      privacy.focus({preventScroll:true});
    }
  });
  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) apply(event.newValue);
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    try {
      const current = localStorage.getItem(storageKey);
      if (current !== choice) apply(current);
    } catch {}
  });
  if (params.get('analytics') === 'off') choose('no');
  else if (choice === 'yes' || choice === 'no') apply(choice);
  else {
    // Leave the full-screen introduction clear until the reader scrolls down.
    const home = document.querySelector('#home');
    if (!home) panel.hidden = false;
    else new IntersectionObserver(([entry]) => {
      // Anchor navigation leaves a strip of the intro behind the fixed header.
      if (!choice) panel.hidden = entry.intersectionRatio >= .35;
    }, {threshold:.35}).observe(home);
  }
}

function observeArticle(send) {
  // Count completed transitions on arrival. A click queued just before unloading
  // the main article can be lost, and delaying navigation would slow the reader.
  if (location.pathname === '/preseasoned-slam.html' && document.referrer &&
      performance.getEntriesByType('navigation')[0]?.type === 'navigate') {
    const from = new URL(document.referrer);
    if (from.origin === location.origin && ['/', '/index.html'].includes(from.pathname)) {
      send('open_slam_page');
    }
  }
  const resources = new Map([
    ['https://arxiv.org/abs/2612.41439', 'open_arxiv'],
    ['https://huggingface.co/datasets/Y-Jang/seasoned-place', 'open_dataset'],
    ['https://github.com/JeonghwaHeo/seasoned-place', 'open_evaluation_code'],
    ['https://github.com/tentothepowerof3/preseasoned_slam', 'open_slam_code']
  ]);
  function clicked(event) {
    const link = event.target.closest('main a[href]');
    if (!link || !event.isTrusted) return;
    const action = resources.get(link.href.split('#')[0]);
    if (action) send(action);
  }
  document.addEventListener('click', clicked, true);
  document.addEventListener('auxclick', event => { if (event.button === 1) clicked(event); }, true);

  const sections = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      sections.unobserve(entry.target);
      send('view_' + entry.target.id.replaceAll('-', '_'));
    }
  });
  document.querySelectorAll('main > .chapter[id], main > #overview, main > #resources, main > #setup')
    .forEach(section => sections.observe(section));
}
