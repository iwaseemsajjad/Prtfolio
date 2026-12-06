/* Waseem Sajjad — portfolio interactions (vanilla, no deps) */
(function () {
  "use strict";

  /* mark JS as available: the reveal animation hides content until this lands,
     so without it the CSS keeps everything visible instead of blank */
  document.documentElement.classList.add("js");
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));

  /* current year in footer */
  $$(".year").forEach((el) => (el.textContent = new Date().getFullYear()));

  /* ---- mobile nav ---- */
  const head = $(".site-head");
  const toggle = $(".nav-toggle");
  if (toggle && head) {
    toggle.addEventListener("click", () => {
      const open = head.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });
    $$(".nav a").forEach((a) =>
      a.addEventListener("click", () => head.classList.remove("open"))
    );
  }

  /* ---- dynamic island: shrink nav into a floating frosted pill on scroll ---- */
  if (head) {
    let ticking = false;
    const sync = () => {
      head.classList.toggle("scrolled", window.scrollY > 8);
      ticking = false;
    };
    window.addEventListener(
      "scroll",
      () => { if (!ticking) { ticking = true; requestAnimationFrame(sync); } },
      { passive: true }
    );
    sync();
  }

  /* ---- scroll reveal ---- */
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const reveals = $$(".reveal");
  if (reduce || !("IntersectionObserver" in window)) {
    reveals.forEach((el) => el.classList.add("in"));
  } else {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("in");
            io.unobserve(e.target);
          }
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    reveals.forEach((el) => io.observe(el));
    /* stagger index for grouped children */
    $$("[data-stagger]").forEach((group) =>
      $$(":scope > *", group).forEach((child, i) =>
        child.style.setProperty("--i", i)
      )
    );
  }

  /* ---- hero entrance ---- */
  if (!reduce) {
    $$(".hero h1 .ln > span").forEach((span, i) => {
      span.style.transform = "translateY(130%)";
      span.style.transition = "transform 1s cubic-bezier(.2,.7,.2,1)";
      span.style.transitionDelay = 120 + i * 90 + "ms";
      requestAnimationFrame(() =>
        requestAnimationFrame(() => (span.style.transform = "translateY(0)"))
      );
    });
  }

  /* ---- paper page: on-this-page rail scrollspy ---- */
  const toc = $(".paper-toc");
  if (toc) {
    const links = new Map();
    $$("a", toc).forEach((a) => links.set(a.getAttribute("href").slice(1), a));
    const sections = Array.from(links.keys())
      .map((id) => document.getElementById(id))
      .filter(Boolean);
    const setActive = (id) => {
      $$("a", toc).forEach((a) => a.classList.remove("active"));
      const a = links.get(id);
      if (a) a.classList.add("active");
    };
    if ("IntersectionObserver" in window && sections.length) {
      const seen = new Set();
      const io = new IntersectionObserver(
        (entries) => {
          entries.forEach((e) => {
            if (e.isIntersecting) seen.add(e.target.id);
            else seen.delete(e.target.id);
          });
          // topmost section currently in the active band wins
          for (const s of sections) {
            if (seen.has(s.id)) { setActive(s.id); break; }
          }
        },
        { rootMargin: "-32% 0px -60% 0px", threshold: 0 }
      );
      sections.forEach((s) => io.observe(s));
      setActive(sections[0].id);
      // clicking a link marks it active immediately
      $$("a", toc).forEach((a) =>
        a.addEventListener("click", () => setActive(a.getAttribute("href").slice(1)))
      );
    }
  }

  /* ---- lightbox (per gallery) ---- */
  const galleries = $$("[data-gallery]");
  if (galleries.length) {
    const lb = document.createElement("div");
    lb.className = "lb";
    lb.innerHTML =
      '<button class="lb-btn lb-close" aria-label="Close">×</button>' +
      '<button class="lb-btn lb-prev" aria-label="Previous">‹</button>' +
      '<button class="lb-btn lb-next" aria-label="Next">›</button>' +
      '<figure><img alt=""><figcaption></figcaption></figure>' +
      '<div class="lb-count"></div>';
    document.body.appendChild(lb);
    const lbImg = $("img", lb);
    const lbCap = $("figcaption", lb);
    const lbCount = $(".lb-count", lb);

    let items = [];
    let idx = 0;

    function show(n) {
      idx = (n + items.length) % items.length;
      const it = items[idx];
      lbImg.src = it.full;
      lbImg.alt = it.caption || "";
      lbCap.textContent = it.caption || "";
      lbCap.style.display = it.caption ? "" : "none";
      lbCount.textContent = items.length > 1 ? idx + 1 + " / " + items.length : "";
    }
    function open(list, n) {
      items = list;
      lb.classList.add("open");
      document.body.style.overflow = "hidden";
      requestAnimationFrame(() => lb.classList.add("show"));
      show(n);
    }
    function close() {
      lb.classList.remove("show");
      document.body.style.overflow = "";
      setTimeout(() => lb.classList.remove("open"), 320);
    }

    galleries.forEach((g) => {
      const btns = $$(".shot-btn", g);
      const list = btns.map((b) => ({
        full: b.dataset.full,
        caption: b.dataset.caption || "",
      }));
      btns.forEach((b, i) =>
        b.addEventListener("click", () => open(list, i))
      );
    });

    $(".lb-close", lb).addEventListener("click", close);
    $(".lb-next", lb).addEventListener("click", () => show(idx + 1));
    $(".lb-prev", lb).addEventListener("click", () => show(idx - 1));
    lb.addEventListener("click", (e) => {
      if (e.target === lb || e.target.tagName === "FIGURE") close();
    });
    document.addEventListener("keydown", (e) => {
      if (!lb.classList.contains("open")) return;
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") show(idx + 1);
      else if (e.key === "ArrowLeft") show(idx - 1);
    });
  }
})();
