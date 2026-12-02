let listeners = new Set();
let latest = null;

function parseHash(hash) {
  const value = hash || "#/";
  if (value === "#/" || value === "#") {
    return { name: "library", hash: "#/", params: {} };
  }
  const subject = value.match(/^#\/s\/([^/]+)$/);
  if (subject) {
    return { name: "library", hash: value, params: { subjectId: decodeURIComponent(subject[1]) } };
  }
  const unit = value.match(/^#\/u\/([^/]+)(?:\/(\d+))?$/);
  if (unit) {
    return {
      name: "unit",
      hash: value,
      params: {
        unitId: decodeURIComponent(unit[1]),
        sectionIdx: unit[2] === undefined ? null : Number(unit[2])
      }
    };
  }
  if (value === "#/settings") {
    return { name: "settings", hash: value, params: {} };
  }
  if (value === "#/admin") {
    return { name: "admin", hash: value, params: {} };
  }
  if (value === "#/admin/ai") {
    return { name: "admin-ai", hash: value, params: {} };
  }
  const adminImport = value.match(/^#\/admin\/import(?:\/([^/]+))?$/);
  if (adminImport) {
    return {
      name: "admin-import",
      hash: value,
      params: { unitId: adminImport[1] ? decodeURIComponent(adminImport[1]) : null }
    };
  }
  return { name: "notfound", hash: value, params: {} };
}

export function startRouter(onRoute) {
  listeners.add(onRoute);
  const handle = () => {
    latest = parseHash(window.location.hash);
    window.scrollTo({ top: 0, behavior: "auto" });
    for (const listener of listeners) listener(latest);
  };
  window.addEventListener("hashchange", handle);
  handle();
  return () => {
    window.removeEventListener("hashchange", handle);
    listeners.delete(onRoute);
  };
}

export function navigate(hash) {
  window.location.hash = hash;
}

export function currentRoute() {
  return latest || parseHash(window.location.hash);
}
