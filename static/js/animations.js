/* ============================================================================
   Bhasha-Setu AI — GSAP Scroll & Entrance Animations (animations.js)
   Gracefully degrades to full visibility if GSAP or ScrollTrigger is absent.
   ============================================================================ */

(function (global) {
  function initSiteNavScroll() {
    const nav = document.querySelector(".site-nav");
    if (!nav) return;
    const update = () => nav.classList.toggle("is-scrolled", window.scrollY > 24);
    update();
    window.addEventListener("scroll", update, { passive: true });
  }

  function initLandingAnimations() {
    initSiteNavScroll();
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || typeof gsap === "undefined") return;

    if (typeof ScrollTrigger !== "undefined") {
      gsap.registerPlugin(ScrollTrigger);
    }

    // Hero entrance choreography
    const heroTargets = document.querySelectorAll("[data-hero-anim]");
    if (heroTargets.length) {
      gsap.from(heroTargets, {
        y: 26,
        opacity: 0,
        duration: 0.85,
        stagger: 0.1,
        ease: "power3.out",
        clearProps: "transform,opacity",
      });
    }

    // Section scroll reveals
    if (typeof ScrollTrigger !== "undefined") {
      document.querySelectorAll("[data-reveal]").forEach((el) => {
        gsap.from(el, {
          y: 28,
          opacity: 0,
          duration: 0.72,
          ease: "power2.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: el,
            start: "top 86%",
            once: true,
          },
        });
      });

      document.querySelectorAll("[data-stagger-group]").forEach((group) => {
        const items = group.querySelectorAll("[data-stagger-item]");
        if (!items.length) return;
        gsap.from(items, {
          y: 24,
          opacity: 0,
          duration: 0.65,
          stagger: 0.08,
          ease: "power2.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: group,
            start: "top 84%",
            once: true,
          },
        });
      });
    }
  }

  function initAuthAnimations() {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || typeof gsap === "undefined") return;
    gsap.from("[data-auth-anim]", {
      y: 20,
      opacity: 0,
      duration: 0.65,
      stagger: 0.08,
      ease: "power2.out",
      clearProps: "transform,opacity",
    });
  }

  global.BhashaSetuAnim = { initSiteNavScroll, initLandingAnimations, initAuthAnimations };
})(window);
