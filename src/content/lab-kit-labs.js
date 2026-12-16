// The Cybersecurity Lab Kit's three written labs (catalog/skills/
// spotting-phishing, passwords-and-hashing, incident-response-tabletop). Same
// parts as src/content/labs.js: before, material, hints, briefing, tasks and
// check. The evidence they show is in src/data/lab-kit-evidence.js. Practice
// questions use separate made-up data, so they never give a lab answer away.

import { HASHES_TEXT, INJECTS_TEXT, PHISHING_EMAILS, TABLETOP_BRIEFING, WORDLIST_TEXT } from '../data/lab-kit-evidence.js'
import { choice, code, collapse, h, h2, h3, note, ol, p, practiceNote, selfCheck, shortAnswer, sorting, table, ul } from '../html.js'

const hintLadder = (task, ladder) =>
  collapse(task, h(ladder.map((x, i) => collapse(`Hint ${i + 1}: ${x.label}`, typeof x.body === 'string' ? p(x.body) : x.body))))

// ---------------------------------------------------------------- Spotting phishing
export const spottingPhishing = {
  before: () => p('Read the four emails under the lab as if they had just arrived at work, then answer each question in the lab and press **Check my progress**.'),
  material: () => h(
    h2('The four emails'),
    p('You work at Maple Valley College, whose real email domain is in Email A. All four arrived this morning.'),
    PHISHING_EMAILS.map((m) => h(h3(`Email ${m.id}`), code(m.text))),
    note('warning', 'Look, do not click', 'In real life, never click a link or open an attachment to find out whether an email is safe. Hover over a link to see where it goes, and check the sender\'s address, the way this lab does.'),
  ),
  briefing: () => h(
    p('Phishing is an email (or a text, or a call) that pretends to be someone you trust, to get you to give away a password, money or access. It is still the most common way attackers get in, because it targets people rather than computers.'),
    p('You do not need special tools to spot most of it. You need to slow down and read four things carefully:'),
    table(['Check', 'What to look for'], [
      ['The sender\'s address', 'Not the name shown, the address itself. Attackers register domains that differ from the real one by a single character.'],
      ['Where links go', 'The words on a link or button can say anything. Hover over it to see the real address.'],
      ['Where a reply goes', 'A Reply-To line can send your answer somewhere other than the sender.'],
      ['What it asks for, and how fast', 'Passwords, bank details or gift cards, especially "right now", are the classic signs.'],
    ], 'Four checks'),
  ),
  tasks: () => h(ol([
    'For each email, read the From address character by character.',
    'Find every link, and write down the domain it really goes to.',
    'Look for any line besides From that says where a reply goes.',
    'Note what each email asks you to do, and how quickly.',
    'Decide which emails are genuine and which are phishing, and write one reason for each in your notebook.',
  ])),
  hints: () => h(
    hintLadder('The look-alike sender', [
      { label: 'a nudge', body: 'Compare each sender\'s domain with the one in Email A, letter by letter.' },
      { label: 'the idea', body: 'A digit 1 looks a lot like a lower-case l in many fonts.' },
    ]),
    hintLadder('Links and replies', [
      { label: 'a nudge', body: 'Ignore the words on the button; read the address in brackets under it.' },
      { label: 'the idea', body: 'An email can come from a real address and still send your reply elsewhere. Look at every line in the header.' },
    ]),
  ),
  check: () => h(
    practiceNote(),
    p('This practice email is not one of the lab\'s. Your company, Brightpath, uses the domain `brightpath.example`.'),
    code(['From:    Brightpath HR <hr@brightpath-benefits.example>', 'Subject: Open enrolment closes TODAY', '', 'Sign in now to keep your health cover:', '   [ Sign in ]  (link: https://brightpath.example.login-check.example/)'].join('\n')),
    shortAnswer('Practice: which domain is this email really from?', ['brightpath-benefits.example'], { incorrect: 'Read the address after the @ in the From line, all of it.', correct: 'Right: brightpath-benefits.example is not brightpath.example, even though it contains it.' }),
    choice('Practice: where does the Sign in link really go?', [
      { text: 'To login-check.example, with brightpath.example only as a prefix', correct: true },
      { text: 'To brightpath.example, because the address starts with it' },
      { text: 'Nowhere: it is a button, not a link' },
    ], { incorrect: 'Read a domain from the right: the last two parts before the first / decide who owns it.', correct: 'Right: the owner is login-check.example. Putting a trusted name first is a common trick.' }),
    choice('Practice: you are still not sure an email from HR is real. What is the safest next step?', [
      { text: 'Contact HR another way, such as the phone number on the staff directory', correct: true },
      { text: 'Reply to the email and ask whether it is real' },
      { text: 'Click the link, but do not type anything' },
    ], { incorrect: 'A reply goes to whoever sent it, and a click alone can be enough to cause harm. Check through a channel you already trust.', correct: 'Right: check using a channel you already trust, and report the email to your IT or security team.' }),
  ),
}

