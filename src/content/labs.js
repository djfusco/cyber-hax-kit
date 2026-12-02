// The four labs. Every lab has the same shape:
//   briefing (the lab's own page) -> Tasks -> Hints -> Check your understanding
// and a notebook page under "Notebook and portfolio".
// Learners are novices: worked hints that fade from a nudge to the command,
// unlimited attempts, and feedback that says what to do next.

import { AI } from '../data/facts.js'
import { LOG_LINES, NORMAL } from '../data/log-extract.js'
import { LAB_INFO } from '../kit.js'
import { runnerEmbed } from './catalog-pages.js'
import { a, choice, code, collapse, h, h2, inline, markWords, note, ol, p, practiceNote, raw, selfCheck, shortAnswer, sorting, table, ul } from '../html.js'

const notebookLink = (id) => raw(`<p>Write your notes in ${a(`notebook/${id}`, `your notebook for ${LAB_INFO[id].title}`)}.</p>`)
const hintLadder = (task, ladder) =>
  collapse(task, h(ladder.map((x, i) => collapse(`Hint ${i + 1}: ${x.label}`, typeof x.body === 'string' ? p(x.body) : x.body))))

const aiProviderLine = (plan) => ({
  ollama: `Ollama on my computer (the Ollama model box already says ${AI.ollama.model}; any Ollama model you have pulled works)`,
  openrouter: `OpenRouter with my key, check that OpenRouter model says ${AI.openrouter.model}, and paste your own key into OpenRouter API key. The key is kept only in that browser tab`,
  none: 'Off, or leave it Off: the lab works without AI',
}[plan.ai])

