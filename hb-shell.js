/* Local company chrome; native product state and commands remain independent. */
(() => {
  if (window.parent !== window || document.getElementById("hb-company-header"))
    return;
  const script = document.currentScript;
  const root = new URL(".", script.src);
  const assetRoot = new URL(".", script.src);
  const company = "https://hephzibahbehulah.com";
  const brands = [
    ["⚡", "Elektroniker"],
    ["📈", "Trading"],
    ["🤖", "AI"],
    ["✝️", "Evangelist"],
    ["🏛️", "Politics"],
  ];
  const links = [
    ["About", company + "/about", "ⓘ"],
    ["GitHub", "https://github.com/HephzibahBehulah", "GH"],
    ["Contact", company + "/contact", "✉"],
    ["Website", company + "/", "↗"],
    ["Facebook", "https://www.facebook.com/Hephzibahbehulah/", "f"],
    ["X", "https://x.com/HephzibaBehulah", "𝕏"],
    ["Instagram", "https://www.instagram.com/hephzibahbehulah/", "IG"],
    ["TikTok", "https://www.tiktok.com/@hephzibahbhehulah", "♪"],
    ["LinkedIn", "https://www.linkedin.com/in/isaacoluwoleadigun/", "in"],
  ];
  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    e.className = cls;
    if (text) e.textContent = text;
    return e;
  };
  function brandNav() {
    const nav = make("nav", "hb-brand-links");
    nav.setAttribute("aria-label", "Hephzibah Behulah brands");
    for (const [icon, name] of brands) {
      const a = make("a", "hb-brand-link");
      a.href = company + "/brands/" + name.toLowerCase();
      a.target = "_blank"; a.rel = "noreferrer";
      a.title = name;
      a.setAttribute("aria-label", name);
      const mark = make("span", "hb-brand-icon", icon);
      mark.setAttribute("aria-hidden", "true");
      a.append(mark, make("span", "hb-brand-label", name));
      nav.append(a);
    }
    return nav;
  }
  const header = make("header", "hb-company-bar");
  header.id = "hb-company-header";
  const identity = make("a", "hb-company-identity");
  identity.href = company + "/";
  identity.title = "Hephzibah Behulah home";
  identity.setAttribute("aria-label", "Hephzibah Behulah home");
  const logo = document.createElement("img");
  logo.src = new URL("hb-official.jpg", assetRoot);
  logo.alt = "Hephzibah Behulah";
  logo.width = 68;
  logo.height = 40;
  identity.append(logo, make("span", "hb-company-name", "HEPHZIBAH BEHULAH"));
  const enter = make("a", "hb-studio-link", "Open Studio →");
  enter.href = new URL("#studio", root);
  enter.setAttribute("aria-label", "Open AdigunAiAutoCad Studio");
  header.append(identity, brandNav(), enter);
  const footer = make("footer", "hb-company-footer");
  footer.id = "hb-company-footer";
  const footerIdentity = make("a", "hb-footer-identity", "HB · ADIGUNAIAUTOCAD");
  footerIdentity.href = company + "/";
  footerIdentity.title = "Hephzibah Behulah · AdigunAiAutoCad";
  footerIdentity.setAttribute("aria-label", footerIdentity.title);
  footer.append(footerIdentity, brandNav());
  const socials = make("nav", "hb-social-links");
  socials.setAttribute("aria-label", "Company contact and social links");
  for (const [label, href, icon] of links) {
    const a = make("a", "hb-social-link");
    a.href = href;
    a.title = label;
    a.setAttribute("aria-label", label);
    const mark = make("span", "hb-social-icon", icon);
    mark.setAttribute("aria-hidden", "true");
    a.append(mark, make("span", "hb-social-label", label));
    socials.append(a);
  }
  footer.append(socials);
  enter.addEventListener("click",event=>{if(!document.body.classList.contains("hb-studio-mode")||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault();history.pushState(null,"",location.pathname);window.dispatchEvent(new PopStateEvent("popstate"));});
  document.body.prepend(header);
  document.body.append(footer);
  // Reuse the native section so its captured elements, events and chat state survive.
  const dockBot = () => {
    const bot = document.querySelector("section.adigun-bot");
    if (bot && bot.parentElement !== socials) socials.append(bot);
    const launcher=bot?.querySelector(".adigun-bot-launch");
    if(launcher) launcher.title=launcher.getAttribute("aria-label")||"Adigun BOT";
  };
  new MutationObserver(dockBot).observe(document.body, { childList: true, subtree: true });
  dockBot();

  let nativeResizeFrame;
  function resizeNativeWorkspace() {
    cancelAnimationFrame(nativeResizeFrame);
    nativeResizeFrame = requestAnimationFrame(() => {
      if (
        document.body.classList.contains("hb-studio-mode") &&
        document.getElementById("app")?.offsetWidth
      )
        window.dispatchEvent(new Event("resize"));
    });
  }
  function route() {
    const studio = document.documentElement.classList.contains("studio-open") || location.hash === "#studio" || (new URLSearchParams(location.search).has("example") && !location.hash);
    document.body.classList.toggle("hb-studio-mode", studio);
    enter.textContent = studio ? "← Product home" : "Open Studio →";
    enter.setAttribute(
      "aria-label",
      studio ? "Return to product landing" : "Open AdigunAiAutoCad Studio",
    );
    resizeNativeWorkspace();
    enter.href = studio ? new URL(".",root) : "#studio";
  }
  const observer = new ResizeObserver(() => {
    resizeNativeWorkspace();
    document.documentElement.style.setProperty(
      "--hb-header-height",
      header.offsetHeight + "px",
    );
    document.documentElement.style.setProperty(
      "--hb-footer-height",
      footer.offsetHeight + "px",
    );
  });
  observer.observe(header);
  observer.observe(footer);
  window.addEventListener("hashchange", route);
  window.addEventListener("popstate", route);
  new MutationObserver(route).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-studio", "data-route", "class"],
  });
  route();
})();
