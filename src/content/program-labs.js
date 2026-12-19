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
import { exerciseUrl, startLink } from '../../labs/shared/cyberalfred.js'
import { a, choice, code, collapse, ext, h, h3, note, ol, p, practiceNote, raw, selfCheck, table, ul } from '../html.js'

const hintLadder = (task, ladder) =>
  collapse(task, h(ladder.map((x) => collapse(`Hint: ${x.label}`, typeof x.body === 'string' ? p(x.body) : x.body))))

// ---------------------------------------------------------------- cyberAlfred
// An optional practice companion on the student's computer, for a program
// lab with companion: cyberalfred (docs/result-file.md). Native page text and
// one plain link, top-level, never a frame: cyberAlfred answers only a link
// the student clicks. The lab works the same without it.

/** The "Practice with cyberAlfred" part of a lab page. */
export function companionPart(plan, id) {
  const address = exerciseUrl(plan.kit.base, id)
  const link = address ? startLink(address, id) : ''
  return h(
    h3('Practice with cyberAlfred (optional)'),
    p('cyberAlfred is a practice coach that runs on your own computer. It watches you work in the program and tells you which goals it saw you reach. **This lab works without it.** You can skip this part: your typed answers above are checked here either way.'),
    note('info', 'What cyberAlfred records, and where it goes', ul([
      'While you work, cyberAlfred records your screen: screenshots, the text in the windows you use, which app and window are in front, your clicks and scrolling, and how many keys you press (not what you type). Notifications and other open windows can end up in it too, so close what you don\'t want recorded before you start.',
      'The recording is kept on your computer, by cyberAlfred. This site never sees it.',
      'To judge your work and answer your questions, cyberAlfred asks an AI model. Everything stays on your computer only when that model runs on your computer. With a cloud AI service, or an AI model on another computer, cyberAlfred can send it screenshots, screen text, your questions, the exercise and any documents you attach. A web search, if you ask for one, sends your question to a search service. cyberAlfred\'s Settings page shows what it uses, so look before you start.',
      'When you finish, you can save a result file. It holds only each goal\'s result and short, fixed feedback: no screenshots, chat, screen text, file paths or your name.',
      'Nothing reaches this site unless you choose: you load the result file in My progress yourself. It is practice, not a grade.',
    ])),
    ol([
      'Start cyberAlfred on your computer.',
      link
        ? raw(`${ext(link, 'Start in cyberAlfred').value}. It opens cyberAlfred's start page on your own computer. That page shows this lab's name and where it comes from, and loads nothing until you agree.`)
        : 'This site has no Start in cyberAlfred link: the Kit that made it is not at an https address cyberAlfred can load labs from.',
      'In cyberAlfred, add the lab, then start it when you are ready. cyberAlfred never starts recording by itself.',
      raw(`When you finish, choose <strong>Save result for my HAX site</strong> in cyberAlfred. Then open ${a('my-progress', 'My progress')} and choose <strong>Load a result file</strong>.`),
    ]),
    note('tip', 'Not working? Start cyberAlfred first', 'The link works only while cyberAlfred is running on this computer. Start it, then use the link again. cyberAlfred also takes labs only from the Kit addresses it is set to allow (by default, the Cyber HAX Kit\'s own address), so a lab from another Kit is refused until it is allowed in cyberAlfred\'s settings. If you do not have cyberAlfred, skip this part, or ask your instructor about it.'),
  )
}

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
    h3('What you will practise'),
    ul(['Opening a capture file in Wireshark.', 'Reading the packet list: number, time, source, destination, protocol and info.', 'Telling a SYN, a SYN-ACK and an ACK apart by their flags.', 'Finding which side is the client and which is the server.']),
    h3('Why it matters'),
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
    note('info', 'The same incident, on purpose', 'This is the incident from Reading logs and the suspicious account mission. The short extract on the Reading logs page shows who and where; the questions here ask what only the full week of logs shows: how many, which others, and in what order.'),
    h3('What you will practise'),
    ul(['Running a real security tool stack in Docker.', 'Searching real Splunk with SPL.', 'Checking an AI analyst\'s claims against the events in Splunk.', 'Finding an attack from the first guess to the data leaving.']),
    note('tip', 'Do the mission first', 'The suspicious account mission, in the browser, teaches the same investigation with nothing to install. This lab is its advanced version.'),
  ),
  tasks: () => h(
    ol([
      'Finish the three Real Splunk lab setup pages, until the health checks pass.',
      'In Splunk Web, open **Search & Reporting**. Every search starts with index=cyberlab.',
      'Count the failed passwords in the Linux security logs over the whole week, and see which accounts they tried.',
      'Find the second server the attacker moved to, then every firewall connection from it to the address its data went to, in time order.',
      'Ask the AI analyst the same questions in Open WebUI, and check each of its claims with your own search.',
      'Type your answers in the lab and press **Check my progress**.',
    ]),
    h3('Searches to start from'),
    table(['What you want', 'SPL'], [
      ['Every source type, with counts', code('index=cyberlab | stats count by sourcetype')],
      ['Failed sign-ins, by address', code('index=cyberlab sourcetype=linux_secure action=failure | stats count by user, src, host | sort - count')],
      ['What sudo ran', code('index=cyberlab sourcetype=linux_secure action=sudo | table _time, host, user, command')],
      ['The biggest outbound transfers', code('index=cyberlab sourcetype="cyberlab:firewall" direction=outbound | sort - bytes_out | head 10 | table _time, src_ip, dest_ip, dest_port, bytes_out')],
    ], 'Searches to start from'),
  ),
  hints: () => h(
    hintLadder('Splunk shows no events', [
      { label: 'the time range', body: 'Set the time picker to All time: the practice data is not from today.' },
      { label: 'the data', body: 'Run make ingest again in the lab folder. The Controls page shows how to check what is loaded.' },
    ]),
    hintLadder('Counting the failed passwords', [
      { label: 'a nudge', body: 'Set the time picker to All time, then count the failures by source address.' },
      { label: 'where to look', body: 'Search linux_secure with action=failure and add | stats count by src. The address that later signs in is the attacker.' },
    ]),
    hintLadder('Who else was targeted', [
      { label: 'where to look', body: 'Keep the same search for the attacker\'s address only, and count by user instead.' },
    ]),
    hintLadder('The connections out of the second server', [
      { label: 'where to look', body: 'First find the address of the server the attacker moved to: it is where the first server they signed in to connected to on port 22. Then search the outbound firewall events from that address only. Sort them by bytes_out to find where most of its data went, then count the events to that address.' },
      { label: 'a trap', body: 'The biggest transfer of the whole network is the nightly backup. It is not from that server.' },
      { label: 'the first one', body: 'Add | sort _time. The first connection comes a few minutes before the largest one; read its bytes_in.' },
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