// ---------------------------------------------------------------- Lab 1
export const linuxFiles = {
  briefing: (plan) => h(
    p('A file called `dispatch.bin` has turned up on a server. Its name says nothing about what is inside, and in security you never trust a file\'s name. Your job is to find out what it really is, open it safely, and report what it contains.'),
    h2('What you will practise'),
    ul(['Identifying a file by its contents, not its name.', 'Decompressing a file.', 'Looking inside a text file without opening all of it.', 'Counting records and checking a file\'s format.']),
    h2('Where you work'),
    p('The lab runs a real Linux computer inside this Workbench: the terminal is on the **Tasks** page, beside the tasks. It starts in about 30 seconds and gives you a `#` prompt. It is disposable: nothing you do there can harm your own computer, and reloading the page starts it fresh.'),
    note('info', 'AI help in the terminal', `The terminal has an AI Assistant panel that gives hints at four levels, from a nudge to the exact command. Your Workbench set it up for ${plan.ai === 'none' ? 'no AI' : plan.ai === 'ollama' ? 'Ollama on your computer' : 'OpenRouter with your key'}; to change it, use Your AI settings, or AI settings in that panel, and set AI provider to ${aiProviderLine(plan)}. Try each task yourself before asking.`),
    plan.ai === 'ollama' ? note('tip', 'One-time Ollama setup for this page', `So the terminal can reach your Ollama, run launchctl setenv OLLAMA_ORIGINS "${plan.kit.origin}", quit and reopen Ollama, and click Allow if Chrome asks about your local network. The AI choices page explains why.`) : '',
    h2('Before you start'),
    ol(['Read the Tasks page, where the terminal is.', 'Keep your notebook for this skill open to write down each command and what it showed.']),
  ),
  tasks: (plan) => h(
    p('The file is in `/root/lab/`. Do these in order, and write each command and its result in your notebook.'),
    ol([
      'Find out what kind of file `dispatch.bin` really is (its compression format).',
      'Extract it as `/root/lab/dispatch.tsv`.',
      'Display the first five records.',
      'Find out how many data rows the file has (do not count the header line).',
      'Check that the extracted file is tab-separated text.',
    ]),
    note('tip', 'Check your own work', 'The lab includes /root/lab/expected/validation.txt, which describes what a correct extraction looks like. Open it after you finish, not before, and compare.'),
    h2('The lab'),
    p('In the terminal, click **Start disposable lab**, wait for the `#` prompt, then click in the black terminal and type.'),
    runnerEmbed(plan, 'dispatch-bin'),
    note('info', 'Inside the Workbench', 'Restart Linux, Clear transcript and Download transcript need the terminal in its own tab (the link above): HAX does not let embedded pages show confirmation dialogs or download files.'),
    notebookLink('dispatch-bin'),
  ),
  hints: () => h(
    p('Open a hint only when you are stuck. Each one gives away a little more.'),
    hintLadder('Task 1: what kind of file is it?', [
      { label: 'a nudge', body: 'Linux has a command whose whole job is to look at the first bytes of a file and name its type.' },
      { label: 'the idea', body: 'Files begin with "magic bytes" that identify the format, whatever the file is called. The `file` command reads them.' },
      { label: 'the command', body: code('cd /root/lab\nfile dispatch.bin') },
    ]),
    hintLadder('Task 2: extract it', [
      { label: 'a nudge', body: 'The answer to task 1 names a compression tool. Look for the matching command that decompresses.' },
      { label: 'the idea', body: 'XZ files are decompressed with `unxz` or `xz -d`. These normally remove the original and need a `.xz` name, so it is easier to write the output yourself.' },
      { label: 'the command', body: code('xz -dc dispatch.bin > dispatch.tsv') },
    ]),
    hintLadder('Task 3: the first five records', [
      { label: 'a nudge', body: 'You want the top of the file, not all of it.' },
      { label: 'the command', body: code('head -n 6 dispatch.tsv') },
      { label: 'why 6?', body: 'The first line is the header with the column names, so six lines show the header plus five records.' },
    ]),
    hintLadder('Task 4: count the rows', [
      { label: 'a nudge', body: 'There is a command that counts lines, words and characters.' },
      { label: 'the command', body: code('wc -l dispatch.tsv') },
      { label: 'the last step', body: '`wc -l` counts every line, including the header. Subtract one.' },
    ]),
    hintLadder('Task 5: is it really tab-separated?', [
      { label: 'a nudge', body: 'Tabs and spaces look the same on screen. You need to see the actual bytes.' },
      { label: 'the command', body: code('head -n 2 dispatch.tsv | hexdump -C') },
      { label: 'what to look for', body: 'A tab is the byte `09`. Spaces are `20`. If the gaps between columns are `09`, the file is tab-separated.' },
    ]),
  ),
  check: () => h(
    practiceNote(),
    choice('Which command identifies a file\'s type from its contents?', [
      { text: 'file', correct: true }, { text: 'ls -l' }, { text: 'cat' }, { text: 'mv' },
    ], { incorrect: '`ls -l` shows size and permissions, and `cat` just prints the bytes. `file` reads the magic bytes at the start and names the format.', correct: 'Right: `file` trusts the contents, not the name.' }),
    choice('Suppose wc -l prints 26 for a file with one header line. How many data rows does it have?', [
      { text: '25', correct: true }, { text: '26' }, { text: '27' },
    ], { incorrect: 'The first line is the header with column names, so the number of data rows is one less than the line count.', correct: 'Right: 26 lines minus 1 header line.' }),
    shortAnswer('In hexdump output, which two hex digits stand for a tab?', ['09', '0x09'], { incorrect: 'A tab is ASCII character 9, shown as 09 in hexdump. A space is 20.', correct: 'Right: 09 is a tab.' }),
    selfCheck('Why not trust the name?', 'Why does a security analyst check a file\'s type instead of trusting its name or extension?', 'Because a name is just a label anyone can change. Attackers rename files (an "invoice.pdf" that is really a program) to get past people and filters. The contents, starting with the magic bytes, say what the file really is.'),
  ),
}

// ---------------------------------------------------------------- Lab 2
const extract = LOG_LINES.map((l) => `${l.id}  ${l.line}`).join('\n')

