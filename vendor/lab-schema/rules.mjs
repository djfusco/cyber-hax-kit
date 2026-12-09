// The rules of the lab spec that JSON Schema can't express. Plain ES module,
// no dependencies, for the browser and Node. Run the schemas first, then
// these: each returns a list of problems, as plain strings, and an empty
// list means the value keeps every rule here.
//
//   manifestProblems(manifest, manifestUrl)  a manifest, given where it was fetched
//   messageProblems(message)                 one protocol message
//
// See SPEC.md.

export const MANIFEST_PATH = "/.well-known/hax-lab.json";

/**
 * The protocol's caps. A character is a UTF-16 code unit, as JavaScript's
 * String length counts it, so an emoji outside the Basic Multilingual Plane
 * counts as two. JSON Schema's maxLength counts code points instead, so these
 * are checked again here. SPEC.md, Size caps.
 */
export const LIMITS = Object.freeze({
  goals: 50,
  goalId: 64,
  goalLabel: 200,
  items: 200,
  item: 2000,
  notes: 20000,
  evidence: 60000,
  outcomeEvidence: 1000,
  learner: 128,
  locale: 35,
  height: 10000,
});

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

function parse(s) {
  if (typeof s !== "string") return null;
  try {
    return new URL(s);
  } catch {
    return null;
  }
}

/** True for https, or http on this computer. Never a path, "*" or "null". */
export function isOrigin(s) {
  const u = parse(s);
  if (!u || u.origin !== s) return false;
  return (
    u.protocol === "https:" ||
    (u.protocol === "http:" && LOOPBACK.has(u.hostname))
  );
}

const isLoopback = (u) => u.protocol === "http:" && LOOPBACK.has(u.hostname);

/** A lone surrogate: half of a pair, which no plain text carries. */
const LONE =
  /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

/**
 * True when a host name is this computer or a local network: localhost and
 * *.localhost, *.local, and the loopback, private, link-local, shared and
 * unspecified IPv4 and IPv6 ranges. needs.network never lists these; reaching
 * them is only needs.localAI.
 */
export function isLocalHost(hostname) {
  const h = String(hostname).toLowerCase().replace(/\.$/, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local")) {
    return true;
  }
  const v4 = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  if (h.startsWith("[")) {
    const v6 = h.slice(1, -1);
    if (v6 === "::" || v6 === "::1") return true;
    if (/^f[cd]/.test(v6) || /^fe[89ab]/.test(v6)) return true;
    // an IPv4 address inside IPv6 (::ffff:a.b.c.d, which URL writes as hex)
    if (v6.startsWith("::ffff:")) return true;
  }
  return false;
}

/** Problems with one text value: a lone surrogate, or more than max UTF-16 code units. */
function textProblems(at, v, max, problems) {
  if (typeof v !== "string") return;
  if (LONE.test(v)) problems.push(`${at} has a lone surrogate`);
  if (max && v.length > max) {
    problems.push(`${at} is ${v.length} characters, more than ${max}`);
  }
}

