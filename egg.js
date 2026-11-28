/* Petit secret : 3 clics sur le logo « FDC » (ou sur le titre de la page sur téléphone) → tout s'effondre
   avec de la vraie gravité, Yoco est caché dans les débris, on le glisse au milieu, puis tout remonte.
   Purement visuel : aucune donnée n'est touchée. */
(function () {
  "use strict";
  var TXT = {
    fr: { fix: "Ne t'inquiète pas, Yoco est là pour réparer ta bêtise !", hint: "Yoco est coincé sous les débris… glisse-le au milieu", zone: "Dépose ici", bravo: "Bravo, tout est réparé !", sub: "Yoco a tout remis en place" },
    en: { fix: "Don't worry, Yoco is here to fix your mess!", hint: "Yoco is stuck under the debris… drag him to the middle", zone: "Drop here", bravo: "Well done, everything is fixed!", sub: "Yoco put everything back" },
    pl: { fix: "Spokojnie, Yoco naprawi twoją wpadkę!", hint: "Yoco utknął pod gruzem… przeciągnij go na środek", zone: "Upuść tutaj", bravo: "Brawo, wszystko naprawione!", sub: "Yoco wszystko poukładał" },
    it: { fix: "Non preoccuparti, Yoco è qui per rimediare al tuo pasticcio!", hint: "Yoco è bloccato sotto le macerie… trascinalo al centro", zone: "Rilascia qui", bravo: "Bravo, tutto è riparato!", sub: "Yoco ha rimesso tutto a posto" }
  };
  var busy = false, clicks = [];
  function T() { var l = (window.FDCI18N && FDCI18N.lang) || "fr"; return TXT[l] || TXT.fr; }
  function calmMode() { return document.documentElement.getAttribute("data-motion") === "off" || !Element.prototype.animate || !("translate" in document.documentElement.style); }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  function run() {
    if (busy) return; busy = true;
    var t = T(), calm = calmMode(), de = document.documentElement;
    var main = document.getElementById("main"), vh = window.innerHeight, vw = window.innerWidth;
    var mainOK = main && main.scrollHeight > 0;
    var mRect = mainOK ? main.getBoundingClientRect() : { top: 0, bottom: vh, left: 0 };
    var st0 = mainOK ? main.scrollTop : 0;
    var maxScroll = mainOK ? Math.max(0, main.scrollHeight - main.clientHeight) : 0;
    var P = []; // pièces
    var sb0 = mainOK ? main.style.scrollBehavior : ""; if (mainOK) main.style.scrollBehavior = "auto"; var rsb0 = de.style.scrollBehavior; de.style.scrollBehavior = "auto";

    /* ---------- collecte des pièces ---------- */
    if (!calm) {
      var all = document.body.querySelectorAll("*"), vis = [], other = [];
      for (var i = 0; i < all.length; i++) {
        var e = all[i], tg = e.tagName;
        if (/^(SCRIPT|STYLE|LINK|OPTION|HEAD|META|BR|PATH|CIRCLE|RECT|LINE|G|DEFS|USE)$/i.test(tg) || e.closest("#egg") || e.hidden) continue;
        var r = e.getBoundingClientRect();
        if (r.width < 5 || r.height < 5) continue;
        var cs = getComputedStyle(e);
        if (cs.visibility === "hidden" || cs.display === "none" || cs.position === "fixed") continue;
        var leaf = e.children.length === 0 || /^(BUTTON|INPUT|SELECT|IMG|SVG|TABLE|TEXTAREA)$/.test(tg);
        if (!leaf) leaf = (cs.backgroundColor !== "rgba(0, 0, 0, 0)" && cs.backgroundColor !== "transparent") || cs.boxShadow !== "none" || cs.backgroundImage !== "none" || cs.borderTopWidth !== "0px";
        if (!leaf) continue;
        if (e.children.length && r.height > 240) continue;     // grands conteneurs : on les laisse en place (le « sol »)
        if (r.width > vw * 0.98 && r.height > 160) continue;
        var inMain = mainOK && main.contains(e) && e !== main;
        var top = inMain ? r.top - mRect.top + st0 : r.top;     // coordonnées « document » dans #main, sinon écran
        var o = { e: e, inMain: inMain, top: top, h: r.height, w: r.width, cx: r.left + r.width / 2, disp: cs.display };
        var onScreen = r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
        (onScreen ? vis : other).push(o);
      }
      function shuffle(a) { for (var k = a.length - 1; k > 0; k--) { var j = (Math.random() * (k + 1)) | 0, x = a[k]; a[k] = a[j]; a[j] = x; } return a; }
      shuffle(vis); shuffle(other);
      P = vis.slice(0, 230).concat(other.slice(0, 300 - Math.min(230, vis.length)));
    }
    P.forEach(function (p) {
      p.sd = p.e.style.display; p.st = p.e.style.translate; p.sr = p.e.style.rotate;
      if (p.disp === "inline") p.e.style.display = "inline-block";   // translate ne s'applique pas aux éléments « inline »
      p.dx = 0; p.dy = 0; p.vy = 0; p.vx = 0; p.rot = 0; p.vr = 0; p.rest = false; p.lat = 0;
      p.rel = 650 + Math.random() * 1000 + (p.inMain ? 0 : 0);         // instant de décrochage
      p.rum = rnd(0.8, 2.6);
      p.mass = Math.min(1.6, Math.max(.7, Math.sqrt(p.w * p.h) / 160));
      p.fx = 0;
    });
    // « sols » : #main (document) et le reste (écran). Profil de hauteur par colonne de 24px.
    var BIN = 24, nb = Math.ceil(vw / BIN) + 2;
    var H = { main: new Array(nb).fill(0), scr: new Array(nb).fill(0) };
    var floorMain = mainOK ? main.scrollHeight : vh, floorScr = vh;
    function ground(p) {
      var f = p.inMain ? floorMain : floorScr, hh = p.inMain ? H.main : H.scr;
      var a = Math.max(0, Math.floor((p.cx + p.dx - p.w * .32) / BIN)), b = Math.min(nb - 1, Math.floor((p.cx + p.dx + p.w * .32) / BIN)), m = 0;
      for (var k = a; k <= b; k++) if (hh[k] > m) m = hh[k];
      return { y: f - m, m: m, a: a, b: b, hh: hh };
    }
    function put(p) { p.e.style.translate = p.dx.toFixed(1) + "px " + p.dy.toFixed(1) + "px"; p.e.style.rotate = p.rot.toFixed(2) + "deg"; }

    /* ---------- verrouillage du défilement + fond ---------- */
    var ov = document.createElement("div"); ov.id = "egg"; ov.setAttribute("data-notr", ""); ov.setAttribute("role", "dialog");
    ov.innerHTML = '<div class="egg-dim"></div>';
    document.body.appendChild(ov);
    function stop(ev) { ev.preventDefault(); }
    var lock = { wheel: stop, touchmove: stop, keydown: function (ev) { if (/^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End| )$/.test(ev.key)) ev.preventDefault(); } };
    window.addEventListener("wheel", lock.wheel, { passive: false }); window.addEventListener("touchmove", lock.touchmove, { passive: false }); window.addEventListener("keydown", lock.keydown);
    function unlock() { window.removeEventListener("wheel", lock.wheel); window.removeEventListener("touchmove", lock.touchmove); window.removeEventListener("keydown", lock.keydown); }
    function restoreAll() { P.forEach(function (p) { p.e.style.translate = p.st; p.e.style.rotate = p.sr; p.e.style.display = p.sd; }); }
    function cleanup() { if (mainOK) main.style.scrollBehavior = sb0; de.style.scrollBehavior = rsb0; restoreAll(); unlock(); ov.remove(); busy = false; }

    /* ---------- 1) effondrement physique ---------- */
    var landed = [], G = 2700, t0 = performance.now(), last = t0, camOn = false, done = false;
    function allRest() { for (var i = 0; i < P.length; i++) if (!P[i].rest) return false; return true; }
    function step(now) {
      var dt = Math.min(0.034, (now - last) / 1000); last = now; var el = now - t0;
      for (var i = 0; i < P.length; i++) {
        var p = P[i]; if (p.rest) continue;
        if (el < p.rel) {                                        // grondement : ça vibre avant de céder
          var amp = Math.min(3.2, el / 260) * p.rum;
          p.fx = (Math.random() - .5) * amp * 2; p.e.style.translate = p.fx.toFixed(1) + "px " + ((Math.random() - .5) * amp).toFixed(1) + "px"; p.e.style.rotate = ((Math.random() - .5) * amp * .5).toFixed(2) + "deg";
          continue;
        }
        if (!p.go) { p.go = true; p.vr = rnd(-70, 70) / p.mass; p.vx = rnd(-30, 30); p.vy = 0; }
        p.vy += G * dt; p.vy *= (1 - .02 * dt * 10 * 0.1); p.dy += p.vy * dt; p.dx += p.vx * dt; p.rot += p.vr * dt;
        var g = ground(p), base = p.inMain ? p.top : p.top, bottom = base + p.h + p.dy;
        if (bottom >= g.y) {
          p.dy = g.y - (base + p.h);
          if (p.vy > 420) { p.vy = -p.vy * .26; p.vr *= .55; p.vx *= .6; p.dy -= 1; }
          else {
            p.rest = true; p.lat = now; landed.push(p);
            var tilt = rnd(-16, 16) * (p.w > 200 ? .45 : 1); p.rot = tilt; p.vr = 0;
            var inc = Math.min(p.h * .6, 34);
            for (var k = g.a; k <= g.b; k++) g.hh[k] = Math.max(g.hh[k], g.m + inc);
          }
        }
        put(p);
      }
      // caméra : on descend avec les débris (ou ils s'écroulent sur nous si on est déjà en bas)
      if (mainOK && el > 500 && maxScroll > 0) { var s = main.scrollTop; main.scrollTop = s + (maxScroll - s) * Math.min(1, dt * 2.4); }
      if ((allRest() && el > 1800) || el > 5200) { P.forEach(function (p) { if (!p.rest) { p.rest = true; p.lat = now; landed.push(p); } }); if (mainOK) main.scrollTop = maxScroll; return stage2(); }
      requestAnimationFrame(step);
    }
    if (calm) setTimeout(stage2, 50); else requestAnimationFrame(function (n) { t0 = last = n; step(n); });

    /* ---------- 2) bouton Yoco caché dans les débris, à glisser ---------- */
    var btn, zone;
    function stage2() {
      if (done) return; done = true;
      var bw = Math.min(300, vw - 40), bx = rnd(vw * .12, Math.max(vw * .12 + 1, vw - bw - vw * .12)), by = vh - rnd(88, 130);
      ov.insertAdjacentHTML("beforeend",
        '<div class="egg-hint">' + t.hint + '</div>' +
        '<div class="egg-zone"><span>' + t.zone + '</span></div>' +
        '<button type="button" class="egg-btn broken" style="left:' + bx.toFixed(0) + 'px;top:' + by.toFixed(0) + 'px;width:' + bw + 'px">' + t.fix + '</button>');
      btn = ov.querySelector(".egg-btn"); zone = ov.querySelector(".egg-zone");
      // décombres qui le cachent à moitié
      for (var d = 0; d < 6; d++) {
        var f = document.createElement("div"); f.className = "egg-frag";
        var fw = rnd(46, 110), fh = rnd(16, 38);
        f.style.cssText = "left:" + (bx + rnd(-20, bw - 40)).toFixed(0) + "px;top:" + (by + rnd(-14, 46)).toFixed(0) + "px;width:" + fw.toFixed(0) + "px;height:" + fh.toFixed(0) + "px;transform:rotate(" + rnd(-35, 35).toFixed(0) + "deg);background:" + ["#e8edf5", "#cfd8e6", "#fff", "#b9c6da", "#dfe6f0", "#c7d1e0"][d] + ";--dx:" + (rnd(-1, 1) * 120).toFixed(0) + "px";
        ov.appendChild(f);
      }
      requestAnimationFrame(function () { ov.classList.add("on"); });
      var z = zone.getBoundingClientRect(), zx = z.left + z.width / 2, zy = z.top + z.height / 2, sx = 0, sy = 0, ox = 0, oy = 0, drag = false, fixed = false;
      function center() { var r = btn.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
      function near() { var c = center(); return Math.hypot(c[0] - zx, c[1] - zy) < Math.max(70, z.height * .9); }
      function snap() {
        fixed = true; btn.style.transition = "transform .35s cubic-bezier(.3,1.5,.5,1)"; var c = center(); ox += zx - c[0]; oy += zy - c[1];
        btn.style.transform = "translate(" + ox + "px," + oy + "px)"; btn.classList.remove("broken", "drag"); btn.classList.add("gold"); ov.classList.add("placed");
        btn.disabled = true; setTimeout(function () { repair(); }, 1000);
      }
      btn.addEventListener("pointerdown", function (ev) {
        if (fixed) return; drag = true; btn.setPointerCapture(ev.pointerId); sx = ev.clientX - ox; sy = ev.clientY - oy; btn.style.transition = "none"; btn.classList.add("drag"); ov.classList.add("lifted"); ev.preventDefault();
      });
      btn.addEventListener("pointermove", function (ev) { if (!drag) return; ox = ev.clientX - sx; oy = ev.clientY - sy; btn.style.transform = "translate(" + ox + "px," + oy + "px) rotate(" + Math.max(-6, Math.min(6, (ev.movementX || 0) * .6)) + "deg)"; zone.classList.toggle("hot", near()); });
      function up() { if (!drag) return; drag = false; zone.classList.remove("hot"); if (near()) snap(); else { btn.style.transition = "transform .45s cubic-bezier(.3,1.4,.5,1)"; ox = 0; oy = 0; btn.style.transform = "translate(0,0)"; btn.classList.remove("drag"); } }
      btn.addEventListener("pointerup", up); btn.addEventListener("pointercancel", up);
      btn.addEventListener("keydown", function (ev) { if ((ev.key === "Enter" || ev.key === " ") && !fixed) { ev.preventDefault(); var c = center(); ox += zx - c[0]; oy += zy - c[1]; snap(); } });
      btn.addEventListener("click", function (ev) { ev.preventDefault(); });
      btn.focus({ preventScroll: true });
    }

    /* ---------- 3) réparation : les derniers tombés remontent en premier ---------- */
    function repair() {
      ov.classList.add("fixing");
      var n = landed.length, maxEnd = 0, now = performance.now();
      var order = landed.slice().sort(function (a, b) { return b.lat - a.lat; });   // dernier tombé = premier remonté
      var camFrom = mainOK ? main.scrollTop : 0, camT0 = now + 250, camDur = 2000;
      order.forEach(function (p, i) {
        var delay = 200 + (i / Math.max(1, n)) * 2100 + rnd(0, 120), dur = rnd(650, 950);
        p.e.style.translate = ""; p.e.style.rotate = "";
        var a = p.e.animate([{ translate: p.dx.toFixed(1) + "px " + p.dy.toFixed(1) + "px", rotate: p.rot.toFixed(1) + "deg" }, { translate: "0px -22px", rotate: (-p.rot * .12).toFixed(1) + "deg", offset: .72 }, { translate: "0px 0px", rotate: "0deg" }],
          { duration: dur, delay: delay, easing: "cubic-bezier(.3,.7,.35,1)", fill: "both" });
        p.anim = a; maxEnd = Math.max(maxEnd, delay + dur);
      });
      if (mainOK && camFrom !== st0) (function cam(nw) {
        var k = Math.min(1, Math.max(0, (nw - camT0) / camDur)), e = 1 - Math.pow(1 - k, 3);
        main.scrollTop = camFrom + (st0 - camFrom) * e; if (k < 1) requestAnimationFrame(cam);
      })(performance.now());
      setTimeout(function () {
        P.forEach(function (p) { if (p.anim) { try { p.anim.cancel(); } catch (e) { } } });
        restoreAll(); if (mainOK) main.scrollTop = st0;
        ov.classList.remove("fixing"); ov.classList.add("bravo");
        ov.innerHTML = '<div class="egg-dim"></div><div class="egg-box bravo"><div class="egg-ok">✓</div><div class="egg-bravo">' + t.bravo + '</div><div class="egg-sub">' + t.sub + ' 💛</div></div>';
        requestAnimationFrame(function () { ov.classList.add("on"); });
        if (!calm) for (var k = 0; k < 26; k++) {
          var s = document.createElement("i"); s.className = "egg-conf"; s.textContent = ["✨", "⭐", "💛", "🎉", "🧹", "🛏️"][k % 6];
          s.style.cssText = "left:" + rnd(5, 95) + "%;animation-delay:" + rnd(0, .8).toFixed(2) + "s;animation-duration:" + rnd(1.6, 2.8).toFixed(2) + "s;font-size:" + rnd(16, 30).toFixed(0) + "px";
          ov.appendChild(s);
        }
        ov.addEventListener("click", cleanup, { once: true }); setTimeout(cleanup, calm ? 2200 : 3400);
      }, calm ? 250 : maxEnd + 350);
    }
  }
  document.addEventListener("click", function (ev) {
    if (busy || !ev.target.closest) return;
    var sel = document.body.classList.contains("l-phone") ? ".logo, h1" : ".logo";
    if (!ev.target.closest(sel)) return;
    var n = Date.now(); clicks = clicks.filter(function (x) { return n - x < 900; }); clicks.push(n);
    if (clicks.length >= 3) { clicks = []; run(); }
  });
})();