// ---------------------------------------------------------------- Passwords and hashing
export const passwordsAndHashing = {
  before: () => p('Work in CyberChef below. Use the leaked hashes and the wordlist under the lab, then type each answer in the lab and press **Check my progress**.'),
  material: () => h(
    h2('The leaked hashes'),
    p('A website was breached and its password table leaked. One user\'s password was stored three ways, with three algorithms. The labels H1 to H3 are only for this lab.'),
    code(HASHES_TEXT),
    h2('The wordlist'),
    p('Attackers start with lists of the most common passwords. Here is a tiny one:'),
    code(WORDLIST_TEXT),
  ),
  briefing: () => h(
    p('Websites should never store your password itself. They store a **hash**: a fixed-length fingerprint that cannot be turned back into the password. When you sign in, the site hashes what you typed and compares fingerprints.'),
    p('But a hash of a common password is easy to crack: hash every word in a list and look for a match. That is why long, unusual passwords matter, and why good sites add a **salt** (a random value stored with each user) before hashing, so the same password gives a different hash for every user.'),
    table(['Algorithm', 'Hash length (hex characters)', 'Use it for passwords?'], [
      ['MD5', '32', 'No: broken and far too fast.'],
      ['An older algorithm still found in old systems', '40', 'No: too fast. Find its name in this lab.'],
      ['SHA-256', '64', 'Not on its own: too fast. Fine as a fingerprint.'],
      ['bcrypt, scrypt, Argon2', 'varies', 'Yes: slow on purpose, and salted.'],
    ], 'Hash algorithms'),
    note('info', 'Why "too fast" is bad', 'A fast hash lets an attacker try billions of guesses a second. Password hashes are designed to be slow, so each guess costs time.'),
  ),
  tasks: () => h(ol([
    'In CyberChef, find the **Hashing** operations. Put MD5 in the recipe.',
    'Type each word from the wordlist into the input, one at a time, and compare the output with H1.',
    'Count the characters in H1, H2 and H3. Hash your cracked word with the other hashing operations until one matches H2.',
    'Hash `sunshine` with SHA2 (size 256). Write down the first 8 characters.',
    'Now hash `x7sunshine`: the salt `x7`, then the password. Compare it with the unsalted hash. Write in your notebook what a salt changes for an attacker.',
  ])),
  hints: () => h(
    hintLadder('Cracking H1', [
      { label: 'a nudge', body: 'Clear the input between words, so only one word is hashed at a time.' },
      { label: 'the idea', body: 'You are not undoing the hash. You are making hashes of guesses until one is the same.' },
    ]),
    hintLadder('Naming the algorithm behind H2', [
      { label: 'a nudge', body: 'Every hash from the same algorithm has the same length. Count H2\'s characters.' },
      { label: 'the idea', body: 'Hash the cracked word with each operation in CyberChef\'s Hashing category. The one whose output matches H2 is the answer.' },
    ]),
  ),
  check: () => h(
    practiceNote(),
    p('This practice uses a different word, not one from the lab.'),
    p('The MD5 hash of `hello` is `5d41402abc4b2a76b9719d911017c592`.'),
    choice('Practice: how many hex characters long is every MD5 hash?', [
      { text: '32, whatever the input', correct: true },
      { text: 'It depends on how long the password is' },
      { text: '64' },
    ], { incorrect: 'Count the practice hash above. A hash is always the same length, however long the input.', correct: 'Right: 32 for MD5, whether the input is one letter or a whole book.' }),
    choice('Practice: two users have exactly the same unsalted hash. What does that tell an attacker?', [
      { text: 'They have the same password: crack one and you have both', correct: true },
      { text: 'Nothing: hashes are random' },
      { text: 'The hash is broken' },
    ], { incorrect: 'The same input always gives the same hash. That is what makes it a fingerprint.', correct: 'Right. A per-user salt stops this: the same password then gives different hashes.' }),
    selfCheck('A better password', 'Why does a long passphrase of four random words beat a short password with symbols?', 'Length grows the number of guesses far faster than symbols do, and four random words are not in a common wordlist, yet they are easy to remember.'),
  ),
}

