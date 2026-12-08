import React from 'react'
import { createRoot } from 'react-dom/client'
import { PdfContentOrganizer } from '/src/pages/admin/PdfContentOrganizer.tsx'
import { dissectQuestText, generateQuestDraftFromSections } from '/src/admin/questAutoGenerator.ts'
import '/src/pages/admin/AdminPanel.css'

const check = (condition, message) => { if (!condition) throw new Error(message) }
const select = id => {
  const target = document.querySelector(`[data-testid="${id}"]`)
  check(target, `Missing ${id}`)
  return target
}
const until = async (condition, message) => {
  const deadline = performance.now() + 10000
  while (!condition()) {
    check(performance.now() < deadline, message)
    await new Promise(resolve => requestAnimationFrame(resolve))
  }
}
const click = async id => {
  const target = select(id)
  check(!target.disabled, `Cannot click disabled ${id}`)
  target.click()
  await new Promise(resolve => requestAnimationFrame(resolve))
}
const change = async (id, value) => {
  const target = select(id)
  const prototype = target instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(prototype, 'value').set.call(target, value)
  target.dispatchEvent(new Event(target instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
  await new Promise(resolve => requestAnimationFrame(resolve))
}

async function run() {
  const sourceText = `Long Programming Lesson\n${Array.from({ length: 60 }, (_, index) => `# Topic ${index + 1}\nA value${index} is a named whole number used in collection ${index}.\nA position${index} is a numeric offset inside collection ${index}.\n${'Read the examples carefully and compare the position with the value stored there. '.repeat(8)}`).join('\n')}\n# Procedure\n1. Declare the array.\n2. Initialize the values.\n3. Read an element.\n# Example\nint numbers[3] = {10, 20, 30};`
  const material = { fileName: 'long-lesson.pdf', sourceText, ...dissectQuestText(sourceText, 'long-lesson.pdf') }
  const expected = generateQuestDraftFromSections(material.title, material.sections)
  let applied = null
  createRoot(document.getElementById('root')).render(React.createElement(PdfContentOrganizer, { material, onApply: draft => { applied = draft }, onCancel: () => {} }))
  await until(() => document.querySelector('dialog:modal'), 'Workspace did not open as a native modal.')
  const dialog = select('pdf-content-organizer')
  const bounds = dialog.getBoundingClientRect()
  check(bounds.width >= innerWidth * .9 && bounds.height >= innerHeight * .9, 'Workspace is too small for the viewport.')
  check(dialog.scrollHeight <= dialog.clientHeight + 2, 'Long content makes the entire workspace scroll.')
  check(document.body.style.overflow === 'hidden', 'Background scrolling was not locked.')
  await change('pdf-section-search', 'Topic 59')
  check(document.querySelectorAll('[data-testid^="pdf-section-select-"]').length === 1, 'Section search did not narrow the outline.')
  await change('pdf-section-search', '')
  await change('pdf-section-jump', '59')
  check(select('pdf-section-heading').value === 'Topic 60', 'Jump did not select the requested section.')

  await click('pdf-organizer-auto')
  await until(() => document.querySelector('[data-testid="pdf-quest-preview"]'), 'Automatic preview did not open.')
  check(select('pdf-preview-origin').textContent.includes('Automatic organization'), 'Automatic interpretation is not identified.')
  check(document.querySelectorAll('[data-testid^="pdf-preview-theory-"]').length === 1, 'Preview mounted every theory section.')
  check(select('pdf-preview-jump').options.length === material.sections.length, 'Some sections are inaccessible.')
  await change('pdf-preview-jump', String(material.sections.length - 1))
  check(select(`pdf-preview-theory-${material.sections.length - 1}`).textContent.includes('numbers'), 'Last theory section did not render.')
  const footer = select('pdf-organizer-apply').getBoundingClientRect()
  check(footer.bottom <= bounds.bottom && footer.top >= bounds.top, 'Apply control is outside the visible workspace.')

  await click('pdf-preview-tab-mc')
  check(select('pdf-game-mc').textContent.includes(expected.mc_questions[0].question), 'Quiz does not use the generated content.')
  await click(`mc-option-${expected.mc_questions[0].correct}`)
  await click('mc-finish')
  await until(() => document.querySelector('[data-testid="pdf-game-result"]'), 'Quiz did not complete locally.')
  await click('pdf-game-restart')
  check(!select(`mc-option-${expected.mc_questions[0].correct}`).disabled, 'Quiz restart did not reset the answer.')

  await click('pdf-preview-tab-balloon')
  await until(() => select('balloon-canvas').width > 0, 'Balloon canvas did not receive a size.')
  await new Promise(resolve => requestAnimationFrame(resolve))
  const canvas = select('balloon-canvas')
  check(canvas.getBoundingClientRect().width > 150, 'Balloon game is compressed.')
  check(canvas.getContext('2d').getImageData(1, 1, 1, 1).data[3] > 0, 'Balloon game did not draw.')
  await click('pdf-game-restart')
  check(select('balloon-game').dataset.questionIndex === '0', 'Balloon restart did not reset.')

  await click('pdf-preview-tab-drag')
  for (const zone of expected.drag_problems[0].drop_zones) {
    await click(`drag-item-${zone.accepted}`)
    await click(`drop-zone-${zone.id}`)
  }
  await click('drag-check')
  await until(() => document.querySelector('[data-testid="pdf-game-result"]'), 'Matching did not complete locally.')
  await click('pdf-preview-tab-ordering')
  check(select('ordering-check'), 'Ordering controls did not render.')
  await click('pdf-preview-tab-code_fill')
  await change('code-fill-input-0', expected.code_fill_items[0].answers)
  await click('code-fill-check')
  await until(() => document.querySelector('[data-testid="pdf-game-result"]'), 'Code-fill did not complete locally.')
  await click('pdf-organizer-apply')
  check(JSON.stringify(applied) === JSON.stringify(expected), 'Applying changed the generated preview.')

  await click('pdf-view-source')
  check(select('pdf-source-text').textContent.length <= 6000, 'Source preview renders the whole document.')
  await click('pdf-source-next')
  check(select('pdf-source-text').textContent === sourceText.slice(6000, 12000), 'Source pagination lost content.')
  await click('pdf-organizer-minimize')
  await until(() => !dialog.open, 'Workspace did not close.')
  check(document.body.style.overflow !== 'hidden', 'Closing left background scrolling locked.')
  await click('pdf-organizer-open')
  await until(() => dialog.open, 'Workspace did not reopen.')
  check(select('pdf-source-jump').value === '1', 'Reopening lost the source position.')
  check(document.documentElement.scrollWidth <= innerWidth, 'Page overflows horizontally.')
  return { width: innerWidth, height: innerHeight, sections: material.sections.length }
}

run().then(result => fetch('/__pdf-result', { method: 'POST', body: JSON.stringify({ ok: true, ...result }) }))
  .catch(error => fetch('/__pdf-result', { method: 'POST', body: JSON.stringify({ ok: false, error: error.stack }) }))
