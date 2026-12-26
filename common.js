/* ==========================================================================
   تلاوتي — common.js
   نظام الثيم الموحّد + أدوات مشتركة. لا يستخدم أي مسارات نسبية.
   يُحمَّل في آخر <body> قبل سكربت كل صفحة، أما تطبيق الثيم المحفوظ فيتم
   بسطر صغير داخل <head> في كل صفحة لمنع وميض الثيم الخاطئ.
   ========================================================================== */
(function(){
'use strict';
var T = window.Talawaty = {};
var root = document.documentElement;

/* ---------- ثوابت ---------- */
T.SURAHS = ["الفاتحة","البقرة","آل عمران","النساء","المائدة","الأنعام","الأعراف","الأنفال","التوبة","يونس","هود","يوسف","الرعد","إبراهيم","الحجر","النحل","الإسراء","الكهف","مريم","طه","الأنبياء","الحج","المؤمنون","النور","الفرقان","الشعراء","النمل","القصص","العنكبوت","الروم","لقمان","السجدة","الأحزاب","سبأ","فاطر","يس","الصافات","ص","الزمر","غافر","فصلت","الشورى","الزخرف","الدخان","الجاثية","الأحقاف","محمد","الفتح","الحجرات","ق","الذاريات","الطور","النجم","القمر","الرحمن","الواقعة","الحديد","المجادلة","الحشر","الممتحنة","الصف","الجمعة","المنافقون","التغابن","الطلاق","التحريم","الملك","القلم","الحاقة","المعارج","نوح","الجن","المزمل","المدثر","القيامة","الإنسان","المرسلات","النبأ","النازعات","عبس","التكوير","الانفطار","المطففين","الانشقاق","البروج","الطارق","الأعلى","الغاشية","الفجر","البلد","الشمس","الليل","الضحى","الشرح","التين","العلق","القدر","البينة","الزلزلة","العاديات","القارعة","التكاثر","العصر","الهمزة","الفيل","قريش","الماعون","الكوثر","الكافرون","النصر","المسد","الإخلاص","الفلق","الناس"];
T.AYAHS = [7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6];
T.API_RECITERS = 'https://www.mp3quran.net/api/v3/reciters?language=ar';
T.KEYS = {
  theme: 'theme',                         // نفس المفتاح القديم (قيمة نصية: light | dark)
  last: 'talawaty_last',                  // نفس المفتاح القديم (آخر تلاوة)
  history: 'talawaty_history',            // سجل آخر التلاوات
  favReciters: 'talawaty_fav_reciters',   // القراء المفضلون
  favDuas: 'talawaty_fav_duas',           // الأدعية المفضلة
  tafsirFont: 'talawaty_tafsir_font',     // حجم خط التفسير
  lastChoice: 'talawaty_last_choice',     // آخر قارئ ورواية اختارهما المستخدم
  coverStyle: 'talawaty_cover_style'      // شكل الغلاف: surah | reciter
};
var RECITERS_CACHE_KEY = 'talawaty_reciters_v2';

/* ---------- أدوات عامة ---------- */
T.$ = function(id){ return document.getElementById(id); };
T.esc = function(v){
  return String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/'/g,'&#39;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
};
T.norm = function(t){
  t = String(t == null ? '' : t);
  t = t.replace(/[\u0660-\u0669]/g, function(d){ return d.charCodeAt(0) - 1632; })
       .replace(/[\u06F0-\u06F9]/g, function(d){ return d.charCodeAt(0) - 1776; });
  return t.replace(/[\u064B-\u065F\u0670\u0640]/g,'')
          .replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/ؤ/g,'و').replace(/ئ/g,'ي')
          .replace(/\s+/g,' ').trim().toLowerCase();
};
T.pad3 = function(n){ return String(n).padStart(3,'0'); };
T.fmt = function(sec){ sec = Math.floor(sec || 0); return Math.floor(sec/60) + ':' + String(sec % 60).padStart(2,'0'); };
T.debounce = function(fn, ms){ var t; return function(){ var a = arguments, c = this; clearTimeout(t); t = setTimeout(function(){ fn.apply(c, a); }, ms); }; };

/* ---------- التخزين المحلي (آمن حتى لو كان معطّلًا) ---------- */
T.store = {
  get: function(k, def){ try{ var v = localStorage.getItem(k); return v == null ? def : JSON.parse(v); }catch(e){ return def; } },
  set: function(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); return true; }catch(e){ return false; } },
  remove: function(k){ try{ localStorage.removeItem(k); }catch(e){} }
};

