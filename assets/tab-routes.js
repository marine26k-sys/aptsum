// Readable English paths for sharing individual analysis tabs.
(() => {
  const modeToPath = Object.freeze({
    complex: '/apartment-analysis',
    compare: '/apartment-compare',
    region: '/apartment-ranking',
    volume: '/transaction-volume',
    shortval: '/short-term-undervalued',
    peak: '/new-high-analysis',
    longpeak: '/long-term-undervalued',
    longpeakdong: '/same-area-undervalued',
    longpeaklisting: '/listing-undervalued',
    listingbudget: '/price-range',
    listingurgent: '/urgent-listings',
    listingtrend: '/asking-price-change',
    listingrise: '/asking-price-rise',
    listinggap: '/area-gap',
    listingaskmap: '/asking-price-map',
    newhigh: '/new-high',
    newlow: '/price-drop-trades',
    pyprice: '/price-per-pyeong',
    inversion: '/peak-recovery',
    longtermrise: '/sale-price-change',
    jeonselongtermrise: '/rental-price-change',
    pricebandrise: '/price-band-change',
    gap: '/rental-ratio',
    subway: '/near-subway',
    listingfavorites: '/favorite-complexes'
  });
  const pathToMode = Object.freeze({
    ...Object.fromEntries(Object.entries(modeToPath).map(([mode, path]) => [path, mode])),
    '/단지분석': 'complex', '/단지비교': 'compare', '/단지랭킹': 'region',
    '/거래량랭킹': 'volume', '/단기저평가': 'shortval', '/신고가분석': 'peak',
    '/장기저평가': 'longpeak', '/동일권역저평가': 'longpeakdong', '/저평가': 'longpeaklisting',
    '/금액대별': 'listingbudget', '/급매물': 'listingurgent', '/호가변동': 'listingtrend',
    '/호가상승': 'listingrise', '/평형갭': 'listinggap', '/호가지수지도': 'listingaskmap',
    '/신고가': 'newhigh', '/하락거래': 'newlow', '/평당가': 'pyprice', '/전고점회복': 'inversion',
    '/매매변동률': 'longtermrise', '/전세변동률': 'jeonselongtermrise',
    '/금액대별변동률': 'pricebandrise', '/전세가율': 'gap', '/역세권': 'subway', '/관심단지': 'listingfavorites',
    '/실매물저평가': 'longpeaklisting',
    '/단지호가': 'listingbudget', '/complex-listings': 'listingbudget',
    '/신고가속보': 'newhigh', '/new-high-alert': 'newhigh'
  });
  function isIndividualURL(value = location.href) {
    try {
      const url = new URL(value, location.origin);
      return url.searchParams.get('individual') === '1'
        || ['/단지호가', '/complex-listings'].includes(decodeURIComponent(url.pathname));
    } catch {
      return false;
    }
  }
  function isNewHighWeekURL(value = location.href) {
    try {
      const url = new URL(value, location.origin);
      return url.searchParams.get('nh7') === '1'
        || ['/신고가속보', '/new-high-alert'].includes(decodeURIComponent(url.pathname));
    } catch {
      return false;
    }
  }
  function modeFromURL(value = location.href) {
    try {
      const url = new URL(value, location.origin);
      const mode = url.searchParams.get('m');
      if (mode) return mode;
      return pathToMode[decodeURIComponent(url.pathname)] || '';
    } catch {
      return '';
    }
  }
  window.APTSUM_TAB_ROUTES = Object.freeze({modeToPath, pathToMode, modeFromURL, isIndividualURL, isNewHighWeekURL});
})();
