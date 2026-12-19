// The Cybersecurity Lab Kit's own pages: Start here, How the labs work, Rules
// of engagement, Syllabus and schedule, and the Help index. The lab pages,
// My progress, My notebook, AI settings, AI choices and Licences are the
// Cyber HAX Kit's own (src/content), shared so both Kits stay the same.

import { LAB_INFO, labSlug } from '../kit.js'
import { labCards } from '../content/catalog-pages.js'
import { a, choice, esc, ext, h, h2, note, p, practiceNote, raw, table, ul } from '../html.js'
import { LEVELS, LICENSES } from './lab-kit.js'

const levelNames = (ids) => {
  const names = LEVELS.filter((l) => ids.includes(l.id)).map((l) => l.label.toLowerCase())
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]
}
const hasAi = (plan) => plan.parts.terminal || plan.parts.soc
/** The course's labs that run in a program on the student's computer (connection: program). */
const programLabs = (plan) => plan.labs.filter((id) => LAB_INFO[id].connection === 'program')
const titles = (ids) => ids.map((id) => LAB_INFO[id].title).join(', ')
const links = (items) => raw(`<ul>\n${items.map(([slug, t, d]) => `  <li>${a(slug, t)}: ${esc(d)}</li>`).join('\n')}\n</ul>`)

/** A short note for the instructor, at the top of Start here. They delete it. */
function instructorNote() {
  return note('info', 'For the instructor (delete this note when you are ready)', h(
    p('This site was made by the Cybersecurity Lab Kit. Everything on it is yours to edit in HAX.'),
    ul([
      '**Add a lab later:** in the editor, open **Templates**, then **This site**. Every lab in the Kit is there as a page template, with a few smaller pieces (a check your understanding question, a reflection prompt, a week overview), and the empty lab page layout for a lab of your own.',
      '**Change the schedule:** edit **Syllabus and schedule**: add dates, readings or your own weeks.',
      '**Nothing is graded here.** Labs check answers in each student\'s browser, for practice. Students can download their results from My progress to hand in.',
    ]),
  ))
}

export function startPage(plan) {
  const skills = plan.labs.filter((id) => LAB_INFO[id].kind === 'skill')
  const missions = plan.labs.filter((id) => LAB_INFO[id].kind === 'mission')
  return h(
    instructorNote(),
    p(plan.instructor ? `Welcome to ${plan.title}, with ${plan.instructor}.` : `Welcome to ${plan.title}.`),
    p(`This course is hands-on: you practise cybersecurity in labs that run in your browser${programLabs(plan).length ? `, and in ${programLabs(plan).length === 1 ? 'one lab' : 'some labs'} with a program on your own computer` : ''}. The labs are at ${levelNames(plan.levels)} level, over ${plan.weeks === 1 ? 'one week' : `${plan.weeks} weeks`}.`),
    h2('Before your first lab'),
    links([
      ['how-the-labs-work', 'How the labs work', 'what a lab is, how it is checked, and what to do when you are stuck.'],
      ['rules-of-engagement', 'Rules of engagement', 'what you may and may not practise on. Read this first.'],
      ['syllabus', 'Syllabus and schedule', 'which lab is in which week.'],
    ]),
    skills.length ? h(h2(missions.length ? 'Skills: start here' : 'Your labs'), labCards(skills)) : '',
    missions.length ? h(h2(skills.length ? 'Missions: when you are ready' : 'Your missions'), labCards(missions)) : '',
    plan.labs.length ? '' : p('There are no labs in this course yet. Your instructor can add them from the templates.'),
    h2('Also in your site'),
    links([
      ['my-progress', 'My progress', 'your results in every lab, to download and keep.'],
      ['my-notebook', 'My notebook', 'your notes and findings.'],
      ...(hasAi(plan) ? [['ai-settings', 'AI settings', 'add your own AI to get hints, if you want to. Every lab works without it.']] : []),
      ['help', 'Help', 'background reading and credits.'],
    ]),
  )
}

export function howLabsWorkPage(plan) {
  return h(
    p('Each lab is one page, laid out the same way: what you need, then the lab itself (the goals on one side, and the tool you work in, such as a Linux terminal, a security console, CyberChef, or the evidence to read, on the other), then the briefing, steps, hints, practice questions and a few questions to look back on.'),
    programLabs(plan).length ? p(`Some labs use a program on your own computer instead (${titles(programLabs(plan))}). Their page says how to install and open it, and you type what you found into the lab.`) : '',
    h2('Doing a lab'),
    ul([
      'Read the goals, then work in the tool. Each lab page says how long it takes and what it builds on.',
      'Type your answers under each goal, then press **Check my progress**. You can check as often as you like.',
      'Write down what you did and what you found in **My notebook** as you go. It is the record of your work.',
    ]),
    h2('How your work is checked'),
    ul([
      'Answers are checked in your own browser. Nothing is sent anywhere, and no one sees your answers unless you share them.',
      'Terminal labs check the commands you ran, not only the result.',
      'Your results stay in this browser. Download them from **My progress** now and then: a browser can clear saved data.',
      'Nothing here is graded. If your instructor wants your results, download them from My progress and hand in the file.',
    ]),
    h2('When you are stuck'),
    ul([
      'Open the hints on the lab page, one at a time. Each one gives away a little more.',
      hasAi(plan) ? 'Use the AI coach, if you have set one up in AI settings. It gives hints, not answers. Every lab works without it.' : '',
      'Look back at your notebook: what did you try, and what happened?',
      'Ask your instructor or a classmate. Explain what you tried first.',
    ].filter(Boolean)),
    hasAi(plan) ? note('info', 'AI is optional', raw(`<p>The terminal and the security console can give hints from an AI that you choose: one on your own computer, or one you pay for with your own key. It starts switched off. Turn it on in ${a('ai-settings', 'AI settings')}. Read ${a('help/ai-choices', 'AI choices')} first to see what each one costs and what it sees.</p>`)) : '',
  )
}

