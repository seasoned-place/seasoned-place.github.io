// Both articles use the same stream. Skip local previews and test visits.
const measurementId = 'G-DRTKH18FSR';
const params = new URLSearchParams(location.search);
if (location.origin === 'https://seasoned-place.github.io' &&
    !params.has('edit') && !params.has('review') && !params.has('preview') &&
    params.get('analytics') !== 'off' && !window['ga-disable-' + measurementId]) {
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }

  gtag('consent', 'default', {
    ad_storage:'denied', ad_user_data:'denied', ad_personalization:'denied'
  });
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
  observeArticle(name => gtag('event', name));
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