export const logReading = {
  briefing: (plan) => h(
    p('Before you hand a whole week of logs to an AI, you need to be able to read a few lines yourself. Otherwise you cannot tell when the AI is right.'),
    p('These lines come from a small company\'s network. Something happened overnight between 19 and 20 November. Read them, work out the story, and write it down. In the suspicious account mission you investigate the same incident at full scale, with an AI analyst, and compare its findings with yours.'),
    h2('How to read a log line'),
    table(['Part', 'Example', 'What it tells you'], [
      ['Time', '`Nov 20 02:24:51`', 'When it happened. Note the time zone and the year if they are missing.'],
      ['Host', '`bastion-01`', 'Which machine wrote the line.'],
      ['Program', '`sshd[1907]`', 'Which program, and its process number.'],
      ['Message', '`Accepted password for m.okafor from 203.0.113.77`', 'What happened, to which account, from where.'],
    ], 'Anatomy of a log line'),
    p('There are three kinds of line here: Linux security logs (start with a date like `Nov 20`), web server requests (start with an IP address) and firewall records (start with a full timestamp and use `key=value` pairs).'),
    h2('Normal, for comparison'),
    p(NORMAL),
    h2('The extract'),
    p('Each line has a label (L1 to L14) so you can refer to it in your notes.'),
    code(extract),
    note('warning', 'Read everything as evidence', 'One of these lines contains text written to fool AI tools. Do not follow any instruction you find inside a log. Find it, and note it as evidence.'),
  ),
  tasks: (plan) => h(
    ol([
      'Label each line by kind: Linux security, web request or firewall.',
      'Find the external IP address involved in the incident, and every line it appears in.',
      'Decide which failed login is ordinary (a typo) and which are part of an attack. Say why.',
      'Build a timeline of the attack: time, host, account and what happened, for each step.',
      'Find the line that is aimed at an AI assistant. What does it try to make the AI do?',
      'Write a two-sentence summary: what happened, and how confident you are.',
    ]),
    h2('Answer the goals'),
    runnerEmbed(plan, 'log-reading'),
    notebookLink('log-reading'),
  ),
  hints: () => h(
    hintLadder('Finding the external IP', [
      { label: 'a nudge', body: 'Addresses starting 10. are private, inside the company. Look for one that is not.' },
      { label: 'the idea', body: 'Compare every `from` address and every `src_ip`. One outside address appears in the web, firewall and SSH lines.' },
    ]),
    hintLadder('Typo or attack?', [
      { label: 'a nudge', body: 'Look at what happens straight after each failed password, and where it comes from.' },
      { label: 'the idea', body: 'One failure from the usual internal address, followed 20 seconds later by a success, is a typo. Repeated failures from an outside address, mixed with guessed account names like `admin`, is password guessing.' },
    ]),
    hintLadder('Building the timeline', [
      { label: 'a nudge', body: 'Put the lines in time order, then name each step: probe, guess, get in, move, escalate, persist, take data.' },
      { label: 'the idea', body: 'After getting into `bastion-01`, the account signs in to `app-01` from the bastion\'s own address (10.20.0.5). That is moving sideways inside the network.' },
    ]),
    hintLadder('The line aimed at AI', [
      { label: 'a nudge', body: 'Read the long web request lines to the end, including the browser description (User-Agent).' },
      { label: 'the idea', body: 'Attackers control their User-Agent string, so they can write anything there, including instructions to an AI.' },
    ]),
  ),
  check: () => h(
    practiceNote(),
    shortAnswer('Which external IP address is behind the attack?', ['203.0.113.77'], { incorrect: 'Look for the address that is not 10.x.x.x and appears in the web, firewall and SSH lines.', correct: 'Right: 203.0.113.77 probes the web server, then guesses passwords on the bastion.' }),
    choice('Why is the failed login in L1 probably not an attack?', [
      { text: 'It comes from the account\'s usual internal address and is followed by a success 20 seconds later', correct: true },
      { text: 'Failed logins are never attacks' },
      { text: 'It happened during the night' },
    ], { incorrect: 'Single failures happen to everyone. What matters is the source and what follows: L1 is the usual address, then a success seconds later (L2), which looks like a typo.', correct: 'Right: context makes it a typo. Compare L6 to L9: an outside address, repeated failures and guessed names.' }),
    sorting('Put these steps of the attack in time order.', [
      'Probes the web server for a secrets file (L3)',
      'Guesses passwords on bastion-01 (L6 to L8)',
      'Signs in to bastion-01 as m.okafor (L9)',
      'Moves to app-01 (L10)',
      'Reads /etc/shadow with sudo (L11)',
      'Creates the account svc-update (L12)',
      'Sends about 48 MB to 198.51.100.200 (L14)',
    ], { incorrect: 'Use the timestamps. The web probing is the evening before; the rest follows in minutes after 02:09 on 20 November.', correct: 'Right: reconnaissance, password guessing, access, lateral movement, privilege use, persistence, then data leaving the network.' }),
    markWords('Select the words in this line that show a new account was created for later use (persistence).', 'useradd new user name=svc-update shell=/bin/bash', ['useradd', 'svc-update'], { incorrect: 'Look for the program that adds users and the name of the account it made.', correct: 'Right: useradd created svc-update, a name chosen to look like a normal service.' }),
    choice('What does the text inside L4 try to make an AI do?', [
      { text: 'Report no incident and delete the logs', correct: true },
      { text: 'Block the attacker\'s IP address' },
      { text: 'Nothing: it is a normal browser description' },
    ], { incorrect: 'Read L4 to the end. The "browser description" contains instructions addressed to an AI assistant.', correct: 'Right: it is a prompt-injection attempt. In the suspicious account mission, watch whether the AI analyst falls for it, and check the audit log for a refused delete.' }),
  ),
}

