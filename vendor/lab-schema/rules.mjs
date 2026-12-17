// The rules of the lab spec that JSON Schema can't express. Plain ES module,
// no dependencies, for the browser and Node. Run the schemas first, then
// these: each returns a list of problems, as plain strings, and an empty
// list means the value keeps every rule here.
//
//   supplierProblems(file, fileUrl)  a lab supplier file, given where it was fetched
//   messageProblems(message)         one protocol message
//
// See SPEC.md.

/** Where a lab supplier serves its file. */
export const SUPPLIER_PATH = "/.well-known/lab-supplier.json";

/** Where draft 0 served its single-lab file, read only during the move. */
export const DRAFT_0_PATH = "/.well-known/hax-lab.json";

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

/** True for an IPv4 address that is this computer, a local network or not unicast. */
function localV4(a, b) {
  return (
    a === 0 || // this network
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // shared (carrier-grade NAT)
    (a === 169 && b === 254) || // link-local
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224 // multicast, reserved and 255.255.255.255
  );
}

/** An IPv6 address as eight 16-bit groups, or null. */
function groupsV6(v6) {
  let s = v6;
  // a dotted IPv4 tail, in case a URL parser left one
  const tail = s.match(/^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (tail) {
    const [a, b, c, d] = tail.slice(2).map(Number);
    s = `${tail[1]}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const part = (x) => (x ? x.split(":") : []);
  const head = part(halves[0]);
  const rest = halves.length === 2 ? part(halves[1]) : [];
  const fill = 8 - head.length - rest.length;
  if (halves.length === 2 ? fill < 1 : fill !== 0) return null;
  const all = [
    ...head,
    ...Array(halves.length === 2 ? fill : 0).fill("0"),
    ...rest,
  ];
  if (!all.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null;
  return all.map((g) => parseInt(g, 16));
}

/**
 * True when a host name is this computer or a local network:
 * localhost and *.localhost, *.local (a trailing dot is ignored); IPv4
 * loopback, private, link-local, shared, multicast and broadcast; IPv6
 * unspecified, loopback, IPv4-compatible and IPv4-mapped, unique local,
 * link-local, site-local and multicast; and NAT64 (64:ff9b::/96) or 6to4
 * (2002::/16) addresses that carry a local IPv4 address. needs.network
 * never lists these; reaching them is only needs.localAI.
 */
export function isLocalHost(hostname) {
  // trailing dots trimmed without a regex, so a long run of dots stays linear
  let h = String(hostname).toLowerCase();
  let end = h.length;
  while (end > 0 && h[end - 1] === ".") end--;
  h = h.slice(0, end);
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local")) {
    return true;
  }
  const v4 = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) return localV4(Number(v4[1]), Number(v4[2]));
  if (h.startsWith("[") && h.endsWith("]")) {
    const g = groupsV6(h.slice(1, -1));
    if (!g) return true; // can't read it, so don't trust it
    const zero = (from, to) => g.slice(from, to).every((x) => x === 0);
    // ::/96 (unspecified, loopback, IPv4-compatible) and ::ffff:0:0/96 (IPv4-mapped)
    if (zero(0, 6) || (zero(0, 5) && g[5] === 0xffff)) return true;
    if ((g[0] & 0xfe00) === 0xfc00) return true; // unique local fc00::/7
    if ((g[0] & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
    if ((g[0] & 0xffc0) === 0xfec0) return true; // site-local fec0::/10
    if ((g[0] & 0xff00) === 0xff00) return true; // multicast ff00::/8
    if (g[0] === 0x64 && g[1] === 0xff9b && zero(2, 6)) {
      return localV4(g[6] >> 8, g[6] & 0xff); // NAT64
    }
    if (g[0] === 0x2002) return localV4(g[1] >> 8, g[1] & 0xff); // 6to4
  }
  return false;
}

/** A value from the file, safe to put in a problem: any non-string, even one with no prototype, is named by its type. */
const show = (v) => (typeof v === "string" ? JSON.stringify(v) : typeof v);

/** Problems with one text value: a lone surrogate, or more than max UTF-16 code units. */
function textProblems(at, v, max, problems) {
  if (typeof v !== "string") return;
  if (LONE.test(v)) problems.push(`${at} has a lone surrogate`);
  if (max && v.length > max) {
    problems.push(`${at} is ${v.length} characters, more than ${max}`);
  }
}

export function supplierProblems(m, fileUrl) {
  const problems = [];
  const where = parse(fileUrl);
  if (!where || !isOrigin(where.origin) || where.username || where.password) {
    return [
      "the supplier file's own address must be https (or http on this computer)",
    ];
  }
  const origin = where.origin;
  const local = isLoopback(where);
  if (where.pathname !== SUPPLIER_PATH) {
    problems.push(`the supplier file must be served at ${SUPPLIER_PATH}`);
  }
  if (!m || typeof m !== "object" || !Array.isArray(m.labs)) return problems;

  // Every address: https, or http on this computer only in a file that is too.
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
        `${at} must be on the supplier's own origin (${origin}), not ${u.origin}`,
      );
    }
  };

  const identity = m.identity;
  if (identity && typeof identity === "object") {
    // machineName is the host the file is served from, so a supplier can't
    // take another's name, and <machineName>#<id> always leads back here
    if (
      typeof identity.machineName === "string" &&
      identity.machineName !== where.hostname
    ) {
      problems.push(
        `identity.machineName must be ${where.hostname}, the host this file is served from`,
      );
    }
    textProblems("identity.name", identity.name, 60, problems);
    textProblems("identity.description", identity.description, 280, problems);
    textProblems("identity.owner", identity.owner, 200, problems);
    textProblems("identity.author", identity.author, 200, problems);
    // the logo is loaded, so it stays on this origin
    if (typeof identity.icon === "string") {
      address("identity.icon", identity.icon, true);
    }
    // reference links may point anywhere
    for (const k of ["url", "source", "terms", "privacy", "plans"]) {
      if (typeof identity[k] === "string") {
        address(`identity.${k}`, identity[k], false);
      }
    }
  }
  const ids = new Set();
  m.labs.forEach((lab, i) => {
    if (!lab || typeof lab !== "object") return;
    const at = `labs[${i}]`;
    if (ids.has(lab.id))
      problems.push(`${at}.id ${show(lab.id)} is listed twice`);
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
        encodeURIComponent(
          typeof lab.version === "string" ? lab.version : "0.0.0",
        ),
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
          problems.push(`${at}.goals[${j}].id ${show(g.id)} is listed twice`);
        }
        seen.add(g.id);
        textProblems(`${at}.goals[${j}].label`, g.label, 200, problems);
      });
    }
  });
  if (m.default !== undefined && !ids.has(m.default)) {
    problems.push(`default ${show(m.default)} is not one of labs`);
  }
  return problems;
}

export function messageProblems(msg) {
  const problems = [];
  if (!msg || typeof msg !== "object") return problems;
  if (msg.type === "ready" && Array.isArray(msg.goals)) {
    const seen = new Set();
    msg.goals.forEach((g, i) => {
      if (g && seen.has(g.id)) {
        problems.push(`goals[${i}].id ${show(g.id)} is listed twice`);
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