export function manifestProblems(m, manifestUrl) {
  const problems = [];
  const where = parse(manifestUrl);
  if (!where || !isOrigin(where.origin) || where.username || where.password) {
    return [
      "the manifest's own address must be https (or http on this computer)",
    ];
  }
  const origin = where.origin;
  const local = isLoopback(where);
  if (where.pathname !== MANIFEST_PATH) {
    problems.push(`the manifest must be served at ${MANIFEST_PATH}`);
  }
  if (!m || typeof m !== "object" || !Array.isArray(m.labs)) return problems;

  // Every address: https, or http on this computer only in a manifest that is too.
  const address = (at, value, own) => {
    const u = parse(value);
    if (!u) return problems.push(`${at} is not an address`);
    if (u.username || u.password) {
      problems.push(`${at} must not carry a user name or password`);
    }
    if (u.protocol === "http:" && !(local && isLoopback(u))) {
      problems.push(`${at} must be https`);
    } else if (u.protocol !== "https:" && u.protocol !== "http:") {
      problems.push(`${at} must be https`);
    }
    if (own && u.origin !== origin) {
      problems.push(
        `${at} must be on the manifest's own origin (${origin}), not ${u.origin}`,
      );
    }
  };

  if (m.publisher && typeof m.publisher.url === "string") {
    address("publisher.url", m.publisher.url, false);
  }
  if (m.publisher)
    textProblems("publisher.name", m.publisher.name, 200, problems);
  const ids = new Set();
  m.labs.forEach((lab, i) => {
    if (!lab || typeof lab !== "object") return;
    const at = `labs[${i}]`;
    if (ids.has(lab.id)) problems.push(`${at}.id ${lab.id} is listed twice`);
    ids.add(lab.id);
    textProblems(`${at}.name`, lab.name, 120, problems);
    textProblems(`${at}.description`, lab.description, 500, problems);
    if (lab.author)
      textProblems(`${at}.author.name`, lab.author.name, 200, problems);
    // what gets loaded stays on this origin
    if (typeof lab.url === "string") address(`${at}.url`, lab.url, true);
    if (typeof lab.icon === "string") address(`${at}.icon`, lab.icon, true);
    if (typeof lab.versions === "string") {
      // checked with a version in place, the way a host builds it
      const built = lab.versions.replaceAll(
        "{version}",
        encodeURIComponent(lab.version || "0.0.0"),
      );
      address(`${at}.versions`, built, true);
    }
    // reference links may point anywhere
    if (lab.author && typeof lab.author.url === "string") {
      address(`${at}.author.url`, lab.author.url, false);
    }
    if (lab.license && typeof lab.license.url === "string") {
      address(`${at}.license.url`, lab.license.url, false);
    }
    const network = lab.needs && lab.needs.network;
    if (Array.isArray(network)) {
      network.forEach((x, j) => {
        if (x === "self") return;
        const u = parse(x);
        if (!isOrigin(x) || u.protocol !== "https:") {
          problems.push(`${at}.needs.network[${j}] is not an https origin`);
        } else if (isLocalHost(u.hostname)) {
          problems.push(
            `${at}.needs.network[${j}] is this computer or a local network: say needs.localAI instead`,
          );
        }
      });
    }
    if (Array.isArray(lab.goals)) {
      const seen = new Set();
      lab.goals.forEach((g, j) => {
        if (!g || typeof g !== "object") return;
        if (seen.has(g.id)) {
          problems.push(`${at}.goals[${j}].id ${g.id} is listed twice`);
        }
        seen.add(g.id);
        textProblems(`${at}.goals[${j}].label`, g.label, 200, problems);
      });
    }
  });
  return problems;
}

export function messageProblems(msg) {
  const problems = [];
  if (!msg || typeof msg !== "object") return problems;
  if (msg.type === "ready" && Array.isArray(msg.goals)) {
    const seen = new Set();
    msg.goals.forEach((g, i) => {
      if (g && seen.has(g.id)) {
        problems.push(`goals[${i}].id ${g.id} is listed twice`);
      }
      if (g) seen.add(g.id);
      if (g)
        textProblems(`goals[${i}].label`, g.label, LIMITS.goalLabel, problems);
    });
  }
  if (msg.type === "outcome") {
    textProblems("evidence", msg.evidence, LIMITS.outcomeEvidence, problems);
  }
  if (msg.type === "evidence") {
    textProblems("notes", msg.notes, LIMITS.notes, problems);
    for (const k of ["commands", "queries"]) {
      if (Array.isArray(msg[k])) {
        msg[k].forEach((x, i) =>
          textProblems(`${k}[${i}]`, x, LIMITS.item, problems),
        );
      }
    }
    let total = typeof msg.notes === "string" ? msg.notes.length : 0;
    for (const k of ["commands", "queries"]) {
      if (Array.isArray(msg[k])) {
        for (const x of msg[k]) total += typeof x === "string" ? x.length : 0;
      }
    }
    if (total > LIMITS.evidence) {
      problems.push(
        `evidence carries ${total} characters, more than ${LIMITS.evidence} in all`,
      );
    }
  }
  return problems;
}