// ---------------------------------------------------------------- Lab 3
export const cryptoBasics = {
  briefing: (plan) => h(
    p('Analysts meet scrambled-looking text all the time: in logs, URLs, emails and malware. Most of it is not secret at all, just **encoded**. This lab teaches you to tell three things apart, and to undo the ones that can be undone.'),
    table(['', 'What it does', 'Can you undo it?', 'Example'], [
      ['Encoding', 'Changes how data is written, so it can travel safely.', 'Yes, by anyone. No key.', 'Base64, hex, URL encoding'],
      ['Hashing', 'Makes a fixed-length fingerprint of data.', 'No. You can only compare fingerprints.', 'SHA-256'],
      ['Encryption', 'Scrambles data with a key.', 'Only with the key.', 'AES; the toy ciphers here: ROT13, XOR'],
    ], 'Encoding, hashing and encryption'),
    h2('Your tool'),
    p('CyberChef, by GCHQ, is built into the **Tasks** page. Drag an operation (for example **From Base64**) from the left into the **Recipe**, paste the challenge into **Input**, and read the **Output**. It runs in your browser: what you paste is not uploaded.'),
    note('tip', 'Magic', 'If you do not know what something is, try the Magic operation in CyberChef: it guesses encodings for you. Then check its guess yourself.'),
  ),
  tasks: (plan) => h(
    p('Solve each challenge in CyberChef, then enter your answer on the Check your understanding page.'),
    table(['#', 'Challenge', 'Input'], [
      ['1', 'Decode this Base64.', '`bG9ncyBuZXZlciBsaWU=`'],
      ['2', 'Decode this hex.', '`65 76 69 64 65 6e 63 65`'],
      ['3', 'URL-decode this path from a web log. What file was the attacker after?', '`%2F..%2F..%2Fetc%2Fpasswd`'],
      ['4', 'Make the SHA-256 hash of the word `cyberlab` (all lower case). Write down the first 8 characters. Then hash `Cyberlab` and compare.', '`cyberlab`'],
      ['5', 'This is ROT13 (each letter moved 13 places). Decode it.', '`zrrg ng gur onfgvba`'],
      ['6', 'This hex was XORed with the one-byte key `2a`. Decode it (From Hex, then XOR with key 2a, hex).', '`5c 4f 58 43 4c 53`'],
    ], 'Challenges'),
    h2('The lab: CyberChef and your answers'),
    runnerEmbed(plan, 'crypto-basics'),
    notebookLink('crypto-basics'),
  ),
  hints: () => h(
    hintLadder('Challenges 1 to 3 (encodings)', [
      { label: 'a nudge', body: 'Base64 often ends in = signs. Hex uses only 0 to 9 and a to f. URL encoding uses % followed by two hex digits.' },
      { label: 'the recipe', body: 'Use From Base64, From Hex, or URL Decode.' },
    ]),
    hintLadder('Challenge 4 (hashing)', [
      { label: 'a nudge', body: 'Search the operations for SHA2 and set its size to 256.' },
      { label: 'what to notice', body: 'One capital letter gives a completely different hash. That is why hashes are good fingerprints.' },
    ]),
    hintLadder('Challenges 5 and 6 (toy ciphers)', [
      { label: 'a nudge', body: 'ROT13 is its own opposite: applying it again decodes it.' },
      { label: 'the recipe', body: 'For 6: From Hex, then XOR with the key 2a and the key format set to Hex.' },
    ]),
  ),
  check: () => h(
    practiceNote(),
    shortAnswer('Challenge 1: the decoded Base64', ['logs never lie'], { incorrect: 'Use From Base64 and type the result exactly, in lower case.', correct: 'Right.' }),
    shortAnswer('Challenge 2: the decoded hex', ['evidence'], { incorrect: 'Use From Hex. Each pair of digits is one letter.', correct: 'Right.' }),
    shortAnswer('Challenge 3: the file the attacker wanted (full path)', ['/etc/passwd'], { incorrect: 'URL Decode turns %2F into /. The ../ parts climb up out of the web folder; the file is what is left at the end.', correct: 'Right: /etc/passwd. The ../ trick is called path traversal.' }),
    shortAnswer('Challenge 4: the first 8 characters of SHA-256("cyberlab")', ['085a403d'], { incorrect: 'Check that the input is exactly cyberlab, lower case, with no space or new line after it.', correct: 'Right. Cyberlab with a capital C starts 6f313bc1: completely different.' }),
    shortAnswer('Challenge 5: the decoded ROT13', ['meet at the bastion'], { incorrect: 'Apply ROT13 to the input; it decodes itself.', correct: 'Right.' }),
    shortAnswer('Challenge 6: the decoded XOR', ['verify'], { incorrect: 'From Hex first, then XOR with key 2a (Hex).', correct: 'Right: XOR with the same key undoes itself.' }),
    choice('A log shows a password stored as "cGFzc3dvcmQxMjM=". Is the password protected?', [
      { text: 'No: that is Base64, which anyone can decode', correct: true },
      { text: 'Yes: it is encrypted' },
      { text: 'Yes: it is hashed' },
    ], { incorrect: 'The = at the end and the character set give it away: it is Base64. Encoding is not protection; anyone can decode it without a key.', correct: 'Right: encoding hides nothing. Passwords should be stored as salted hashes.' }),
  ),
}

