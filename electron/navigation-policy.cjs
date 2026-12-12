const EXTERNAL_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

function classifyWindowOpen(candidate, appUrl) {
  try {
    const target = new URL(candidate);
    const app = new URL(appUrl);

    if (target.origin === app.origin) return { action: "allow" };
    if (!EXTERNAL_PROTOCOLS.has(target.protocol) || target.username || target.password) {
      return { action: "deny" };
    }

    return { action: "external", url: target.href };
  } catch {
    return { action: "deny" };
  }
}

function classifyNavigation(candidate) {
  try {
    const target = new URL(candidate);
    if (["http:", "https:"].includes(target.protocol)) return { action: "allow" };
    if (target.protocol === "mailto:") return { action: "external", url: target.href };
    return { action: "deny" };
  } catch {
    return { action: "deny" };
  }
}

module.exports = { classifyNavigation, classifyWindowOpen };
