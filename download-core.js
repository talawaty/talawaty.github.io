/* ==========================================================================
   تلاوتي — download-core.js
   نظام تحميل التلاوات: غلاف + بيانات وصفية (ID3v2.3) + اسم ملف عربي + تقدّم حقيقي.
   - بلا مكتبات خارجية: كاتب ID3 صغير مكتوب يدويًا (≈ 200 سطر) بدل مكتبة ثقيلة.
   - لا يعيد ترميز الصوت أبدًا: نستبدل وسم ID3 الموجود في بداية الملف ونمرّر بايتات الصوت كما هي.
   - يعمل فقط حين يسمح مصدر الصوت بالقراءة من المتصفح (CORS). وإلا يُبلَّغ المستخدم بوضوح ويُعرض التحميل المباشر.
   يحتاج common.js (Talawaty.SURAHS). يُحمَّل في download.html و reciter.html فقط.
   ========================================================================== */
(function(root){
'use strict';
var T = root.Talawaty || (root.Talawaty = {});
var D = T.dl = {};

D.ALBUM = 'القرآن الكريم - تلاوتي';
D.GENRE = 'Quran Recitation';
D.COVER_SIZE = 600;
D.COVER_STYLES = ['surah', 'reciter'];

/* ---------- أدوات بايتات ---------- */
function concat(arrs){
  var n = 0, i; for(i = 0; i < arrs.length; i++) n += arrs[i].length;
  var out = new Uint8Array(n), o = 0;
  for(i = 0; i < arrs.length; i++){ out.set(arrs[i], o); o += arrs[i].length; }
  return out;
}
function ascii(s){ var o = new Uint8Array(s.length); for(var i = 0; i < s.length; i++) o[i] = s.charCodeAt(i) & 0x7F; return o; }
function utf16le(s){   // مع BOM (FF FE)
  var o = new Uint8Array(2 + s.length * 2); o[0] = 0xFF; o[1] = 0xFE;
  for(var i = 0; i < s.length; i++){ var c = s.charCodeAt(i); o[2 + 2 * i] = c & 255; o[3 + 2 * i] = c >> 8; }
  return o;
}
function u32(n){ return new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]); }
function synchsafe(n){ return new Uint8Array([(n >>> 21) & 127, (n >>> 14) & 127, (n >>> 7) & 127, n & 127]); }
function frame(id, body){ return concat([ascii(id), u32(body.length), new Uint8Array([0, 0]), body]); }
function textUtf16(id, s){ return frame(id, concat([new Uint8Array([1]), utf16le(s)])); }
function textLatin(id, s){ return frame(id, concat([new Uint8Array([0]), ascii(s)])); }

