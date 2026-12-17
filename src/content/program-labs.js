// The Kit's program labs: the student works in a program on their own
// computer, and the page links to it, never frames it (connection: program).
// Each fills the parts of its one lab page, like src/content/labs.js, plus
// `open`: how to install and open the program, as native page text. The lab
// runner under it holds only the goals, the answer boxes and Check my progress.
//
// No answer may appear in these pages (test/no-answers-in-pages.test.js
// hashes every word). The Wireshark lab's answers are small (a count, a
// packet number), so its text avoids writing any small number at all.

import { SERVICES } from '../data/facts.js'
import { a, choice, code, collapse, ext, h, h2, note, ol, p, practiceNote, raw, selfCheck, table, ul } from '../html.js'

const hintLadder = (task, ladder) =>
  collapse(task, h(ladder.map((x) => collapse(`Hint: ${x.label}`, typeof x.body === 'string' ? p(x.body) : x.body))))

// ---------------------------------------------------------------- Wireshark
export const WIRESHARK_URL = 'https://www.wireshark.org/download.html'

export const tcpHandshake = {
  open: (plan) => h(
    p('This lab runs in **Wireshark**, a free program on your own computer. This page never opens it for you: you open the capture file yourself, then come back here to answer.'),
    ol([
      raw(`Install Wireshark if you do not have it: ${ext(WIRESHARK_URL, 'Download Wireshark from wireshark.org').value}. It is free, for Windows, macOS and Linux. You do not need to capture any traffic, so you can skip the extra capture drivers it offers.`),
      raw(`Download the capture file: ${ext(plan.kit.handshakePcap, 'tcp-handshake.pcap').value}. It is tiny, and holds made-up traffic between documentation addresses.`),
      'Open Wireshark. Choose **File**, then **Open**, and pick the file you downloaded.',
      'Read the packet list at the top of the window, then type your answers in the lab below and press **Check my progress**.',
    ]),
  ),
  before: () => p('Type each answer under its goal, then press **Check my progress**. You can check as often as you like.'),
  briefing: () => h(
    p('Before computers can talk over TCP, they agree to talk. The client sends a SYN ("let us synchronise"), the server answers with a SYN-ACK ("yes, and I heard you"), and the client confirms with an ACK. This is the TCP handshake: every web page, email and remote login starts with one.'),
    h2('What you will practise'),
    ul(['Opening a capture file in Wireshark.', 'Reading the packet list: number, time, source, destination, protocol and info.', 'Telling a SYN, a SYN-ACK and an ACK apart by their flags.', 'Finding which side is the client and which is the server.']),
    h2('Why it matters'),
    p('An analyst reads handshakes to see who started a connection, to which service, and whether it worked. Many SYNs with no reply can mean a port scan; a SYN-ACK answered by nothing can mean a broken or blocked connection.'),
  ),
  tasks: () => h(
    ol([
      'Open the capture in Wireshark (see The lab, above).',
      'Count the packets in the packet list. The **No.** column numbers them.',
      'In the **Info** column, find the packet marked **[SYN, ACK]**. Note its number.',
      'Click the first packet, the **[SYN]**. Its **Source** is the client. In the details pane, open **Transmission Control Protocol** and find the **Source Port**.',
      'The other address in that packet, the **Destination**, is the server.',
      'Type each answer in the lab and press **Check my progress**.',
    ]),
    note('tip', 'Try a display filter', 'Type tcp.flags.syn == 1 in the filter bar at the top and press Enter. Wireshark then shows only the packets that carry SYN. Clear the filter to see everything again.'),
  ),
  hints: () => h(
    hintLadder('Counting the packets', [
      { label: 'a nudge', body: 'Every row in the packet list, at the top of the window, is one packet.' },
      { label: 'where to look', body: 'The No. column numbers the packets from the top. The last row\'s number is the count.' },
    ]),
    hintLadder('Finding the SYN-ACK', [
      { label: 'a nudge', body: 'The server can only answer after the client asks.' },
      { label: 'where to look', body: 'Read the Info column. The server\'s answer shows both flags in brackets: [SYN, ACK].' },
    ]),
    hintLadder('The client\'s port', [
      { label: 'a nudge', body: 'The client is the side that sends the first SYN.' },
      { label: 'where to look', body: 'In the first packet\'s Info, the client\'s port is the number before the arrow. It is also the Source Port under Transmission Control Protocol.' },
    ]),
    hintLadder('The server\'s address', [
      { label: 'a nudge', body: 'The server answers the SYN.' },
      { label: 'where to look', body: 'The Destination of the SYN, or the Source of the SYN-ACK, is the server\'s address.' },
    ]),
  ),
  check: () => h(
    practiceNote(),
    choice('Which flag does the very first packet of a TCP handshake carry?', [
      { text: 'SYN', correct: true }, { text: 'ACK' }, { text: 'FIN' },
    ], { incorrect: 'The client starts by asking to synchronise. ACK only confirms something already sent, and FIN closes a connection.', correct: 'Right: the client opens with SYN.' }),
    choice('A capture shows many SYN packets from one address to many ports, and no SYN-ACKs back. What might it be?', [
      { text: 'A port scan, or connections that are blocked', correct: true }, { text: 'A normal web page loading' }, { text: 'A file being downloaded' },
    ], { incorrect: 'A page or a download needs a finished handshake. SYNs with no answers mean nobody, or nothing, is answering.', correct: 'Right: asking everywhere with no answers looks like a scan, or a firewall dropping them.' }),
    selfCheck('Why a handshake?', 'Why does TCP spend packets agreeing to talk before it sends any data?', 'So both sides know the other is there and ready, and agree on starting sequence numbers. Then every byte that follows can be counted, acknowledged and resent if it is lost.'),
  ),
  reflect: () => [
    'Which column of Wireshark did you use most, and why?',
    'How would the capture look if the server never answered?',
  ],
}