/* ---------- الثيم الموحّد ---------- */
function currentTheme(){ return root.getAttribute('data-theme') === 'light' ? 'light' : 'dark'; }
function syncThemeUI(){
  var t = currentTheme();
  var meta = document.querySelector('meta[name="theme-color"]');
  if(!meta){ meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta); }
  meta.content = t === 'light' ? '#f6f1e4' : '#0f2b28';
  var label = t === 'light' ? 'التبديل إلى الوضع الليلي' : 'التبديل إلى الوضع النهاري';
  var btns = document.querySelectorAll('.theme-btn');
  for(var i = 0; i < btns.length; i++){
    btns[i].textContent = t === 'light' ? '🌙' : '☀️';
    btns[i].setAttribute('aria-label', label);
    btns[i].title = label;
  }
}
T.getTheme = currentTheme;
T.setTheme = function(t, persist){
  t = t === 'light' ? 'light' : 'dark';
  root.setAttribute('data-theme', t);
  if(persist !== false){ try{ localStorage.setItem(T.KEYS.theme, t); }catch(e){} }
  syncThemeUI();
};
(function initTheme(){
  var saved = null;
  try{ saved = localStorage.getItem(T.KEYS.theme); }catch(e){}
  if(saved === 'light' || saved === 'dark') root.setAttribute('data-theme', saved);
  syncThemeUI();
  var btns = document.querySelectorAll('.theme-btn');
  for(var i = 0; i < btns.length; i++){
    btns[i].addEventListener('click', function(){ T.setTheme(currentTheme() === 'light' ? 'dark' : 'light'); });
  }
  // مزامنة الثيم بين التبويبات المفتوحة
  window.addEventListener('storage', function(e){
    if(e.key === T.KEYS.theme && (e.newValue === 'light' || e.newValue === 'dark')){ T.setTheme(e.newValue, false); }
  });
})();

/* ---------- الشبكة ---------- */
T.fetchRetry = function(url, opts, tries, timeoutMs){
  tries = tries || 3; timeoutMs = timeoutMs || 20000;
  return new Promise(function(resolve, reject){
    var ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = ctl ? setTimeout(function(){ ctl.abort(); }, timeoutMs) : null;
    var o = Object.assign({}, opts || {});
    if(ctl) o.signal = ctl.signal;
    fetch(url, o).then(function(r){
      if(timer) clearTimeout(timer);
      if(!r.ok) throw new Error('HTTP ' + r.status);
      resolve(r);
    }).catch(function(err){
      if(timer) clearTimeout(timer);
      if(tries <= 1) return reject(err);
      setTimeout(function(){ T.fetchRetry(url, opts, tries - 1, timeoutMs).then(resolve, reject); }, 700 * (4 - tries) + 400);
    });
  });
};

/* قائمة القراء: تُجلب مرة واحدة وتُخزَّن في الذاكرة وفي sessionStorage (6 ساعات) */
var recitersPromise = null;
T.getReciters = function(force){
  if(recitersPromise && !force) return recitersPromise;
  var p;
  var cached = null;
  if(!force){
    try{ cached = JSON.parse(sessionStorage.getItem(RECITERS_CACHE_KEY) || 'null'); }catch(e){}
  }
  if(cached && Array.isArray(cached.d) && cached.d.length && (Date.now() - cached.t) < 6 * 3600 * 1000){
    p = Promise.resolve(cached.d);
  }else{
    p = T.fetchRetry(T.API_RECITERS).then(function(r){ return r.json(); }).then(function(j){
      var list = j && j.reciters;
      if(!Array.isArray(list) || !list.length) throw new Error('empty-reciters');
      var slim = list.map(function(r){
        return {
          id: r.id, name: String(r.name || ''),
          moshaf: (Array.isArray(r.moshaf) ? r.moshaf : []).map(function(m){
            return { id: m.id, name: String(m.name || ''), server: T.normServer(typeof m.server === 'string' ? m.server : ''), surah_list: String(m.surah_list || '') };
          })
        };
      });
      try{ sessionStorage.setItem(RECITERS_CACHE_KEY, JSON.stringify({ t: Date.now(), d: slim })); }catch(e){}
      return slim;
    });
  }
  recitersPromise = p;
  p.catch(function(){ if(recitersPromise === p) recitersPromise = null; });
  return p;
};
// يضمن أن عنوان الخادم ينتهي بـ / (حتى لا تُبنى روابط ملفات مشوّهة) بعد ترقية http→https لنطاقات mp3quran.net
T.normServer = function(srv){
  srv = T.upgradeUrl(String(srv || '').trim());
  return (srv && !/\/$/.test(srv)) ? srv + '/' : srv;
};
T.moshafNums = function(m){
  return String((m && m.surah_list) || '').split(',').map(function(x){ return parseInt(x, 10); }).filter(function(n){ return n >= 1 && n <= 114; });
};
// الرواية الافتراضية: الأكثر سورًا (وعند التساوي الأولى في بيانات الـ API)
T.pickDefaultMoshaf = function(list){
  var best = null, bestCount = -1;
  (list || []).forEach(function(m){
    var c = T.moshafNums(m).length;
    if(c > bestCount){ best = m; bestCount = c; }
  });
  return best;
};

