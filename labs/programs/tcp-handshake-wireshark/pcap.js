// The Wireshark lab's capture: one TCP handshake (SYN, SYN-ACK, ACK), as a
// classic pcap file. Pure and dependency-free: the same values always give
// the same bytes, so scripts/make-handshake-pcap.mjs can write it and a test
// can check the committed file still matches.
//
// Every address is reserved for documentation: IPv4 from RFC 5737
// (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24) and Ethernet from RFC 7042
// (00-00-5E-00-53-00 to -FF). No real host or device is named.

/** The fixed values. The lab's answers come from these, so they live only here and in the file. */
export const HANDSHAKE = Object.freeze({
  // 2026-12-01T10:00:00Z
  start: 1796119200,
  client: { mac: [0x00, 0x00, 0x5e, 0x00, 0x53, 0x01], ip: [192, 0, 2, 25], port: 49734, isn: 0x1a2b3c4d, window: 64240 },
  server: { mac: [0x00, 0x00, 0x5e, 0x00, 0x53, 0x02], ip: [203, 0, 113, 10], port: 443, isn: 0x5e6f7081, window: 65160 },
  // microseconds after start for each packet
  times: [0, 11873, 11942],
  ipIds: [0x4d21, 0x0000, 0x4d22],
  ttl: { client: 64, server: 58 },
})

const FLAGS = { SYN: 0x02, ACK: 0x10 }
const MSS = 1460

function sum16(bytes) {
  let s = 0
  for (let i = 0; i < bytes.length; i += 2) s += (bytes[i] << 8) | (bytes[i + 1] || 0)
  while (s >>> 16) s = (s & 0xffff) + (s >>> 16)
  return s
}
const checksum = (bytes) => (~sum16(bytes)) & 0xffff
const u16 = (n) => [(n >>> 8) & 0xff, n & 0xff]
const u32 = (n) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]
const le32 = (n) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff]
const le16 = (n) => [n & 0xff, (n >>> 8) & 0xff]

function tcpSegment(from, to, seq, ack, flags, window, withMss) {
  const options = withMss ? [0x02, 0x04, ...u16(MSS)] : []
  const offset = (20 + options.length) / 4
  const header = [...u16(from.port), ...u16(to.port), ...u32(seq), ...u32(ack), offset << 4, flags, ...u16(window), 0, 0, 0, 0, ...options]
  const pseudo = [...from.ip, ...to.ip, 0, 6, ...u16(header.length)]
  const c = checksum([...pseudo, ...header])
  header[16] = c >>> 8
  header[17] = c & 0xff
  return header
}

function ipPacket(from, to, id, ttl, segment) {
  const header = [0x45, 0, ...u16(20 + segment.length), ...u16(id), 0x40, 0x00, ttl, 6, 0, 0, ...from.ip, ...to.ip]
  const c = checksum(header)
  header[10] = c >>> 8
  header[11] = c & 0xff
  return [...header, ...segment]
}

const frame = (from, to, ip) => [...to.mac, ...from.mac, 0x08, 0x00, ...ip]

/** The three packets, in order, as Ethernet frames. */
export function handshakeFrames(v = HANDSHAKE) {
  const { client: c, server: s } = v
  return [
    frame(c, s, ipPacket(c, s, v.ipIds[0], v.ttl.client, tcpSegment(c, s, c.isn, 0, FLAGS.SYN, c.window, true))),
    frame(s, c, ipPacket(s, c, v.ipIds[1], v.ttl.server, tcpSegment(s, c, s.isn, (c.isn + 1) >>> 0, FLAGS.SYN | FLAGS.ACK, s.window, true))),
    frame(c, s, ipPacket(c, s, v.ipIds[2], v.ttl.client, tcpSegment(c, s, (c.isn + 1) >>> 0, (s.isn + 1) >>> 0, FLAGS.ACK, c.window, false))),
  ]
}

/** The whole file: a pcap (version 2.4, microseconds, Ethernet) with the three packets. */
export function handshakePcap(v = HANDSHAKE) {
  const out = [...le32(0xa1b2c3d4), ...le16(2), ...le16(4), ...le32(0), ...le32(0), ...le32(65535), ...le32(1)]
  handshakeFrames(v).forEach((f, i) => {
    const t = v.times[i]
    out.push(...le32(v.start + Math.floor(t / 1e6)), ...le32(t % 1e6), ...le32(f.length), ...le32(f.length), ...f)
  })
  return Uint8Array.from(out)
}

/** Read a pcap made this way back into packets, checking every checksum. For the tests. */
export function readHandshakePcap(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes)
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (dv.getUint32(0, true) !== 0xa1b2c3d4) throw new Error('not a little-endian microsecond pcap')
  if (dv.getUint32(20, true) !== 1) throw new Error('not Ethernet')
  const packets = []
  let at = 24
  while (at < b.length) {
    const len = dv.getUint32(at + 8, true)
    const f = b.subarray(at + 16, at + 16 + len)
    if (f.length !== len) throw new Error('a packet is cut short')
    const ip = f.subarray(14)
    const ihl = (ip[0] & 0x0f) * 4
    const tcp = ip.subarray(ihl, (ip[2] << 8) | ip[3])
    const pseudo = [...ip.subarray(12, 20), 0, 6, ...u16(tcp.length)]
    packets.push({
      time: dv.getUint32(at, true) + dv.getUint32(at + 4, true) / 1e6,
      src: [...ip.subarray(12, 16)].join('.'),
      dst: [...ip.subarray(16, 20)].join('.'),
      sport: (tcp[0] << 8) | tcp[1],
      dport: (tcp[2] << 8) | tcp[3],
      flags: tcp[13],
      ipChecksumOk: sum16(ip.subarray(0, ihl)) === 0xffff,
      tcpChecksumOk: sum16([...pseudo, ...tcp]) === 0xffff,
    })
    at += 16 + len
  }
  return packets
}