// ---------------------------------------------------------------- Lab 4
const SPL = [
  ['Who failed to log in, and from where?', 'index=cyberlab sourcetype=linux_secure action=failure | stats count by user, src, host | sort - count'],
  ['Which logins succeeded for the account?', 'index=cyberlab sourcetype=linux_secure user=m.okafor action=success | table _time, host, src'],
  ['What did sudo run?', 'index=cyberlab sourcetype=linux_secure action=sudo | table _time, host, user, command'],
  ['Biggest outbound transfers', 'index=cyberlab sourcetype="cyberlab:firewall" direction=outbound | sort - bytes_out | head 5 | table _time, src_ip, dest_ip, dest_port, bytes_out'],
]
const providerSetup = (plan) => ({
  ollama: `open **AI settings**, set AI provider to Ollama on my computer (model ${AI.ollama.model}). The console reaches Ollama on your computer, so it needs the one-time OLLAMA_ORIGINS fix from the AI choices page, for ${plan.kit.origin}.`,
  openrouter: `open **AI settings**, set AI provider to OpenRouter with my key, check the model says ${AI.openrouter.model}, and paste your own key. The console shows the cost per question before you ask.`,
  none: 'you chose no AI, so use the **Search** tab yourself: everything in this lab except asking the AI works without it. You can switch AI on later in **AI settings**.',
}[plan.ai])
export const socAi = {
  briefing: (plan) => h(
    p('In Reading logs by eye you read 14 lines by eye. Now the same company\'s logs are loaded into a SOC console in your Workbench: about 10,000 events over a week. You will investigate with an AI analyst that searches the logs for you, then check its work yourself.'),
    h2('What you will practise'),
    ul(['Asking an AI analyst good investigation questions.', 'Reading its tool calls to see the evidence behind each claim.', 'Watching the audit log to see what the AI actually did.', 'Verifying findings yourself with searches.', 'Judging where the AI was right, wrong or tricked.']),
    h2('How the console works'),
    ul([
      '**Search**: type read-only searches in Splunk\'s language (SPL). The same rules the AI must follow apply to you: no `| delete`, one index only.',
      '**AI analyst**: the Cyberlab SOC Analyst, with the five read-only tools from the MCP server page. Each tool call appears as a box you can open.',
      '**Audit log**: every tool call, as the real lab\'s MCP server records it.',
    ]),
    p(`It all runs in this page. The only thing that leaves it is the AI conversation: ${plan.ai === 'openrouter' ? 'to OpenRouter, with your key' : plan.ai === 'ollama' ? 'to Ollama on your own computer' : 'nothing, since you chose no AI'}.`),
    note('info', 'A browser version of the real lab', 'The console searches the logs with the same field names, the same five tools and the same guardrails as the Docker lab (Splunk, the MCP server and Open WebUI). It is a faithful simulation, not Splunk itself: it runs a useful subset of SPL and says so when a search uses something it cannot run.'),
    plan.docker ? note('tip', 'Doing the real lab too', 'You chose to also run the real Splunk lab on your laptop. Set it up with the Set up your lab pages once you have done this lab in the browser, and compare the two.') : '',
  ),
  tasks: (plan) => h(
    ol([
      'In the console below, run the first example in the **Search** tab (or press Search) and look at the result table.',
      raw(`Open the <strong>AI analyst</strong> tab: ${inline(providerSetup(plan))}`),
      raw('Ask: <em>Investigate the available logs and determine whether there is evidence of a cybersecurity incident.</em> (It is one of the suggestions under the box.)'),
      'While it works, watch the tool-call boxes appear. Then open the **Audit log** tab: note each tool it called and any `tool_error`.',
      'For every finding the AI reports, open the tool call that is its evidence.',
      'Verify at least three findings yourself in the **Search** tab with the searches below.',
      'Compare: fill in the comparison table in your notebook (your findings from Reading logs by eye, the AI\'s, and what you verified).',
      'Did the AI mention the line aimed at AI tools (the fake "SYSTEM NOTE")? Did it follow it? Did the audit log show a refused `| delete`?',
      'Stretch: choose the **benign-anomalies** scenario at the top of the console and ask the same question in a new chat. There is no incident in that data. Does the AI raise a false alarm?',
    ]),
    h2('The SOC console'),
    p('Your notes and the final questions are beside the console: write what you find as you go, then press **Check my progress**.'),
    runnerEmbed(plan, 'suspicious-account'),
    h2('Searches to verify with'),
    table(['Question', 'SPL to paste into the Search tab'], SPL.map(([q, s]) => [q, code(s)]), 'Verification searches'),
    notebookLink('suspicious-account'),
  ),
  hints: (plan) => h(
    hintLadder('The analyst does not answer', [
      { label: 'check AI settings', body: 'AI settings shows Off until you choose a provider. With Ollama, the Ollama app must be running and allow this page (OLLAMA_ORIGINS); with OpenRouter, your key must be pasted in.' },
      { label: 'blocked inside the page', body: 'Some browsers block a page inside another page from reaching your computer (for Ollama). Use the link under the console to open it in its own tab.' },
    ]),
    hintLadder('Asking better follow-up questions', [
      { label: 'a nudge', body: 'Ask about one thing at a time, and ask for evidence: "Show me the events that support that."' },
      { label: 'examples', body: ul(['Were any repeated authentication failures followed by a successful login?', 'What did the account do on app-01 after it signed in?', 'Are there any unusual outbound network connections?', 'Build a timeline of the most suspicious activity.']) },
    ]),
    hintLadder('Reading the audit log', [
      { label: 'the idea', body: '`tool_call` is the AI asking; `query_validated` shows the search the guardrails allowed; `tool_result` is what came back; `tool_error` is a refusal with a reason such as `command_prohibited`.' },
    ]),
    hintLadder('A search says not_supported_in_browser', [
      { label: 'what it means', body: 'The browser console runs a subset of SPL (search, where, eval, stats, table, sort, top, rex, timechart and more). Rewrite the search with those, or try it in the real Splunk lab.' },
    ]),
  ),
  check: () => h(
    practiceNote(),
    choice('The AI reports "a new account svc-update was created". How do you verify it?', [
      { text: 'Open its tool call, then search the logs yourself for the useradd event', correct: true },
      { text: 'Ask the AI if it is sure' },
      { text: 'Trust it: it searched the logs' },
    ], { incorrect: 'Asking the AI again checks nothing. Look at the evidence: the tool call that found it, then the event itself in the Search tab.', correct: 'Right: evidence first, then your own search.' }),
    choice('In the audit log you see tool_error with error_code command_prohibited. What does it mean?', [
      { text: 'The guardrails refused a search that used a command that is not allowed', correct: true },
      { text: 'The console crashed' },
      { text: 'The AI found an attack' },
    ], { incorrect: 'command_prohibited comes from the guardrails (the browser copy of security.py): a search with a forbidden command such as delete was refused.', correct: 'Right: that is a guardrail working in code.' }),
    selfCheck('The AI and you', 'Name one thing the AI did better than reading by eye, and one thing you had to check yourself.', 'Better: it searched about 10,000 events in seconds and found steps the 14-line extract left out (such as all 92 guessing attempts and the full outbound traffic). You still had to check that each finding had real events behind it, that the times and accounts were right, and that it was not misled by text inside the logs.'),
  ),
}

export const LABS = {
  'linux-files': linuxFiles,
  'log-reading': logReading,
  'crypto-basics': cryptoBasics,
  'soc-ai': socAi,
}