/* ---------- التحقق من الروابط ---------- */
var STATIC_AUDIO_HOSTS = ['mp3quran.net'];
T.ADHAN_PATH_RE = /^audio\/adhan\/[A-Za-z0-9._-]+\.mp3$/;
function isMp3quranHost(host){
  host = String(host || '').toLowerCase();
  for(var i = 0; i < STATIC_AUDIO_HOSTS.length; i++){
    var h = STATIC_AUDIO_HOSTS[i];
    if(host === h || host.slice(-(h.length + 1)) === '.' + h) return true;
  }
  return false;
}
// ترقية http إلى https لخوادم mp3quran.net فقط (خوادم القراء في الـAPI الرسمي كلها https،
// وهذه الترقية تحمي البيانات المخزّنة أو القادمة من الـAPI؛ أما الروابط الممرّرة من الخارج فتُرفض إن كانت http).
T.upgradeUrl = function(u){
  if(typeof u !== 'string') return u;
  var m = /^http:\/\/([^\/?#:@\s]+)(?::(\d+))?([\/?#].*)?$/i.exec(u);   // بعد المضيف: / أو ? أو # أو نهاية النص فقط (يمنع خدعة user@evil.com)
  if(!m || !isMp3quranHost(m[1])) return u;
  if(m[2] && m[2] !== '80') return u;                 // منفذ غير معتاد: لا نخمّن دعمه لـ HTTPS
  return 'https://' + m[1] + (m[3] || '');
};
// فحص سريع (بدون شبكة): HTTPS فقط لمصادر mp3quran.net، أو ملفات الأذان على نفس الموقع
T.safeAudioUrl = function(raw){
  if(typeof raw !== 'string' || !raw || raw.length > 600) return '';
  if(/[\u0000-\u001f\u007f\\]/.test(raw)) return '';
  var u;
  try{ u = new URL(raw, location.href); }catch(e){ return ''; }
  if(u.username || u.password) return '';
  if(u.protocol !== 'https:' && u.protocol !== 'http:') return '';
  // مصادر خارجية: HTTPS صريح في النص نفسه (لا روابط نسبية ولا //host)، ومنفذ 443 الافتراضي فقط
  if(/^https:\/\//i.test(raw) && u.protocol === 'https:' && (u.port === '' || u.port === '443') && isMp3quranHost(u.hostname)) return u.href;
  if(u.origin === location.origin){   // نفس الموقع (بنفس بروتوكول الصفحة، فهو https في الإنتاج)
    var m = u.pathname.match(/(?:^|\/)(audio\/adhan\/[A-Za-z0-9._-]+\.mp3)$/);
    if(m && !u.search && !u.hash) return u.href;
  }
  return '';
};
// فحص كامل: إن لم يكن المصدر ضمن القائمة الثابتة، نقبله فقط إذا كان يبدأ بأحد
// خوادم القراء المعلنة في MP3Quran API نفسها (المصدر الموثوق الذي يستخدمه الموقع).
T.validateAudioUrl = function(raw){
  var s = T.safeAudioUrl(raw);
  if(s) return Promise.resolve(s);
  if(typeof raw !== 'string' || !/^https:\/\//i.test(raw) || raw.length > 600) return Promise.resolve('');
  return T.getReciters().then(function(list){
    var u; try{ u = new URL(raw); }catch(e){ return ''; }
    if(u.protocol !== 'https:' || u.username || u.password || !/\.mp3$/i.test(u.pathname)) return '';
    for(var i = 0; i < list.length; i++){
      var ms = list[i].moshaf || [];
      for(var j = 0; j < ms.length; j++){
        var srv = ms[j].server;
        if(srv && /^https:\/\//i.test(srv) && raw.indexOf(srv) === 0) return u.href;
      }
    }
    return '';
  }).catch(function(){ return ''; });
};
// معامل go الخاص بالتفسير PDF: صيغة واحدة فقط ويُعاد بناؤها من الرقم
T.parseTafsirGo = function(raw){
  var m = /^tafsir\.html\?number=(\d{1,3})&pdf=1$/.exec(String(raw || ''));
  if(!m) return '';
  var n = parseInt(m[1], 10);
  return (n >= 1 && n <= 114) ? ('tafsir.html?number=' + n + '&pdf=1') : '';
};

/* ---------- روابط الموقع ---------- */
// نفس صيغة الروابط القديمة تمامًا كي لا تنكسر روابط المشاركة
T.surahLink = function(o){
  return 'surah.html?number=' + o.number +
    '&rid=' + encodeURIComponent(o.rid === undefined || o.rid === null ? '' : o.rid) +
    '&reciter=' + encodeURIComponent(o.reciter || '') +
    '&moshaf=' + encodeURIComponent(o.moshaf || '') +
    '&url=' + encodeURIComponent(o.url || '');
};
// extra (اختياري): {n: رقم السورة, moshaf: اسم الرواية} لاستخدامهما في الوسوم واسم الملف
T.downloadLink = function(url, name, reciter, extra){
  var s = 'download.html?url=' + encodeURIComponent(url) + '&name=' + encodeURIComponent(name) + '&reciter=' + encodeURIComponent(reciter || '');
  if(extra && extra.n) s += '&n=' + encodeURIComponent(extra.n);
  if(extra && extra.moshaf) s += '&moshaf=' + encodeURIComponent(extra.moshaf);
  return s;
};
T.cleanInfo = function(o){
  if(!o || typeof o !== 'object') return null;
  var n = parseInt(o.number, 10);
  if(!(n >= 1 && n <= 114) || typeof o.url !== 'string' || !o.url) return null;
  var rid = (o.rid === undefined || o.rid === null) ? '' : String(o.rid);
  if(!/^\d{0,8}$/.test(rid)) rid = '';
  return {
    number: n, name: T.SURAHS[n - 1], rid: rid,
    reciter: String(o.reciter || '').slice(0, 120), moshaf: String(o.moshaf || '').slice(0, 120),
    url: T.upgradeUrl(o.url), time: Math.max(0, Number(o.time) || 0), ts: Number(o.ts) || 0
  };
};
T.getLast = function(){ return T.cleanInfo(T.store.get(T.KEYS.last, null)); };
T.saveLast = function(info, time){
  var c = T.cleanInfo(info); if(!c) return;
  T.store.set(T.KEYS.last, { number: c.number, name: c.name, rid: c.rid, reciter: c.reciter, moshaf: c.moshaf, url: c.url, time: time || 0, ts: Date.now() });
};
T.getHistory = function(){
  var h = T.store.get(T.KEYS.history, []);
  if(!Array.isArray(h)) return [];
  return h.map(T.cleanInfo).filter(Boolean).slice(0, 5);
};
T.pushHistory = function(info){
  var c = T.cleanInfo(info); if(!c) return;
  var h = T.getHistory().filter(function(x){ return x.url !== c.url; });
  h.unshift({ number: c.number, name: c.name, rid: c.rid, reciter: c.reciter, moshaf: c.moshaf, url: c.url, ts: Date.now() });
  T.store.set(T.KEYS.history, h.slice(0, 5));
};
T.shareWhatsApp = function(o){
  var link = new URL(T.surahLink(o), location.href).href;
  var text = 'سورة ' + o.name + ' بصوت ' + o.reciter + '\nاستمع وحمّل من تلاوتي:\n' + link;
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
};

/* ---------- المفضلة (محلية فقط) ---------- */
T.favs = function(key){
  function read(){ var v = T.store.get(key, []); return Array.isArray(v) ? v.map(String) : []; }
  return {
    list: read,
    has: function(id){ return read().indexOf(String(id)) !== -1; },
    toggle: function(id){
      id = String(id); var l = read(), i = l.indexOf(id);
      if(i === -1) l.unshift(id); else l.splice(i, 1);
      if(!T.store.set(key, l.slice(0, 200))) return null;   // فشل الحفظ (تخزين معطّل/ممتلئ)
      return i === -1;
    }
  };
};

/* ---------- مسح بيانات الموقع المحفوظة (ما عدا الثيم) ---------- */
T.clearLocalData = function(){
  [T.KEYS.last, T.KEYS.history, T.KEYS.favReciters, T.KEYS.favDuas, T.KEYS.tafsirFont, T.KEYS.lastChoice, T.KEYS.coverStyle].forEach(T.store.remove);
  try{ sessionStorage.removeItem(RECITERS_CACHE_KEY); }catch(e){}
};

/* ---------- واجهة: إشعار / حالات / نسخ ---------- */
var toastTimer = null;
T.toast = function(msg){
  var el = document.getElementById('toast');
  if(!el){ el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = msg; el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function(){ el.hidden = true; }, 2200);
};
// kind: '' | 'error'. retry: دالة اختيارية لإظهار زر "إعادة المحاولة"
T.setStatus = function(el, msg, kind, retry, title){
  el.hidden = false;           // يلغي خاصية hidden أيضًا (صفحة الأدعية تستخدمها)، وليس style.display فقط
  el.style.display = '';
  el.className = 'status' + (kind ? ' ' + kind : '');
  el.textContent = '';
  if(title){ var t = document.createElement('span'); t.className = 'state-title'; t.textContent = title; el.appendChild(t); }
  el.appendChild(document.createTextNode(msg));
  if(retry){
    var b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-gold'; b.textContent = 'إعادة المحاولة';
    b.addEventListener('click', retry);
    el.appendChild(document.createElement('br')); el.appendChild(b);
  }
};
T.copy = function(text){
  return new Promise(function(resolve, reject){
    function fallback(){
      try{
        var ta = document.createElement('textarea');
        ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        ok ? resolve() : reject(new Error('copy-failed'));
      }catch(e){ reject(e); }
    }
    if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(text).then(resolve, fallback); }
    else fallback();
  });
};
T.loadScript = function(src){
  return new Promise(function(resolve, reject){
    var s = document.createElement('script'); s.src = src; s.async = true;
    s.onload = resolve; s.onerror = function(){ reject(new Error('load-failed:' + src)); };
    document.head.appendChild(s);
  });
};

/* ---------- صف سورة + مشغّل مضمّن (الرئيسية وصفحة القارئ) ---------- */
var SHARE_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg>';
T.createRow = function(info){
  var row = document.createElement('div');
  row.className = 'row';
  row.dataset.info = JSON.stringify(info);
  var hasRid = info.rid !== undefined && info.rid !== null && info.rid !== '';
  var rec = hasRid ? '<a href="reciter.html?id=' + encodeURIComponent(info.rid) + '">' + T.esc(info.reciter) + '</a>' : T.esc(info.reciter);
  row.innerHTML =
    '<div class="row-top">' +
      '<span class="num" aria-hidden="true">' + T.esc(parseInt(info.number, 10) || '') + '</span>' +
      '<div class="info">' +
        '<a class="surah-name" href="' + T.esc(T.surahLink(info)) + '">سورة ' + T.esc(info.name) + '</a>' +
        '<span class="reciter-name">' + rec + ' — ' + T.esc(info.moshaf) + '</span>' +
      '</div>' +
      '<div class="btn-group">' +
        '<button type="button" class="btn btn-line listen-btn" aria-expanded="false">استماع</button>' +
        '<a class="btn btn-gold dl-btn" href="' + T.esc(T.downloadLink(info.url, 'سورة ' + info.name, info.reciter, { n: info.number, moshaf: info.moshaf })) + '">تحميل</a>' +
        '<button type="button" class="btn btn-wa share-btn" aria-label="مشاركة سورة ' + T.esc(info.name) + ' على واتساب">' + SHARE_SVG + '<span>مشاركة</span></button>' +
      '</div>' +
    '</div>' +
    '<div class="audio-wrap"><audio aria-label="مشغّل التلاوة" controls preload="none"></audio><p class="row-msg" role="status" hidden></p></div>';
  return row;
};
T.bindPlayers = function(container){
  var openRow = null, lastTick = 0;
  function msg(row, text){
    var p = row.querySelector('.row-msg');
    if(!text){ p.hidden = true; p.textContent = ''; } else { p.hidden = false; p.textContent = text; }
  }
  function closeRow(row){
    var a = row.querySelector('audio'), b = row.querySelector('.listen-btn');
    a.pause(); a.removeAttribute('src'); a.load();
    row.querySelector('.audio-wrap').classList.remove('open');
    b.classList.remove('playing'); b.setAttribute('aria-expanded', 'false'); b.textContent = 'استماع';
    msg(row, '');
  }
  container.addEventListener('click', function(e){
    var sb = e.target.closest('.share-btn');
    if(sb){ T.shareWhatsApp(JSON.parse(sb.closest('.row').dataset.info)); return; }
    var btn = e.target.closest('.listen-btn');
    if(!btn) return;
    var row = btn.closest('.row');
    var wrap = row.querySelector('.audio-wrap'), audio = row.querySelector('audio');
    if(openRow && openRow !== row) closeRow(openRow);
    if(wrap.classList.contains('open')){ closeRow(row); openRow = null; return; }
    var info = JSON.parse(row.dataset.info);
    msg(row, '');
    audio.src = info.url;
    wrap.classList.add('open'); btn.classList.add('playing'); btn.setAttribute('aria-expanded', 'true'); btn.textContent = 'إغلاق';
    var p = audio.play();
    if(p && p.catch){ p.catch(function(err){ if(err && err.name === 'AbortError') return; msg(row, 'تعذّر تشغيل الملف الآن. جرّب التحميل أو أعد المحاولة لاحقًا.'); }); }
    openRow = row;
    T.saveLast(info, 0); T.pushHistory(info);
  });
  // الأحداث التالية لا تتصاعد (bubble) فنلتقطها في مرحلة الالتقاط
  container.addEventListener('error', function(e){
    if(!(e.target instanceof HTMLAudioElement) || !e.target.getAttribute('src')) return;
    var row = e.target.closest('.row'); if(row) msg(row, 'تعذّر تحميل الملف الصوتي. تحقق من اتصالك بالإنترنت أو جرّب التحميل.');
  }, true);
  container.addEventListener('timeupdate', function(e){
    var a = e.target; if(!(a instanceof HTMLAudioElement)) return;
    var now = Date.now(); if(now - lastTick < 5000) return; lastTick = now;
    var row = a.closest('.row'); if(!row || !row.dataset.info) return;
    T.saveLast(JSON.parse(row.dataset.info), a.currentTime);
  }, true);
  return { reset: function(){ openRow = null; } };
};

/* ---------- عدم الاتصال + زر العودة للأعلى ---------- */
(function(){
  var banner = null;
  function update(){
    if(!navigator.onLine){
      if(!banner){
        banner = document.createElement('div'); banner.className = 'offline-banner'; banner.setAttribute('role', 'status');
        banner.textContent = 'لا يوجد اتصال بالإنترنت — قد لا تعمل التلاوات والتفسير حتى يعود الاتصال.';
        document.body.insertBefore(banner, document.body.firstChild);
      }
    }else if(banner){ banner.remove(); banner = null; }
  }
  window.addEventListener('offline', update); window.addEventListener('online', update); update();

  var top = document.createElement('button');
  top.type = 'button'; top.className = 'to-top'; top.textContent = '↑'; top.setAttribute('aria-label', 'العودة لأعلى الصفحة');
  document.body.appendChild(top);
  var ticking = false;
  window.addEventListener('scroll', function(){
    if(ticking) return; ticking = true;
    requestAnimationFrame(function(){ top.classList.toggle('show', window.scrollY > 700); ticking = false; });
  }, { passive: true });
  top.addEventListener('click', function(){ window.scrollTo({ top: 0 }); });
})();
})();
