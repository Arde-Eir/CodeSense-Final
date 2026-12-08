import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import React, { act } from 'react'
import { JSDOM } from 'jsdom'
import { createServer } from './helpers/viteTestServer.mjs'

const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost' })
// JSDOM has no modal top layer; native dialog layout is checked in the browser suite.
dom.window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
dom.window.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
const globals = { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true }
const previousGlobals = new Map(Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]))
for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
const { createRoot } = await import('react-dom/client')
const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true }, appType: 'custom' })
const { PdfContentOrganizer } = await server.ssrLoadModule('/src/pages/admin/PdfContentOrganizer.tsx')
const { PdfQuestPreview } = await server.ssrLoadModule('/src/pages/admin/PdfQuestPreview.tsx')
const { dissectQuestText, generateQuestDraftFromSections } = await server.ssrLoadModule('/src/admin/questAutoGenerator.ts')
const { defaultQF } = await server.ssrLoadModule('/src/admin/adminPanelModel.ts')
const { validateQuestBuilderForm } = await server.ssrLoadModule('/src/admin/adminHelpers.ts')
after(async () => {
  await server.close()
  dom.window.close()
  for (const [key, descriptor] of previousGlobals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else delete globalThis[key]
  }
})

const sourceText = `Programming Lesson
# Array Concepts
An array is a collection of values with the same data type.
An index is the position of an element in an array.
# Loop Concepts
A loop is a control structure that repeats a block of code.
A condition is an expression with a true or false result.
# Reading Steps
1. Declare the array.
2. Initialize the values.
3. Read a value by index.
# Example
int numbers[3] = {10, 20, 30};`
const material = { fileName: 'lesson.pdf', sourceText, ...dissectQuestText(sourceText, 'lesson.pdf') }
const query = id => {
  const element = dom.window.document.querySelector(`[data-testid="${id}"]`)
  assert.ok(element, `Expected ${id} to exist`)
  return element
}
const click = async id => act(async () => query(id).click())
const enter = async (id, value) => act(async () => {
  const element = query(id)
  const prototype = element instanceof dom.window.HTMLTextAreaElement ? dom.window.HTMLTextAreaElement.prototype
    : element instanceof dom.window.HTMLSelectElement ? dom.window.HTMLSelectElement.prototype : dom.window.HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value)
  element.dispatchEvent(new dom.window.Event(element instanceof dom.window.HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
})

test('organizer edits, splits, merges, reorders, and excludes content before applying its exact preview', async () => {
  const root = createRoot(dom.window.document.getElementById('root'))
  const applied = []
  let cancelled = 0
  try {
    await act(async () => root.render(React.createElement(PdfContentOrganizer, { material, onApply: draft => applied.push(draft), onCancel: () => { cancelled += 1 } })))
    assert.equal(query('pdf-organizer-apply').disabled, true)
    await click('pdf-organizer-preview')
    assert.equal(query('pdf-organizer-apply').disabled, false)
    await click('pdf-preview-tab-mc')
    await click('pdf-preview-answers')
    assert.ok(query('pdf-preview-answer-key').textContent.includes('Correct answer'))
    assert.equal(applied.length, 0)

    await click('pdf-view-organize')
    await enter('pdf-section-heading', 'Reviewed Arrays')
    assert.equal(query('pdf-organizer-apply').disabled, true)
    assert.equal(dom.window.document.querySelector('[data-testid="pdf-quest-preview"]'), null)
    const body = 'An array is a collection of values with the same data type.\nAn index is a numeric position inside an array.'
    await enter('pdf-section-content', body)
    query('pdf-section-content').setSelectionRange(body.indexOf('An index'), body.indexOf('An index'))
    await click('pdf-section-split')
    assert.equal(query('pdf-section-content').value, 'An index is a numeric position inside an array.')
    assert.equal(query('pdf-section-heading').value, 'Reviewed Arrays (continued)')
    await click('pdf-section-merge')
    assert.equal(query('pdf-section-heading').value, 'Reviewed Arrays')
    assert.ok(query('pdf-section-content').value.includes('numeric position'))
    await click('pdf-section-down')
    assert.ok(query('pdf-section-select-1').textContent.includes('Reviewed Arrays'))
    await click('pdf-section-select-0')
    await click('pdf-section-include')
    await enter('pdf-organizer-quest-title', 'Reviewed Programming')
    await click('pdf-organizer-preview')
    assert.equal(dom.window.document.querySelector('[data-testid="pdf-organizer-error"]'), null)
    const displayed = query('pdf-quest-preview').textContent
    assert.equal(displayed.includes('Loop Concepts'), false)
    assert.ok(displayed.includes('numeric position'))
    assert.equal(query('pdf-quest-preview').querySelectorAll('[data-testid^="pdf-preview-theory-"]').length, 1)
    const theoryHeadings = []
    const theoryCount = query('pdf-preview-jump').options.length
    for (let index = 0; index < theoryCount; index++) {
      await enter('pdf-preview-jump', String(index))
      theoryHeadings.push(query(`pdf-preview-theory-${index}`).textContent)
    }
    await click('pdf-organizer-apply')
    assert.equal(applied.length, 1)
    const draft = applied[0]
    assert.equal(draft.title, 'Reviewed Programming')
    draft.theory_sections.forEach((section, index) => assert.ok(theoryHeadings[index].includes(section.heading)))
    assert.equal(draft.theory_sections.some(section => section.heading === 'Loop Concepts'), false)
    assert.equal(draft.mc_questions.some(question => question.question.includes('Loop Concepts')), false)
    assert.deepEqual(validateQuestBuilderForm({ ...defaultQF(), ...draft }), { ok: true, errors: [] })
    assert.deepEqual(generateQuestDraftFromSections(draft.title, draft.theory_sections), draft)

    await click('pdf-view-organize')
    await click('pdf-section-select-1')
    await click('pdf-section-include')
    await click('pdf-section-select-2')
    await click('pdf-section-include')
    await click('pdf-section-select-3')
    await click('pdf-section-include')
    await click('pdf-organizer-preview')
    assert.ok(query('pdf-organizer-error').textContent.includes('Include at least one section'))
    assert.equal(query('pdf-organizer-apply').disabled, true)
    assert.equal(applied.length, 1)
    await click('pdf-organizer-cancel')
    assert.equal(cancelled, 1)
  } finally {
    await act(async () => root.unmount())
  }
})

test('material without recognized practice stays editable after preview fails', async () => {
  const root = createRoot(dom.window.document.getElementById('root'))
  const prose = 'Concepts Lesson\n# Discussion\nConsider several approaches when organizing a collection of related values in a program. Read each example carefully and discuss the differences with your classmates.'
  const input = { fileName: 'discussion.pdf', sourceText: prose, ...dissectQuestText(prose, 'discussion.pdf') }
  const applied = []
  try {
    await act(async () => root.render(React.createElement(PdfContentOrganizer, { material: input, onApply: draft => applied.push(draft), onCancel: () => {} })))
    await click('pdf-organizer-preview')
    assert.ok(query('pdf-organizer-error').textContent.includes('No reliable activities'))
    assert.equal(query('pdf-organizer-apply').disabled, true)
    await enter('pdf-section-content', 'An array is a collection of values with the same data type.\nAn index is the position of an element in an array.')
    await click('pdf-organizer-preview')
    assert.equal(dom.window.document.querySelector('[data-testid="pdf-organizer-error"]'), null)
    await click('pdf-organizer-apply')
    assert.equal(applied.length, 1)
    assert.equal(applied[0].act_mc, true)
    assert.equal(applied[0].act_codefill, false)
  } finally {
    await act(async () => root.unmount())
  }
})

test('automatic preview uses the original PDF, preserves manual edits, and can become the editable outline', async () => {
  const root = createRoot(dom.window.document.getElementById('root'))
  const applied = []
  const initialOverflow = dom.window.document.body.style.overflow
  try {
    await act(async () => root.render(React.createElement(PdfContentOrganizer, { material, onApply: draft => applied.push(draft), onCancel: () => {} })))
    await enter('pdf-organizer-quest-title', 'My edited title')
    await enter('pdf-section-heading', 'My edited heading')
    await click('pdf-section-include')
    await click('pdf-organizer-auto')
    assert.ok(query('pdf-preview-origin').textContent.includes('Automatic organization'))
    assert.ok(query('pdf-preview-theory-0').textContent.includes('Array Concepts'))
    assert.equal(query('pdf-preview-jump').options.length, material.sections.length)
    await click('pdf-organizer-apply')
    assert.equal(applied[0].title, material.title)
    assert.deepEqual(applied[0].theory_sections, material.sections)

    await click('pdf-view-organize')
    assert.equal(query('pdf-organizer-quest-title').value, 'My edited title')
    assert.equal(query('pdf-section-heading').value, 'My edited heading')
    assert.equal(query('pdf-section-include').checked, false)
    await click('pdf-organizer-preview')
    assert.ok(query('pdf-preview-origin').textContent.includes('reviewed sections'))
    assert.equal(query('pdf-preview-jump').options.length, material.sections.length - 1)
    await click('pdf-organizer-apply')
    assert.equal(applied[1].title, 'My edited title')
    assert.equal(applied[1].theory_sections.some(section => section.heading === 'My edited heading'), false)

    await click('pdf-organizer-auto')
    await click('pdf-edit-automatic')
    assert.equal(query('pdf-organizer-quest-title').value, material.title)
    assert.equal(query('pdf-section-heading').value, material.sections[0].heading)
    assert.equal(query('pdf-section-include').checked, true)
    await enter('pdf-section-search', 'Reading Steps')
    assert.equal(query('pdf-section-jump').options.length, 1)
    await click('pdf-section-previous')
    assert.equal(query('pdf-section-search').value, '')
    assert.equal(query('pdf-section-heading').value, 'Loop Concepts')
    assert.equal(query('pdf-section-jump').value, '1')
    await enter('pdf-section-jump', '0')
    await enter('pdf-section-heading', 'Refined automatic heading')
    assert.equal(query('pdf-organizer-apply').disabled, true)
    await click('pdf-organizer-minimize')
    assert.equal(query('pdf-content-organizer').open, false)
    assert.equal(dom.window.document.body.style.overflow, initialOverflow)
    await click('pdf-organizer-open')
    assert.equal(query('pdf-content-organizer').open, true)
    assert.equal(query('pdf-section-heading').value, 'Refined automatic heading')
    await click('pdf-view-source')
    assert.equal(query('pdf-source-text').textContent, sourceText)
  } finally {
    await act(async () => root.unmount())
  }
  assert.equal(dom.window.document.body.style.overflow, initialOverflow)
})

test('generated quiz, matching, ordering and code-fill previews use the real learner controls and reset locally', async () => {
  const root = createRoot(dom.window.document.getElementById('root'))
  const draft = generateQuestDraftFromSections(material.title, material.sections)
  try {
    await act(async () => root.render(React.createElement(PdfQuestPreview, { draft })))
    await click('pdf-preview-tab-mc')
    const firstQuestion = draft.mc_questions[0]
    assert.ok(query('pdf-game-mc').textContent.includes(firstQuestion.question))
    await click(`mc-option-${firstQuestion.correct}`)
    await click('mc-finish')
    await act(async () => new Promise(resolve => setTimeout(resolve, 450)))
    assert.ok(query('pdf-game-result').textContent.includes('1/1'))
    await click('pdf-game-restart')
    assert.equal(query(`mc-option-${firstQuestion.correct}`).disabled, false)
    assert.equal(dom.window.document.querySelector('[data-testid="pdf-game-result"]'), null)
    await click('pdf-preview-next')
    assert.ok(query('pdf-game-mc').textContent.includes(draft.mc_questions[1].question))
    await click('pdf-preview-answers')
    assert.ok(query('pdf-preview-answer-key').textContent.includes(draft.mc_questions[1].options[draft.mc_questions[1].correct]))

    await click('pdf-preview-tab-drag')
    for (const zone of draft.drag_problems[0].drop_zones) {
      await click(`drag-item-${zone.accepted}`)
      await click(`drop-zone-${zone.id}`)
    }
    await click('drag-check')
    await act(async () => new Promise(resolve => setTimeout(resolve, 750)))
    const matchCount = draft.drag_problems[0].items.length
    assert.ok(query('pdf-game-result').textContent.includes(`${matchCount}/${matchCount}`))

    await click('pdf-preview-tab-ordering')
    const order = () => [...dom.window.document.querySelectorAll('[data-testid^="ordering-row-"]')].map(row => row.dataset.testid.replace('ordering-row-', ''))
    for (const [position, item] of draft.ordering_problems[0].items.entries()) {
      while (order().indexOf(item.id) > position) await click(`ordering-up-${item.id}`)
    }
    await click('ordering-check')
    await act(async () => new Promise(resolve => setTimeout(resolve, 750)))
    assert.ok(query('pdf-game-result').textContent.includes('1/1'))

    await click('pdf-preview-tab-code_fill')
    await enter('code-fill-input-0', draft.code_fill_items[0].answers)
    await click('code-fill-check')
    await act(async () => new Promise(resolve => setTimeout(resolve, 800)))
    assert.ok(query('pdf-game-result').textContent.includes('1/1'))
    await click('pdf-game-restart')
    assert.equal(query('code-fill-input-0').value, '')
    assert.equal(query('code-fill-check').disabled, true)
    assert.equal(dom.window.localStorage.length, 0)
  } finally {
    await act(async () => root.unmount())
  }
})