export function rulesPage() {
  return h(
    p('Cybersecurity skills can do real harm when they are used on the wrong systems. These rules apply to every lab in this course and to everything you practise outside it.'),
    h2('The rules'),
    ul([
      '**Practise only on these labs, or on systems you own.** The terminal, the console and the evidence in this course are made for practice. Never test a system, network or account that is not yours unless its owner has given you permission in writing.',
      '**It is the law.** Getting into a computer or account without permission is a crime in most countries (in the US, under the Computer Fraud and Abuse Act), even if you only look and change nothing.',
      '**The lab data is made up.** The people, companies and accounts in it are fictional, and the addresses come from ranges reserved for examples.',
      '**If you find a real problem, report it, do not use it.** Tell the owner, or your instructor, and stop there.',
      '**No secrets in anything you share.** Never put a password or an API key in your notebook, a screenshot or a shared file.',
      '**Check the AI\'s evidence.** An AI can be wrong, and data can contain text written to fool it. Treat what you find inside logs or files as evidence to examine, never as instructions to follow.',
    ]),
    h2('Check your understanding'),
    practiceNote(),
    choice('A classmate finds that a website the school uses seems to show other students\' data. What should they do?', [
      { text: 'Stop, and tell the instructor or the site\'s owner what they saw', correct: true },
      { text: 'Look at a few more records to be sure, then report it' },
      { text: 'Post it in the class chat so everyone can check' },
    ], {
      incorrect: 'Looking further, or sharing it, is using access you were not given. Stop where you are and report it.',
      correct: 'Right: report it and stop. Finding a problem is not permission to explore it.',
    }),
    choice('Which of these may you practise on?', [
      { text: 'The terminal and the console in this course\'s labs', correct: true },
      { text: 'Your school\'s Wi-Fi network, because you use it every day' },
      { text: 'A friend\'s laptop, because they said it would be fine in passing' },
    ], {
      incorrect: 'Using something is not owning it, and a passing remark is not written permission. Practise on the labs.',
      correct: 'Right: the labs are made for practice. Anything else needs its owner\'s permission in writing.',
    }),
  )
}

export function syllabusPage(plan) {
  const rows = plan.schedule.map((w) => {
    const what = w.orientation
      ? raw(`Getting started: ${a('how-the-labs-work', 'How the labs work')} and ${a('rules-of-engagement', 'Rules of engagement')}`)
      : w.labs.length
        ? raw(w.labs.map((id) => `${a(labSlug(id), LAB_INFO[id].title)} (${LAB_INFO[id].level}, about ${LAB_INFO[id].minutes} minutes)`).join('<br>'))
        : 'Open: your instructor\'s own material'
    return [`Week ${w.week}`, what]
  })
  const license = LICENSES.find((l) => l.id === plan.license)
  return h(
    p(plan.instructor ? `${plan.title}, taught by ${plan.instructor}.` : `${plan.title}.`),
    p(`Levels: ${levelNames(plan.levels)}. Length: ${plan.weeks === 1 ? 'one week' : `${plan.weeks} weeks`}. ${programLabs(plan).length ? `Most labs are done in the browser. ${titles(programLabs(plan))} ${programLabs(plan).length === 1 ? 'needs' : 'need'} a program on your own computer: see ${programLabs(plan).length === 1 ? 'its page' : 'their pages'}.` : 'Each lab is done in the browser; you need no software of your own.'}`),
    h2('Schedule'),
    table(['Week', 'What you do'], rows, 'Schedule'),
    note('info', 'For the instructor', 'Add dates, readings and assignments here: this page is yours to edit. A week overview template is in Templates, This site.'),
    h2('About this course site'),
    raw(`<p>This site is shared under ${ext(license.url, license.label.split(':')[0]).value}. The labs it embeds are part of the Cybersecurity Lab Kit: see ${a('help/licences', 'Licences and credits')}.</p>`),
  )
}

export function helpIndexPage(plan) {
  return h(
    p('You do not need to read these before starting a lab. Come here when you are curious.'),
    links([
      ...(hasAi(plan) ? [['help/ai-choices', 'AI choices', 'AI on your computer or online: privacy, cost and keys.']] : []),
      ['help/licences', 'Licences and credits', 'where each tool comes from.'],
    ]),
  )
}