/* ---------- كاتب وسم ID3v2.3 ---------- */
// meta: {title, artist, album, track (رقم أو null), total, genre, lang}، cover: Uint8Array (JPEG) أو null
D.buildTag = function(meta, cover){
  var f = [];
  if(meta.title)  f.push(textUtf16('TIT2', meta.title));
  if(meta.artist){ f.push(textUtf16('TPE1', meta.artist)); f.push(textUtf16('TPE2', meta.artist)); }
  if(meta.album)  f.push(textUtf16('TALB', meta.album));
  if(meta.track)  f.push(textLatin('TRCK', meta.total ? meta.track + '/' + meta.total : String(meta.track)));
  if(meta.genre)  f.push(textLatin('TCON', meta.genre));
  if(meta.lang)   f.push(textLatin('TLAN', meta.lang));
  if(cover && cover.length){
    // APIC: ترميز(0) + MIME + 0 + نوع الصورة (3 = غلاف أمامي) + وصف فارغ + 0 + البيانات
    f.push(frame('APIC', concat([new Uint8Array([0]), ascii('image/jpeg'), new Uint8Array([0, 3, 0]), cover])));
  }
  var frames = concat(f);
  return concat([ascii('ID3'), new Uint8Array([3, 0, 0]), synchsafe(frames.length), frames]);
};
// عدد بايتات وسم ID3v2 الموجود في بداية الملف (0 إن لم يوجد). head: أول 10 بايت على الأقل
D.existingTagSize = function(head){
  if(!head || head.length < 10) return 0;
  if(head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return 0;          // "ID3"
  if(head[3] === 0xFF || head[4] === 0xFF) return 0;
  if((head[6] | head[7] | head[8] | head[9]) & 0x80) return 0;                      // ليست synchsafe
  var size = (head[6] << 21) | (head[7] << 14) | (head[8] << 7) | head[9];
  return 10 + size + ((head[5] & 0x10) ? 10 : 0);                                   // + footer إن وُجد
};
D.looksLikeMp3 = function(b){   // يبحث عن ترويسة إطار MPEG في أول 4KB
  var n = Math.min(b.length - 1, 4096);
  for(var i = 0; i < n; i++){ if(b[i] === 0xFF && (b[i + 1] & 0xE0) === 0xE0) return true; }
  return false;
};

// وسم ID3v1 في نهاية الملف: 128 بايتًا بالضبط تبدأ بالعلامة "TAG". ومع الصيغة الموسَّعة «TAG+» تسبقه 227 بايتًا تبدأ بـ "TAG+".
// tail: آخر ≤ 355 بايتًا من الملف. تعيد عدد البايتات الواجب حذفها (0 إن لم يوجد وسم معروف في الموضع الصحيح).
D.TRAILER_HOLD = 128 + 227;
D.trailingTagSize = function(tail){
  var n = tail.length;
  if(n < 128) return 0;
  if(!(tail[n - 128] === 0x54 && tail[n - 127] === 0x41 && tail[n - 126] === 0x47)) return 0;       // "TAG" في موضعه الصحيح فقط
  var size = 128;
  if(n >= 128 + 227){
    var e = n - 128 - 227;
    if(tail[e] === 0x54 && tail[e + 1] === 0x41 && tail[e + 2] === 0x47 && tail[e + 3] === 0x2B) size += 227;   // "TAG+"
  }
  return size;
};

/* ---------- اسم الملف ---------- */
function utf8len(s){ return (typeof TextEncoder !== 'undefined') ? new TextEncoder().encode(s).length : unescape(encodeURIComponent(s)).length; }
function clean(s){
  return String(s == null ? '' : s)
    .replace(/[\u0000-\u001f\u007f\\\/:*?"<>|]/g, ' ')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/\s+/g, ' ').trim().replace(/^[.\s]+|[.\s]+$/g, '');
}
D.cleanText = clean;
function riwayaSuffix(moshaf){
  var r = clean(String(moshaf || '').split(' - ')[0]);
  if(!r || r.indexOf('حفص') !== -1) return '';       // الرواية الافتراضية لا تُذكر
  return ' (' + Array.from(r).slice(0, 40).join('') + ')';
}
// "سورة البقرة - مشاري العفاسي.mp3" (+ اسم الرواية عند اختلافها عن حفص لمنع الالتباس)
D.fileName = function(o){
  var n = parseInt(o.number, 10), S = T.SURAHS || [];
  var surah = (n >= 1 && n <= 114 && S[n - 1]) ? 'سورة ' + S[n - 1] : (clean(o.title) || 'تلاوة');
  var reciter = clean(o.reciter) || 'تلاوتي', suffix = riwayaSuffix(o.moshaf);
  var fixed = surah + ' - ', ext = '.mp3', budget = 180;           // بايتات UTF-8 (حدّ أغلب أنظمة الملفات 255)
  var chars = Array.from(reciter);
  while(chars.length > 1 && utf8len(fixed + chars.join('') + suffix + ext) > budget) chars.pop();
  return clean(fixed + chars.join('') + suffix) + ext;
};

/* ---------- ذاكرة آمنة للهاتف ---------- */
D.memoryLimit = function(){
  var mem = (typeof navigator !== 'undefined' && navigator.deviceMemory) || 0;
  return (mem && mem <= 2) ? 24 * 1048576 : 48 * 1048576;
};
D.formatBytes = function(b){
  if(!isFinite(b) || b < 0) return '—';
  if(b < 1048576) return Math.max(1, Math.round(b / 1024)) + ' KB';
  return (b / 1048576).toFixed(b < 10485760 ? 2 : 1) + ' MB';
};

/* ---------- الغلاف (Canvas → JPEG) ---------- */
var FONT = '"Reem Kufi","Tajawal","Segoe UI",Tahoma,"DejaVu Sans",Arial,sans-serif';
var fontsPromise = null;
function loadFonts(){
  if(fontsPromise) return fontsPromise;
  fontsPromise = (typeof document === 'undefined' || !document.fonts || !document.fonts.load) ? Promise.resolve() :
    Promise.race([
      Promise.all([document.fonts.load('700 40px "Reem Kufi"', 'سورة'), document.fonts.load('700 40px "Tajawal"', 'القارئ')]).catch(function(){}),
      new Promise(function(r){ setTimeout(r, 2500); })
    ]);
  return fontsPromise;
}
function wrap(ctx, text, maxW){
  var words = String(text).split(' '), lines = [], cur = '';
  words.forEach(function(w){
    var t = cur ? cur + ' ' + w : w;
    if(!cur || ctx.measureText(t).width <= maxW) cur = t; else { lines.push(cur); cur = w; }
  });
  if(cur) lines.push(cur);
  return lines;
}
function fit(ctx, text, maxW, maxLines, start, min, weight){
  var size, lines;
  for(size = start; size >= min; size -= 2){
    ctx.font = weight + ' ' + size + 'px ' + FONT;
    lines = wrap(ctx, text, maxW);
    var ok = lines.length <= maxLines;
    for(var i = 0; ok && i < lines.length; i++) if(ctx.measureText(lines[i]).width > maxW) ok = false;
    if(ok) return { size: size, lines: lines, ok: true };
  }
  ctx.font = weight + ' ' + min + 'px ' + FONT;
  lines = wrap(ctx, text, maxW).slice(0, maxLines);
  return { size: min, lines: lines, ok: false };
}
function drawLines(ctx, fitted, cx, y, lh, color, weight){
  ctx.font = weight + ' ' + fitted.size + 'px ' + FONT; ctx.fillStyle = color;
  fitted.lines.forEach(function(l, i){ ctx.fillText(l, cx, y + i * lh); });
  return y + fitted.lines.length * lh;
}
// o: {number, surah ("سورة الكهف"), reciter, style: 'surah'|'reciter'} → Promise<Uint8Array(JPEG)>
D.makeCover = function(o){
  return loadFonts().then(function(){
    var S = D.COVER_SIZE, c = document.createElement('canvas'); c.width = S; c.height = S;
    var ctx = c.getContext('2d');
    if(!ctx) throw new Error('no-canvas');
    var g = ctx.createRadialGradient(S / 2, S * 0.42, 40, S / 2, S * 0.42, S * 0.78);
    g.addColorStop(0, '#1f6054'); g.addColorStop(0.55, '#133d37'); g.addColorStop(1, '#0a2421');
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    // إطار ذهبي مزدوج + معينات الزوايا
    ctx.strokeStyle = '#d9b862'; ctx.lineWidth = 4; ctx.strokeRect(22, 22, S - 44, S - 44);
    ctx.strokeStyle = 'rgba(217,184,98,.55)'; ctx.lineWidth = 1.5; ctx.strokeRect(36, 36, S - 72, S - 72);
    ctx.fillStyle = '#d9b862';
    [[22, 22], [S - 22, 22], [22, S - 22], [S - 22, S - 22]].forEach(function(p){
      ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(Math.PI / 4); ctx.fillRect(-9, -9, 18, 18); ctx.restore();
    });
    ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    var cx = S / 2, maxW = S - 150;
    // العلامة
    ctx.font = '700 34px ' + FONT; ctx.fillStyle = '#e4c979'; ctx.fillText('تلاوتي', cx, 100);
    // فاصل زخرفي
    ctx.strokeStyle = 'rgba(228,201,121,.7)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(cx - 150, 134); ctx.lineTo(cx - 28, 134); ctx.moveTo(cx + 28, 134); ctx.lineTo(cx + 150, 134); ctx.stroke();
    ctx.font = '26px ' + FONT; ctx.fillStyle = '#e4c979'; ctx.fillText('\u06DE', cx, 143);
    // النصوص: الغلاف حسب الأسلوب
    var bigText = o.style === 'reciter' ? o.reciter : o.surah, smallText = o.style === 'reciter' ? o.surah : o.reciter;
    var big = fit(ctx, bigText, maxW, 1, 84, 56, '700');                // نفضّل سطرًا واحدًا بخط كبير
    if(!big.ok) big = fit(ctx, bigText, maxW, 2, 72, 40, '700');
    var lh = Math.round(big.size * 1.28);
    var y = 250 - (big.lines.length - 1) * lh / 2 + big.size * 0.25;
    var after = drawLines(ctx, big, cx, y, lh, '#f6f1e4', '700');
    var small = fit(ctx, smallText, maxW, 2, 44, 26, '500'), slh = Math.round(small.size * 1.3);
    drawLines(ctx, small, cx, Math.max(after + 6, 372), slh, '#e4c979', '500');
    // رقم السورة
    if(o.number){
      ctx.strokeStyle = '#d9b862'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(cx, 484, 36, 0, Math.PI * 2); ctx.stroke();
      ctx.font = '700 32px ' + FONT; ctx.fillStyle = '#f6f1e4'; ctx.fillText(String(o.number), cx, 495);
    }
    ctx.font = '500 22px ' + FONT; ctx.fillStyle = 'rgba(246,241,228,.75)'; ctx.fillText('القرآن الكريم', cx, 556);
    return new Promise(function(resolve, reject){
      c.toBlob(function(b){
        if(!b) return reject(new Error('cover-failed'));
        b.arrayBuffer().then(function(ab){ resolve(new Uint8Array(ab)); }, reject);
      }, 'image/jpeg', 0.86);
    });
  });
};

/* ---------- فحص قدرة المصدر (CORS) والحجم ---------- */
// → {cors: true|false|null, size: عدد|null, status}
// cors=false: المصدر يردّ لكن بلا إذن CORS؛ cors=null: لا اتصال بالمصدر أصلًا
D.probe = function(url, timeoutMs){
  function req(opts){
    var ctl = new AbortController(), t = setTimeout(function(){ ctl.abort(); }, timeoutMs || 8000);
    var o = Object.assign({ method: 'HEAD', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: ctl.signal }, opts);
    return fetch(url, o).then(function(r){ clearTimeout(t); return r; }, function(e){ clearTimeout(t); throw e; });
  }
  function result(r){
    var len = parseInt(r.headers.get('content-length'), 10);
    return { cors: true, status: r.status, size: isFinite(len) && len > 0 ? len : null };
  }
  // بعض الخوادم ترفض HEAD (405) بلا ترويسات CORS رغم أن GET يعمل بـCORS. لذلك لا نحكم بحظر CORS
  // قبل تجربة GET فعلية نقطعها فور وصول الترويسات (فلا يُنزَّل جسم الملف).
  function getHeadersOnly(){
    var ctl = new AbortController(), t = setTimeout(function(){ ctl.abort(); }, timeoutMs || 8000);
    return fetch(url, { method: 'GET', mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: ctl.signal })
      .then(function(r){ clearTimeout(t); var res = result(r); try{ ctl.abort(); }catch(e){} return res; }, function(e){ clearTimeout(t); throw e; });
  }
  return req({ mode: 'cors' }).then(result, function(){
    return getHeadersOnly().catch(function(){
      return req({ mode: 'no-cors' }).then(function(){ return { cors: false, size: null, status: 0 }; }, function(){ return { cors: null, size: null, status: 0 }; });
    });
  });
};

// هل يدعم المتصفح قراءة الاستجابة كتدفّق (Fetch Streams)؟ يُفحص وقت التشغيل لا بوجود الاسم فقط
D.hasStreams = function(){
  try{ var b = new Response('x').body; return !!(b && b.getReader); }catch(e){ return false; }
};

/* ---------- التنزيل مع إضافة الوسم ---------- */
function DlError(code, extra){ var e = new Error(code); e.code = code; if(extra) Object.assign(e, extra); return e; }
D.DlError = DlError;
// o: {url, tag: Uint8Array, onProgress(received,total), signal, limit, writer (اختياري: كاتب FileSystem)}
// ← {blob|null, size, written}
D.fetchAndTag = function(o){
  var limit = o.limit || D.memoryLimit();
  var opts = { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: o.signal };
  return fetch(o.url, opts).catch(function(e){
    if(o.signal && o.signal.aborted) throw DlError('aborted');
    throw DlError('network');
  }).then(function(resp){
    if(!resp.ok) throw DlError('http', { status: resp.status });
    var ct = (resp.headers.get('content-type') || '').toLowerCase();
    if(ct && !/^(audio\/|application\/octet-stream|binary\/|application\/x-mpeg)/.test(ct)) throw DlError('not-audio');
    var total = parseInt(resp.headers.get('content-length'), 10); if(!isFinite(total) || total <= 0) total = null;
    function dropBody(){ try{ if(resp.body && resp.body.cancel) resp.body.cancel(); }catch(e){} }
    var hasStreams = !!(resp.body && resp.body.getReader);
    if(total && !o.writer && total > limit){ dropBody(); throw DlError('too-large', { size: total, streams: hasStreams }); }

    /* ---- مسار بديل عند غياب Fetch Streams ----
       لا نقرأ الجسم كاملًا إلى الذاكرة إلا إذا كان الحجم معروفًا وضمن الحد. ولا نعتمد على Content-Length وحده:
       نتحقق من الحجم الفعلي بعد القراءة، وأي اختلاف يُرفض دون إنشاء Blob. وإلا نرفض المعالجة فيتحوّل المستدعي
       إلى التحميل المباشر الآمن (ملف دون تعديل). */
    if(!resp.body || !resp.body.getReader){
      if(o.writer || !total){ dropBody(); throw DlError('no-streams', { size: total }); }
      return resp.arrayBuffer().then(function(ab){
        if(ab.byteLength !== total) throw DlError(ab.byteLength > total ? 'size-mismatch' : 'incomplete', { size: ab.byteLength });
        if(ab.byteLength > limit) throw DlError('too-large', { size: ab.byteLength });
        var all = new Uint8Array(ab), sk = D.existingTagSize(all.subarray(0, 10));
        if(!D.looksLikeMp3(all.subarray(sk, sk + 4096 + 1))) throw DlError('not-audio');
        var tailStart = Math.max(sk, all.length - D.TRAILER_HOLD), rm = D.trailingTagSize(all.subarray(tailStart));
        var audio = all.subarray(sk, all.length - rm);
        if(!audio.length) throw DlError('empty');
        return { blob: new Blob([o.tag, audio], { type: 'audio/mpeg' }), size: ab.byteLength, written: false, removed: { id3v2: sk, id3v1: rm } };
      }, function(e){
        if(e && typeof e.code === 'string') throw e;           // أخطاؤنا (DlError) رموزها نصية؛ أما DOMException (AbortError) فرمزه رقم
        if(o.signal && o.signal.aborted) throw DlError('aborted');
        throw DlError('network');
      });
    }

    var reader = resp.body.getReader(), received = 0, parts = [], head = [], headLen = 0, skip = null, skipped = 0;
    var probe = [], probeLen = 0, held = new Uint8Array(0), wrote = Promise.resolve(), removed = { id3v2: 0, id3v1: 0 };
    function sink(bytes){
      if(!bytes.length) return;
      if(o.writer){ wrote = wrote.then(function(){ return o.writer.write(bytes); }); }
      else parts.push(bytes);
    }
    // نحتفظ بآخر 355 بايتًا فقط ولا نُصدر شيئًا منها قبل معرفة نهاية الملف، لنتحقق من وسم ID3v1 في موضعه الصحيح
    function emit(chunk){   // chunk بعد تجاوز وسم ID3v2 القديم
      if(!chunk.length) return;
      if(probeLen < 4096){ var part = chunk.subarray(0, 4096 - probeLen); probe.push(part); probeLen += part.length; }   // أول 4KB من الصوت للتحقق
      held = concat([held, chunk]);
      if(held.length > D.TRAILER_HOLD){
        var cut = held.length - D.TRAILER_HOLD;
        sink(held.subarray(0, cut)); held = held.slice(cut);
      }
    }
    function process(chunk){
      if(skip === null){   // ننتظر 10 بايت لقراءة حجم الوسم القديم
        head.push(chunk); headLen += chunk.length;
        if(headLen < 10) return;
        var all = concat(head); head = [];
        skip = D.existingTagSize(all.subarray(0, 10)); removed.id3v2 = skip;
        if(o.writer){ wrote = wrote.then(function(){ return o.writer.write(o.tag); }); }
        chunk = all;
      }
      if(skipped < skip){
        var take = Math.min(skip - skipped, chunk.length); skipped += take; chunk = chunk.subarray(take);
      }
      emit(chunk);
    }
    function pump(){
      return reader.read().then(function(r){
        if(r.done) return;
        received += r.value.length;
        if(total && received > total){ try{ reader.cancel(); }catch(e){} throw DlError('size-mismatch', { size: received }); }   // وصل أكثر مما أُعلن
        if(!o.writer && received > limit){ try{ reader.cancel(); }catch(e){} throw DlError('too-large', { size: total || received }); }
        process(r.value);
        if(o.onProgress) o.onProgress(received, total);
        return wrote.then(pump);
      }, function(){
        if(o.signal && o.signal.aborted) throw DlError('aborted');
        throw DlError('network');
      });
    }
    return pump().then(function(){
      if(skip === null){ // ملف أقصر من 10 بايت
        var all = concat(head); skip = 0; if(o.writer) wrote = wrote.then(function(){ return o.writer.write(o.tag); }); emit(all);
      }
      return wrote;
    }).then(function(){
      if(!received) throw DlError('empty');
      if(total && received !== total) throw DlError('incomplete');
      if(!probeLen || !D.looksLikeMp3(concat(probe))) throw DlError('not-audio');
      // نهاية الملف: نحذف ID3v1 فقط إن وُجدت علامته الصحيحة، ونُصدر الباقي كما هو
      var rm = D.trailingTagSize(held); removed.id3v1 = rm;
      sink(held.subarray(0, held.length - rm));
      return wrote;
    }).then(function(){
      if(o.writer) return { blob: null, size: received, written: true, removed: removed };
      return { blob: new Blob([o.tag].concat(parts), { type: 'audio/mpeg' }), size: received, written: false, removed: removed };
    });
  });
};
/* ---------- حفظ الملف ---------- */
D.saveBlob = function(blob, filename){
  var url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = filename; a.style.display = 'none';
  document.body.appendChild(a); a.click(); a.remove();
  return url;      // يُلغى لاحقًا بـ URL.revokeObjectURL من المستدعي
};

/* ---------- تجهيز بيانات ملف سورة ---------- */
D.describe = function(o){   // o: {number, reciter, moshaf, style}
  var n = parseInt(o.number, 10), S = T.SURAHS;
  var ok = n >= 1 && n <= 114;
  var surah = ok ? 'سورة ' + S[n - 1] : clean(o.title) || 'تلاوة';
  var reciter = clean(o.reciter) || 'تلاوتي';
  return {
    number: ok ? n : null, surah: surah, reciter: reciter, moshaf: clean(o.moshaf),
    style: D.COVER_STYLES.indexOf(o.style) !== -1 ? o.style : 'surah',
    fileName: D.fileName({ number: n, title: o.title, reciter: reciter, moshaf: o.moshaf }),
    meta: { title: surah, artist: reciter, album: D.ALBUM, track: ok ? n : null, total: ok ? 114 : null, genre: D.GENRE, lang: 'ara' }
  };
};

/* ---------- سرد أخطاء بصياغة واضحة ---------- */
D.errorMessage = function(e, ctx){
  var code = e && e.code;
  if(code === 'aborted') return 'تم إلغاء التحميل.';
  if(code === 'http') return 'رفض المصدر الطلب (رمز ' + e.status + '). قد يكون الملف غير متاح حاليًا.';
  if(code === 'too-large') return 'حجم الملف (' + D.formatBytes(e.size) + ') أكبر من أن يُعالج داخل المتصفح على هذا الجهاز. يمكنك تحميله مباشرة بدون غلاف.';
  if(code === 'incomplete') return 'انقطع التنزيل قبل اكتماله، فلم يُحفظ أي ملف ناقص. أعد المحاولة.';
  if(code === 'not-audio') return 'ردّ المصدر ليس ملفًا صوتيًا صالحًا، فلم يُحفظ شيء.';
  if(code === 'empty') return 'ردّ المصدر فارغ.';
  if(code === 'no-streams') return 'متصفحك لا يدعم معالجة هذا الملف بأمان (حجمه مجهول أو كبير)، لذلك سيُحمَّل مباشرة بدون غلاف.';
  if(code === 'size-mismatch') return 'حجم الملف الذي وصل يخالف الحجم المعلن من المصدر، فلم يُحفظ شيء. أعد المحاولة.';
  if(code === 'network'){
    if(ctx && ctx.cors === false) return 'هذا المصدر لا يسمح للمتصفح بقراءة الملف لإضافة الغلاف (قيود CORS). يمكنك التحميل المباشر بدون غلاف.';
    if(typeof navigator !== 'undefined' && navigator.onLine === false) return 'لا يوجد اتصال بالإنترنت حاليًا.';
    if(ctx && ctx.cors === true) return 'تعذّر تنزيل الملف: انقطع الاتصال أثناء التنزيل، أو أن هذا الملف غير متاح على المصدر. أعد المحاولة، وإن تكرر فجرّب التحميل المباشر.';
    return 'تعذّر الاتصال بالمصدر أو انقطع الاتصال أثناء التنزيل. أعد المحاولة.';
  }
  return 'حدث خطأ غير متوقع أثناء التحضير. يمكنك إعادة المحاولة أو التحميل المباشر.';
};

/* ---------- طابور التحميل الجماعي (تسلسلي، اختياري، قابل للإلغاء) ---------- */
// items: [{url, number, reciter, moshaf}] ، opts: {style, onItem(i, state, info), signal, gap}
// state: 'cover' | 'download' (info.received,total) | 'saved' | 'skipped-large' | 'failed' (info.error)
D.runQueue = function(items, opts){
  var results = [];
  var i = 0;
  function next(){
    if(i >= items.length || (opts.signal && opts.signal.aborted)) return Promise.resolve(results);
    var idx = i++, it = items[idx], d = D.describe({ number: it.number, reciter: it.reciter, moshaf: it.moshaf, style: opts.style });
    function report(s, info){ if(opts.onItem) opts.onItem(idx, s, info || {}); }
    report('cover');
    return D.makeCover({ number: d.number, surah: d.surah, reciter: d.reciter, style: d.style }).catch(function(){ return null; }).then(function(cover){
      var tag = D.buildTag(d.meta, cover);
      report('download', { received: 0, total: null, noCover: !cover });
      return D.fetchAndTag({ url: it.url, tag: tag, signal: opts.signal, limit: opts.limit,
        onProgress: function(r, t){ report('download', { received: r, total: t }); } });
    }).then(function(res){
      var u = D.saveBlob(res.blob, d.fileName);
      setTimeout(function(){ URL.revokeObjectURL(u); }, 20000);   // تحرير مبكر كي لا تتراكم الملفات في ذاكرة الهاتف
      results.push({ index: idx, state: 'saved', size: res.size }); report('saved', { size: res.size, fileName: d.fileName });
    }, function(e){
      if(e && e.code === 'aborted'){ results.push({ index: idx, state: 'aborted' }); report('failed', { error: e }); return; }
      var st = (e && (e.code === 'too-large' || e.code === 'no-streams')) ? 'skipped-large' : 'failed';
      results.push({ index: idx, state: st, error: e }); report(st, { error: e });
    }).then(function(){
      return new Promise(function(r){ setTimeout(r, opts.gap == null ? 700 : opts.gap); });
    }).then(next);
  }
  return next();
};

if(typeof module !== 'undefined' && module.exports) module.exports = D;
})(typeof window !== 'undefined' ? window : globalThis);
