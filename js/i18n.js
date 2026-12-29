/* Xəzər Sürəti — Azərbaycan və ingilis dili */
'use strict';

const STRINGS = {
  az: {
    lead: 'Açıq şəhər: istədiyin yerə sür, mayaklara çat, sürüş, tullan, əz.',
    car: 'Maşın', color: 'Rəng', time: 'Vaxt', weather: 'Hava', traffic: 'Trafik', language: 'Dil',
    sunset: 'Qürub', day: 'Gündüz', night: 'Gecə', cycle: 'Dəyişən', clear: 'Açıq', rain: 'Yağışlı',
    low: 'Az', mid: 'Orta', high: 'Çox', start: 'Başla', record: 'Rekord',
    speed: 'Sürət', strength: 'Möhkəmlik', handling: 'İdarə',
    keys: '↑ W qaz · ↓ S əyləc / geri · ← → sükan · Boşluq nitro · X əl əyləci · H siqnal · C kamera · T təmir · R yola qayıt · P fasilə · M musiqi',
    paused: 'Fasilə', resume: 'Davam et', restart: 'Yenidən başla', menu: 'Menyu',
    wrecked: 'Maşın sıradan çıxdı', repairGo: 'Təmir et və davam et',
    distance: 'Məsafə', topSpeed: 'Ən yüksək sürət', targets: 'Çatılan mayaklar', crashes: 'Qəzalar',
    condition: 'Maşının vəziyyəti', nitro: 'Nitro', unit: 'km/saat',
    brake: 'ƏYLƏC', nitroBtn: 'NİTRO', drift: 'DRIFT',
    newRecord: 'Yeni rekord!', go: 'Yola çıxdıq! Mayaka doğru sür.', nearMiss: 'Az qaldı! +{n}',
    reached: 'Mayaka çatdın! +{n}', jump: 'Tullanış! +{n}', driftScore: 'Drift! +{n}', smash: 'Əzdin! +{n}',
    pickNitro: '+ Nitro', pickRepair: '+ Təmir', repaired: 'Maşın təmir olundu', reset: 'Yola qaytarıldın',
    noFull: 'Tam ekran bu pəncərədə mümkün deyil', target: 'Mayak', failTitle: 'Oyun açılmadı',
    failText: 'Bu cihazda 3D qrafika (WebGL2) işləmir. Chrome, Safari və ya Edge-in yeni versiyasında aç.',
    loading: 'Şəhər qurulur…',
    aPause: 'Fasilə', aCam: 'Kameranı dəyiş', aSound: 'Səs', aMusic: 'Musiqi', aFull: 'Tam ekran', aLeft: 'Sola', aRight: 'Sağa',
    camBtn: 'Kam', soundBtn: 'Səs',
    modeOpen: 'Açıq gəzinti', modeRace: 'Yarış',
    leadRace: 'Sahil şosesində sürətlə yarış: maşınların arasından keç, nitro yığ, rekord qır.',
    keysRace: '↑ W qaz · ↓ S əyləc · ← → sükan · Boşluq nitro · H siqnal · C kamera · T təmir · P fasilə · M musiqi',
    goRace: 'Yarış başladı! Maşınların arasından keç.', oncoming: 'QARŞI ZOLAQ ×2',
  },
  en: {
    lead: 'Open city: drive anywhere, reach the beacons, drift, jump and smash.',
    car: 'Car', color: 'Colour', time: 'Time', weather: 'Weather', traffic: 'Traffic', language: 'Language',
    sunset: 'Sunset', day: 'Day', night: 'Night', cycle: 'Cycle', clear: 'Clear', rain: 'Rain',
    low: 'Light', mid: 'Normal', high: 'Heavy', start: 'Start', record: 'Best',
    speed: 'Speed', strength: 'Strength', handling: 'Handling',
    keys: '↑ W gas · ↓ S brake / reverse · ← → steer · Space nitro · X handbrake · H horn · C camera · T repair · R back to road · P pause · M music',
    paused: 'Paused', resume: 'Resume', restart: 'Restart', menu: 'Menu',
    wrecked: 'Your car is wrecked', repairGo: 'Repair and continue',
    distance: 'Distance', topSpeed: 'Top speed', targets: 'Beacons reached', crashes: 'Crashes',
    condition: 'Car condition', nitro: 'Nitro', unit: 'km/h',
    brake: 'BRAKE', nitroBtn: 'NITRO', drift: 'DRIFT',
    newRecord: 'New record!', go: 'Go! Drive to the beacon.', nearMiss: 'Close call! +{n}',
    reached: 'Beacon reached! +{n}', jump: 'Big jump! +{n}', driftScore: 'Drift! +{n}', smash: 'Smashed! +{n}',
    pickNitro: '+ Nitro', pickRepair: '+ Repair', repaired: 'Car repaired', reset: 'Back on the road',
    noFull: 'Full screen is not available in this window', target: 'Beacon', failTitle: 'The game could not start',
    failText: '3D graphics (WebGL2) is not working on this device. Open it in a current Chrome, Safari or Edge.',
    loading: 'Building the city…',
    aPause: 'Pause', aCam: 'Change camera', aSound: 'Sound', aMusic: 'Music', aFull: 'Full screen', aLeft: 'Left', aRight: 'Right',
    modeOpen: 'Free roam', modeRace: 'Race',
    leadRace: 'Race down the coast highway: weave through traffic, collect nitro, beat your record.',
    keysRace: '↑ W gas · ↓ S brake · ← → steer · Space nitro · H horn · C camera · T repair · P pause · M music',
    goRace: 'Race on! Weave through the traffic.', oncoming: 'ONCOMING LANE ×2',
    camBtn: 'Cam', soundBtn: 'Snd',
  },
};

let LANG = 'az';

function t(key, vars) {
  let s = (STRINGS[LANG] && STRINGS[LANG][key]) || STRINGS.az[key] || key;
  if (vars) for (const k in vars) s = s.replace('{' + k + '}', vars[k]);
  return s;
}

function applyLanguage(lang) {
  LANG = lang === 'en' ? 'en' : 'az';
  /* lang atributu böyük hərflərdə İ / I fərqini düzgün edir */
  document.documentElement.lang = LANG;
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
}