// ---------------------------------------------------------------- Incident response tabletop
export const incidentTabletop = {
  before: () => p('Read the briefing, then each update in order, as if they were arriving one at a time. Answer each question in the lab and press **Check my progress**. Then work through the discussion questions with your group.'),
  material: () => h(
    h2('The briefing'),
    code(TABLETOP_BRIEFING),
    h2('The updates'),
    p('Read one at a time. Before reading the next, say what you would do now.'),
    INJECTS_TEXT.map((t) => code(t)),
    h2('Discussion questions'),
    p('There is no single right answer to these. Write your group\'s answers in your notebook, with your reasons.'),
    ol([
      'The manager asks whether to just pay. What would you advise, and what would you need to know first?',
      'What do you tell the staff right now, and what do you tell them not to do?',
      'NURSE-02 looks normal. What do you do with it, and why?',
      'The clinic still has patients to see today. How do they keep working without the shared files?',
      'After it is over: name two changes that would have stopped this attack or made it smaller.',
    ]),
  ),
  briefing: () => h(
    p('A tabletop exercise is a rehearsal: a team talks through an incident before a real one happens, so the first time they make these decisions is not under real pressure. You play the person leading the response.'),
    p('Incident response follows a cycle, and each step has its own goal:'),
    table(['Step', 'The goal'], [
      ['1. Prepare', 'Have the plan, the call list and the backups ready before anything happens.'],
      ['2. Detect and analyse', 'Notice that something is wrong, and work out what and where.'],
      ['3. (You name it in the lab)', 'Stop it spreading to anything else.'],
      ['4. Eradicate and recover', 'Remove it, restore from backups, and get back to work.'],
      ['5. Learn', 'Afterwards, find out why it happened and change what you need to.'],
    ], 'The incident response cycle'),
  ),
  tasks: () => h(ol([
    'Read the briefing. Note the computers, the call list and the clinic\'s rule for a breach.',
    'Read Update 1. Which computer is involved, and what probably happened?',
    'Read Update 2. Which computers are affected now? Which step of the cycle are you in, and which comes next?',
    'Decide what kind of incident this is, and who to call first.',
    'Read Updates 3 and 4. Work out the deadline for telling patients.',
    'Work through the discussion questions with your group.',
  ])),
  hints: () => h(
    hintLadder('Where it started', [
      { label: 'a nudge', body: 'Look for the first update, and the first time in it.' },
      { label: 'the idea', body: 'The attachment was opened on one computer. The others were reached from there.' },
    ]),
    hintLadder('The deadline', [
      { label: 'a nudge', body: 'The clock starts when the breach is confirmed, not when the attack began.' },
      { label: 'the idea', body: '72 hours is three days. Count three days on from the day of Update 4.' },
    ]),
  ),
  check: () => h(
    practiceNote(),
    p('These practice questions are about a different incident: a staff member\'s laptop is stolen from a car.'),
    choice('Practice: what is the first thing to do about the stolen laptop?', [
      { text: 'Lock and wipe it remotely, and reset the passwords it could reach', correct: true },
      { text: 'Wait a day in case it is found' },
      { text: 'Buy a replacement laptop' },
    ], { incorrect: 'Every hour it stays signed in is a chance for someone to use it. Act on what it can reach first.', correct: 'Right: cut off what the laptop can reach, then work out what was on it.' }),
    sorting('Practice: put these steps for the stolen laptop in order.', [
      'Record what happened and what was on the laptop',
      'Lock it remotely and reset its passwords',
      'Check whether any data on it needs to be reported',
      'Afterwards, turn on disk encryption for every laptop',
    ], { incorrect: 'Write it down, then cut off access, then work out the consequences, then fix the cause.', correct: 'Right: record, cut off, assess, then improve. The same shape as any incident.' }),
  ),
}
