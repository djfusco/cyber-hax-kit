// The evidence the Cybersecurity Lab Kit's three written labs show the
// learner: the emails to inspect, the hashes and wordlist, and the incident
// briefing. Like the log extract (log-extract.js), it must contain the
// answers, because the learner finds them in it; the answer scan
// (test/no-answers-in-pages.test.js) cuts out exactly these texts and nothing
// else. Everything here is made up: the names are fictional and every domain
// is under .example, which is reserved for examples.

// ---------------------------------------------------------------- Spotting phishing
export const PHISHING_EMAILS = [
  { id: 'A', text: [
    'From:    IT Help Desk <helpdesk@maplevalley.example>',
    'To:      all-staff@maplevalley.example',
    'Subject: Planned maintenance on Saturday',
    '',
    'Email and campus Wi-Fi will be off on Saturday from 06:00 to 08:00',
    'while we update the servers. You do not need to do anything.',
    'Questions? Call the help desk on extension 4400.',
  ].join('\n') },
  { id: 'B', text: [
    'From:    Maple Valley IT <it-support@mapleva1ley.example>',
    'To:      you@maplevalley.example',
    'Subject: ACTION REQUIRED: your mailbox will be deleted in 2 hours',
    '',
    'Your mailbox is 99% full. To keep your email, confirm your password',
    'now. Mailboxes not confirmed in 2 hours are deleted for good.',
    '',
    '   [ Keep my mailbox ]',
    '   (the button\'s link, shown when you hover over it:',
    '    https://mail-verify.example.net/login?u=you)',
  ].join('\n') },
  { id: 'C', text: [
    'From:     Payroll <payroll@maplevalley.example>',
    'Reply-To: payroll-dept@freemail.example',
    'To:       you@maplevalley.example',
    'Subject:  Update your direct deposit before Friday',
    '',
    'We are moving to a new payroll system. Reply to this email with your',
    'bank name, account number and routing number so your pay is not late.',
  ].join('\n') },
  { id: 'D', text: [
    'From:    Library <library@maplevalley.example>',
    'To:      you@maplevalley.example',
    'Subject: A book you borrowed is due on Friday',
    '',
    '"Networking Basics" is due back on Friday. Renew it from your library',
    'account: https://library.maplevalley.example/account',
  ].join('\n') },
]

// ---------------------------------------------------------------- Passwords and hashing
export const WORDLIST = ['123456', 'qwerty', 'letmein', 'football', 'iloveyou', 'monkey']
// three hashes of the same word, by three algorithms, unlabelled
export const LEAKED_HASHES = [
  { id: 'H1', hash: '37b4e2d82900d5e94b8da524fbeb33c0' },
  { id: 'H2', hash: '2d27b62c597ec858f6e7b54e7e58525e6a95e6d8' },
  { id: 'H3', hash: '6382deaf1f5dc6e792b76db4a4a7bf2ba468884e000b25e7928e621e27fb23cb' },
]
export const WORDLIST_TEXT = WORDLIST.join('\n')
export const HASHES_TEXT = LEAKED_HASHES.map((x) => `${x.id}  ${x.hash}`).join('\n')

// ---------------------------------------------------------------- Incident response tabletop
export const TABLETOP_BRIEFING = [
  'Riverside Clinic: 40 staff, one office.',
  'Computers: FRONT-DESK-01 (reception), NURSE-02 (exam rooms),',
  'BILLING-03 (billing), and FS-01 (the shared file server, patient records).',
  '',
  'The clinic\'s call list for a security incident:',
  '- Suspected ransomware: call the cyber insurance hotline first. The policy',
  '  only pays if they are called before any outside help is hired.',
  '- Anything else: call the IT on-call first.',
  '',
  'The clinic\'s rule for a data breach: tell every affected patient within',
  '72 hours of the breach being confirmed.',
].join('\n')

export const TABLETOP_INJECTS = [
  { id: 'Update 1', text: 'Tuesday 08:40. Reception says a "voicemail" attachment was opened on FRONT-DESK-01 at 08:31. Since then the computer has been very slow.' },
  { id: 'Update 2', text: 'Tuesday 08:55. Files on FS-01 are being renamed to end in .lockd, and a file called README_RESTORE.txt has appeared. BILLING-03 shows the same file. NURSE-02 looks normal.' },
  { id: 'Update 3', text: 'Tuesday 09:05. README_RESTORE.txt demands payment within 48 hours. The clinic manager asks whether to just pay.' },
  { id: 'Update 4', text: 'Tuesday 09:30. IT confirms that patient records on FS-01 were copied out before they were renamed.' },
]
export const INJECTS_TEXT = TABLETOP_INJECTS.map((x) => `${x.id}. ${x.text}`)