// ---------------------------------------------------------------- Real Splunk
const url = (id) => (SERVICES.find((s) => s.id === id) || {}).url

export const realSplunk = {
  open: () => h(
    p('This lab runs on **your own computer**, in Docker: the real Splunk, the MCP server and Open WebUI with an AI analyst. This page never frames them: you open them in your browser yourself, then come back here to answer.'),
    ol([
      raw(`Set it up with the ${a('real-splunk-lab', 'Real Splunk lab')} pages, in order: install the tools, get the lab and configure it, then start and check it. They are written for the computer and AI you chose.`),
      raw(`Open Splunk Web at ${ext(url('splunk-web'), url('splunk-web')).value} and sign in (${a('real-splunk-lab/controls', 'Controls')} says how). Or ask the AI analyst in Open WebUI at ${ext(url('openwebui'), url('openwebui')).value}.`),
      'Search the suspicious-account logs, then type your answers in the lab below and press **Check my progress**.',
    ]),
    note('info', 'Everything stays on your computer', 'Splunk, the MCP server and Open WebUI listen only on 127.0.0.1, so nothing else on your network can reach them. Your answers are checked in this page, in your browser.'),
  ),
  before: () => p('Type each answer under its goal, then press **Check my progress**. You can check as often as you like.'),
  briefing: () => h(
    p('The suspicious account mission runs in a SOC console in your site: a faithful copy of Splunk that runs in the browser. This lab is the real thing. You run Splunk, the MCP server and an AI analyst in Docker on your own computer, load the same week of logs, and investigate with real Splunk searches.'),
    h2('What you will practise'),
    ul(['Running a real security tool stack in Docker.', 'Searching real Splunk with SPL.', 'Checking an AI analyst\'s claims against the events in Splunk.', 'Finding an attack from the first guess to the data leaving.']),
    note('tip', 'Do the mission first', 'The suspicious account mission, in the browser, teaches the same investigation with nothing to install. This lab is its advanced version.'),
  ),
  tasks: () => h(
    ol([
      'Finish the three Real Splunk lab setup pages, until the health checks pass.',
      'In Splunk Web, open **Search & Reporting**. Every search starts with index=cyberlab.',
      'Find the failed passwords in the Linux security logs, and the address they came from.',
      'Find what the attacker did after signing in: look for sudo and new accounts.',
      'Find the large outbound transfer in the firewall events: where it went, and on which port.',
      'Ask the AI analyst the same questions in Open WebUI, and check each of its claims with your own search.',
      'Type your answers in the lab and press **Check my progress**.',
    ]),
    h2('Searches to start from'),
    table(['What you want', 'SPL'], [
      ['Every source type, with counts', code('index=cyberlab | stats count by sourcetype')],
      ['Failed sign-ins, by address', code('index=cyberlab sourcetype=linux_secure action=failure | stats count by user, src, host | sort - count')],
      ['What sudo ran', code('index=cyberlab sourcetype=linux_secure action=sudo | table _time, host, user, command')],
      ['The biggest outbound transfers', code('index=cyberlab sourcetype="cyberlab:firewall" direction=outbound | sort - bytes_out | head 5 | table _time, src_ip, dest_ip, dest_port, bytes_out')],
    ], 'Searches to start from'),
  ),
  hints: () => h(
    hintLadder('Splunk shows no events', [
      { label: 'the time range', body: 'Set the time picker to All time: the practice data is not from today.' },
      { label: 'the data', body: 'Run make ingest again in the lab folder. The Controls page shows how to check what is loaded.' },
    ]),
    hintLadder('Where the attacker came from', [
      { label: 'a nudge', body: 'Addresses inside the company start with 10. Look for one that does not.' },
      { label: 'where to look', body: 'Count the failed passwords by source address. One outside address stands out, and later signs in.' },
    ]),
    hintLadder('What they left behind', [
      { label: 'where to look', body: 'Search linux_secure for useradd, or for action=account_created.' },
    ]),
    hintLadder('Where the data went', [
      { label: 'where to look', body: 'Sort the outbound firewall events by bytes_out. The largest names its destination and port.' },
    ]),
  ),
  check: () => h(
    practiceNote(),
    choice('Why does the lab bind Splunk, the MCP server and Open WebUI to 127.0.0.1?', [
      { text: 'So only your own computer can reach them', correct: true }, { text: 'So they run faster' }, { text: 'Because Docker needs it' },
    ], { incorrect: '127.0.0.1 is your own computer. Binding there keeps everyone else on the network out.', correct: 'Right: only your computer can reach them.' }),
    selfCheck('The browser and the real thing', 'Name one thing the real Splunk showed you that the browser console did not, or one thing that was the same.', 'There is no single right answer. Many people notice the real search language is larger, the setup takes real work, and the evidence and the answers are the same.'),
  ),
  reflect: () => [
    'What was hardest about running the tools yourself, and how did you solve it?',
    'Where did you check the AI analyst\'s work, and was it right?',
  ],
}
