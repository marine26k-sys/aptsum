// Korean, readable paths for sharing individual analysis tabs.
(() => {
  const modeToPath = Object.freeze({
    complex: '/단지분석',
    compare: '/단지비교',
    region: '/단지랭킹',
    volume: '/거래량랭킹',
    shortval: '/단기저평가',
    peak: '/신고가분석',
    longpeak: '/장기저평가',
    longpeakdong: '/동일권역저평가',
    longpeaklisting: '/저평가',
    listingbudget: '/금액대별',
    listingurgent: '/급매물',
    listingtrend: '/호가변동',
    listingrise: '/호가상승',
    listinggap: '/평형갭',
    listingaskmap: '/호가지수지도',
    newhigh: '/신고가',
    newlow: '/하락거래',
    pyprice: '/평당가',
    inversion: '/전고점회복',
    longtermrise: '/매매변동률',
    jeonselongtermrise: '/전세변동률',
    pricebandrise: '/금액대별변동률',
    gap: '/전세가율',
    subway: '/역세권',
    listingfavorites: '/관심단지'
  });
  const pathToMode = Object.freeze({
    ...Object.fromEntries(Object.entries(modeToPath).map(([mode, path]) => [path, mode])),
    '/실매물저평가': 'longpeaklisting',
    '/단지호가': 'listingbudget',
    '/신고가속보': 'newhigh'
  });
  function isIndividualURL(value = location.href) {
    try {
      const url = new URL(value, location.origin);
      return url.searchParams.get('individual') === '1'
        || decodeURIComponent(url.pathname) === '/단지호가';
    } catch {
      return false;
    }
  }
  function isNewHighWeekURL(value = location.href) {
    try {
      const url = new URL(value, location.origin);
      return url.searchParams.get('nh7') === '1'
        || decodeURIComponent(url.pathname) === '/신고가속보';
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
