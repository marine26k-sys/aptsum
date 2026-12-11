// Readable English paths for sharing individual analysis tabs.
(() => {
  const modeToPath = Object.freeze({
    complex: '/complex',
    compare: '/compare',
    region: '/rank',
    newdeals: '/new-deals',
    volume: '/volume',
    shortval: '/short-value',
    peak: '/high-analysis',
    longpeak: '/long-value',
    longpeakdong: '/same-area',
    longpeaklisting: '/listing-value',
    listingbudget: '/price',
    listingurgent: '/urgent',
    listingtrend: '/naver-change',
    listingrise: '/naver-rise',
    listinggap: '/area-gap',
    listingaskmap: '/naver-map',
    newhigh: '/high',
    newlow: '/drop',
    pyprice: '/unit-price',
    inversion: '/recovery',
    longtermrise: '/sale-change',
    jeonselongtermrise: '/rent-change',
    pricebandrise: '/band-change',
    gap: '/ratio',
    subway: '/subway',
    listingfavorites: '/favorites'
  });
  const pathToMode = Object.freeze({
    ...Object.fromEntries(Object.entries(modeToPath).map(([mode, path]) => [path, mode])),
    '/단지분석': 'complex', '/단지비교': 'compare', '/단지랭킹': 'region',
    '/신규거래': 'newdeals',
    '/거래량랭킹': 'volume', '/단기저평가': 'shortval', '/신고가분석': 'peak',
    '/장기저평가': 'longpeak', '/동일권역저평가': 'longpeakdong', '/저평가': 'longpeaklisting',
    '/금액대별': 'listingbudget', '/급매물': 'listingurgent', '/호가변동': 'listingtrend',
    '/호가상승': 'listingrise', '/평형갭': 'listinggap', '/호가지수지도': 'listingaskmap',
    '/신고가': 'newhigh', '/하락거래': 'newlow', '/평당가': 'pyprice', '/전고점회복': 'inversion',
    '/매매변동률': 'longtermrise', '/전세변동률': 'jeonselongtermrise',
    '/금액대별변동률': 'pricebandrise', '/전세가율': 'gap', '/역세권': 'subway', '/관심단지': 'listingfavorites',
    '/실매물저평가': 'longpeaklisting',
    '/단지호가': 'listingbudget', '/naver-complex': 'listingbudget',
    '/move-up': 'listingbudget',
    '/unit-rank': 'region',
    '/신고가속보': 'newhigh', '/high-alert': 'newhigh'
  });
  function isIndividualURL(value = location.href) {
    try {
      const url = new URL(value, location.origin);
      return url.searchParams.get('individual') === '1'
        || ['/단지호가', '/naver-complex', '/move-up'].includes(decodeURIComponent(url.pathname));
    } catch {
      return false;
    }
  }
  function isNewHighWeekURL(value = location.href) {
    try {
      const url = new URL(value, location.origin);
      return url.searchParams.get('nh7') === '1'
        || ['/신고가속보', '/high-alert'].includes(decodeURIComponent(url.pathname));
    } catch {
      return false;
    }
  }
  function isMoveUpURL(value = location.href) {
    try { return decodeURIComponent(new URL(value, location.origin).pathname) === '/move-up'; }
    catch { return false; }
  }
  function isUnitPriceRankURL(value = location.href) {
    try { return decodeURIComponent(new URL(value, location.origin).pathname) === '/unit-rank'; }
    catch { return false; }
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
  window.APTSUM_TAB_ROUTES = Object.freeze({modeToPath, pathToMode, modeFromURL, isIndividualURL, isNewHighWeekURL, isMoveUpURL, isUnitPriceRankURL});
})();
