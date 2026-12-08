import { useEffect, useRef, useState, type JSX } from 'react'
import { defaultQF, errorMessage, type QFormTheory } from '@/admin/adminPanelModel'
import { validateQuestBuilderForm } from '@/admin/adminHelpers'
import { dissectQuestText, generateQuestDraftFromSections, type GeneratedQuestDraft } from '@/admin/questAutoGenerator'
import { extractLessonConcepts } from '@/admin/questPractice'
import { PdfQuestPreview } from './PdfQuestPreview'
import './PdfContentOrganizer.css'

export interface PdfContentImport {
  fileName: string
  sourceText: string
  title: string
  sections: QFormTheory[]
}

interface OrganizerSection {
  theory: QFormTheory
  included: boolean
}

interface PdfContentOrganizerProps {
  material: PdfContentImport
  onApply: (draft: GeneratedQuestDraft) => void
  onCancel: () => void
}

export const PdfContentOrganizer = ({ material, onApply, onCancel }: PdfContentOrganizerProps): JSX.Element => {
  const [title, setTitle] = useState(material.title)
  const [sections, setSections] = useState<OrganizerSection[]>(() => material.sections.map(theory => ({ theory, included: true })))
  const [selectedId, setSelectedId] = useState<string | null>(material.sections[0]?.id ?? null)
  const [preview, setPreview] = useState<{ draft: GeneratedQuestDraft; origin: 'reviewed' | 'automatic' } | null>(null)
  const [previewRevision, setPreviewRevision] = useState(0)
  const [view, setView] = useState<'organize' | 'preview' | 'source'>('organize')
  const [expanded, setExpanded] = useState(true)
  const [sectionSearch, setSectionSearch] = useState('')
  const [sourcePart, setSourcePart] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const contentRef = useRef<HTMLTextAreaElement>(null)
  const editorRef = useRef<HTMLElement>(null)
  const sourceRef = useRef<HTMLPreElement>(null)
  const selectedIndex = sections.findIndex(section => section.theory.id === selectedId)
  const selected = sections[selectedIndex]
  const previous = sections[selectedIndex - 1]
  const includedCount = sections.filter(section => section.included).length
  const concepts = selected ? extractLessonConcepts([selected.theory]) : []
  const filteredSections = sections.map((section, index) => ({ ...section, index })).filter(section =>
    section.theory.heading.toLowerCase().includes(sectionSearch.trim().toLowerCase()))
  const sourceParts = Array.from({ length: Math.ceil(material.sourceText.length / 6000) }, (_, index) => material.sourceText.slice(index * 6000, (index + 1) * 6000))

  useEffect(() => {
    if (!expanded) return
    const dialog = dialogRef.current
    if (!dialog) throw new Error('The PDF review workspace could not be opened.')
    const overflow = document.body.style.overflow
    dialog.showModal()
    document.body.style.overflow = 'hidden'
    return () => { dialog.close(); document.body.style.overflow = overflow }
  }, [expanded])

  const changeSections = (next: OrganizerSection[]): void => {
    setSections(next)
    setPreview(null)
    setError(null)
  }

  const editSection = (patch: Partial<QFormTheory>): void => {
    changeSections(sections.map(section => section.theory.id === selectedId
      ? { ...section, theory: { ...section.theory, ...patch } } : section))
  }

  const selectSection = (id: string): void => {
    setSelectedId(id)
    if (editorRef.current) editorRef.current.scrollTop = 0
  }

  const searchSections = (query: string): void => {
    setSectionSearch(query)
    const match = sections.find(section => section.theory.heading.toLowerCase().includes(query.trim().toLowerCase()))
    if (match) selectSection(match.theory.id)
  }

  const selectAdjacentSection = (index: number): void => {
    const section = sections[index]
    if (!section) throw new RangeError(`Cannot navigate to PDF section ${index + 1}: it is outside this lesson.`)
    setSectionSearch('')
    selectSection(section.theory.id)
  }

  const selectSourcePart = (index: number): void => {
    setSourcePart(index)
    if (sourceRef.current) sourceRef.current.scrollTop = 0
  }

  const moveSection = (destination: number): void => {
    if (!selected || destination < 0 || destination >= sections.length) throw new RangeError('Choose an adjacent position within the lesson outline.')
    const remaining = sections.filter(section => section.theory.id !== selectedId)
    changeSections([...remaining.slice(0, destination), selected, ...remaining.slice(destination)])
  }

  const splitSection = (): void => {
    if (!selected || !contentRef.current) throw new Error('Select a text section before splitting.')
    const offset = contentRef.current.selectionStart
    const before = selected.theory.body.slice(0, offset).trim()
    const after = selected.theory.body.slice(offset).trim()
    if (!before || !after) {
      setError('Place the text cursor between two parts of the content, then split the section.')
      return
    }
    const nextId = crypto.randomUUID()
    changeSections(sections.flatMap(section => section.theory.id === selectedId ? [
      { ...section, theory: { ...section.theory, body: before } },
      { ...section, theory: { ...section.theory, id: nextId, heading: `${section.theory.heading} (continued)`, body: after } },
    ] : [section]))
    selectSection(nextId)
  }

  const mergeSection = (): void => {
    if (!selected || !previous || selected.theory.code || previous.theory.code) throw new Error('Select adjacent text sections to merge.')
    changeSections(sections.filter(section => section.theory.id !== selectedId).map(section => section.theory.id === previous.theory.id ? {
      ...section,
      theory: { ...section.theory, body: `${section.theory.body}\n\n${selected.theory.body}` },
    } : section))
    setSectionSearch('')
    selectSection(previous.theory.id)
  }

  const buildPreview = (): void => {
    setPreview(null)
    setError(null)
    try {
      const draft = generateQuestDraftFromSections(title.trim(), sections.filter(section => section.included).map(section => section.theory))
      presentPreview(draft, 'reviewed')
    } catch (caught: unknown) {
      setError(errorMessage(caught))
    }
  }

  const presentPreview = (draft: GeneratedQuestDraft, origin: 'reviewed' | 'automatic'): void => {
    const validation = validateQuestBuilderForm({ ...defaultQF(), ...draft })
    if (!validation.ok) throw new Error(`Cannot preview this quest: ${validation.errors.join(' ')}`)
    setPreview({ draft, origin })
    setPreviewRevision(value => value + 1)
    setView('preview')
  }

  const buildAutomaticPreview = (): void => {
    setPreview(null)
    setError(null)
    try {
      const detected = dissectQuestText(material.sourceText, material.fileName)
      presentPreview(generateQuestDraftFromSections(detected.title, detected.sections), 'automatic')
    } catch (caught: unknown) {
      setError(errorMessage(caught))
    }
  }

  const editAutomaticOutline = (): void => {
    if (!preview) throw new Error('Generate the automatic preview before editing its outline.')
    setTitle(preview.draft.title)
    setSections(preview.draft.theory_sections.map(theory => ({ theory, included: true })))
    setSelectedId(preview.draft.theory_sections[0].id)
    setSectionSearch('')
    setPreview({ ...preview, origin: 'reviewed' })
    setView('organize')
  }

  return <>
    <section className="card mb-3" aria-label="Pending PDF import">
      <div className="card-body d-flex gap-3 align-items-center flex-wrap">
        <div><strong>{material.fileName}</strong><p className="mb-0">{includedCount} sections included · your PDF review is in progress</p></div>
        <button type="button" className="btn btn-primary ms-auto" data-testid="pdf-organizer-open" onClick={() => setExpanded(true)}>Open PDF workspace</button>
      </div>
    </section>
    <dialog ref={dialogRef} className="pdf-organizer" data-testid="pdf-content-organizer" aria-labelledby="pdf-organizer-title" onCancel={event => { event.preventDefault(); setExpanded(false) }}>
      <div className="pdf-organizer-shell">
        <header className="pdf-organizer-header">
          <div><h2 id="pdf-organizer-title">PDF content organizer</h2><p>{material.fileName} · {includedCount} of {sections.length} sections included</p></div>
          <button type="button" className="btn btn-outline-secondary" data-testid="pdf-organizer-minimize" onClick={() => setExpanded(false)}>Back to builder</button>
          <button type="button" className="btn btn-outline-danger" data-testid="pdf-organizer-cancel" onClick={onCancel}>Discard import</button>
        </header>
        <nav className="pdf-organizer-views" aria-label="PDF review workspace">
          <button type="button" className="btn btn-outline-secondary" data-testid="pdf-view-organize" aria-pressed={view === 'organize'} onClick={() => setView('organize')}>Organize sections</button>
          <button type="button" className="btn btn-outline-secondary" data-testid="pdf-view-preview" aria-pressed={view === 'preview'} disabled={!preview} onClick={() => setView('preview')}>Quest preview</button>
          <button type="button" className="btn btn-outline-secondary" data-testid="pdf-view-source" aria-pressed={view === 'source'} onClick={() => setView('source')}>Original extracted text</button>
        </nav>
        {error && <div role="alert" className="alert alert-danger pdf-organizer-message" data-testid="pdf-organizer-error">{error}</div>}
        <div className="pdf-organizer-content">
          {view === 'organize' && <div className="pdf-organizer-layout">
            <nav aria-label="Detected PDF sections" className="pdf-organizer-outline">
              <h3>Lesson outline</h3>
              <label className="form-label" htmlFor="pdf-section-search">Find a section</label>
              <input id="pdf-section-search" data-testid="pdf-section-search" type="search" className="form-control" value={sectionSearch} onChange={event => searchSections(event.target.value)} placeholder="Search headings" />
              <label className="form-label mt-2" htmlFor="pdf-section-jump">Jump to section</label>
              <select id="pdf-section-jump" data-testid="pdf-section-jump" className="form-select" value={selectedIndex} disabled={!filteredSections.length} onChange={event => selectSection(sections[Number(event.target.value)].theory.id)}>
                {!filteredSections.length && <option value={selectedIndex}>No matching sections</option>}
                {filteredSections.map(section => <option key={section.theory.id} value={section.index}>{section.index + 1}. {section.theory.heading}</option>)}
              </select>
              {!filteredSections.length && <p>No sections match your search.</p>}
              <ol>{filteredSections.map(section => <li key={section.theory.id}>
                <button type="button" className="btn btn-outline-secondary" data-testid={`pdf-section-select-${section.index}`} aria-current={selectedId === section.theory.id ? 'step' : undefined} onClick={() => selectSection(section.theory.id)}>
                  <span>{section.index + 1}. {section.theory.heading}</span><small>{section.theory.type} · {section.included ? 'Included' : 'Excluded'}</small>
                </button>
              </li>)}</ol>
            </nav>
            {selected && <section className="pdf-organizer-editor" ref={editorRef} aria-label="Selected section editor">
              <div className="pdf-editor-navigation">
                <button type="button" className="btn btn-outline-secondary" data-testid="pdf-section-previous" disabled={selectedIndex === 0} onClick={() => selectAdjacentSection(selectedIndex - 1)}>← Previous section</button>
                <span>Section {selectedIndex + 1} of {sections.length}</span>
                <button type="button" className="btn btn-outline-secondary" data-testid="pdf-section-next" disabled={selectedIndex === sections.length - 1} onClick={() => selectAdjacentSection(selectedIndex + 1)}>Next section →</button>
              </div>
              <div className="pdf-editor-fields">
                <label className="form-label" htmlFor="pdf-organizer-quest-title">Quest title
                  <input id="pdf-organizer-quest-title" data-testid="pdf-organizer-quest-title" className="form-control" value={title} onChange={event => { setTitle(event.target.value); setPreview(null); setError(null) }} />
                </label>
                <label className="form-label" htmlFor="pdf-section-heading">Section heading
                  <input id="pdf-section-heading" data-testid="pdf-section-heading" className="form-control" value={selected.theory.heading} onChange={event => editSection({ heading: event.target.value })} />
                </label>
                <label className="form-label" htmlFor="pdf-section-type">Section type
                  <select id="pdf-section-type" data-testid="pdf-section-type" className="form-select" value={selected.theory.type} onChange={event => {
                    const type = event.target.value
                    const content = selected.theory.code || selected.theory.body
                    editSection({ type, body: type === 'code' ? '' : content, code: type === 'code' ? content : '' })
                  }}>
                    <option value="default">Theory</option><option value="tip">Tip</option><option value="summary">Summary</option><option value="code">C++ example</option>
                  </select>
                </label>
              </div>
              <label className="form-check">
                <input type="checkbox" className="form-check-input" data-testid="pdf-section-include" checked={selected.included} onChange={event => changeSections(sections.map(section => section.theory.id === selectedId ? { ...section, included: event.target.checked } : section))} />
                <span className="form-check-label">Include in theory and activity generation</span>
              </label>
              <label className="form-label" htmlFor="pdf-section-content">{selected.theory.type === 'code' ? 'C++ code' : 'Section text'}</label>
              <textarea id="pdf-section-content" data-testid="pdf-section-content" ref={contentRef} className="form-control pdf-section-text" rows={14} value={selected.theory.type === 'code' ? selected.theory.code : selected.theory.body} onChange={event => editSection(selected.theory.type === 'code' ? { code: event.target.value } : { body: event.target.value })} />
              <div className="pdf-editor-actions">
                <button type="button" className="btn btn-outline-secondary" data-testid="pdf-section-up" disabled={selectedIndex === 0} onClick={() => moveSection(selectedIndex - 1)}>Move up</button>
                <button type="button" className="btn btn-outline-secondary" data-testid="pdf-section-down" disabled={selectedIndex === sections.length - 1} onClick={() => moveSection(selectedIndex + 1)}>Move down</button>
                <button type="button" className="btn btn-outline-secondary" data-testid="pdf-section-merge" disabled={!previous || !!selected.theory.code || !!previous.theory.code || selected.included !== previous.included} onClick={mergeSection}>Merge with previous</button>
                <button type="button" className="btn btn-outline-secondary" data-testid="pdf-section-split" disabled={selected.theory.type === 'code'} onClick={splitSection}>Split at text cursor</button>
              </div>
              <details className="pdf-review-details"><summary data-testid="pdf-section-evidence">How this section was understood · {concepts.length} definitions</summary>
                <p>Definitions feed questions and matching games. Numbered lists feed ordering puzzles. C++ examples feed code exercises. Detection uses text patterns; check coverage and answers against the PDF.</p>
                <ul>{concepts.map(concept => <li key={`${concept.term}:${concept.sentence}`}>{concept.sentence}</li>)}</ul>
                <p>Splits create a new section after the cursor. Merges keep the previous heading and section type.</p>
              </details>
              {!selected.included && <p className="text-warning">This section is excluded from both theory and mini-games.</p>}
            </section>}
          </div>}
          {view === 'preview' && expanded && preview && <div className="pdf-organizer-preview-pane">
            <div className="pdf-preview-origin" data-testid="pdf-preview-origin">
              <div><strong>{preview.origin === 'automatic' ? 'Automatic organization from the original PDF' : 'Preview of your reviewed sections'}</strong>
                <p>{preview.origin === 'automatic' ? 'Detected headings set section boundaries; definitions, numbered steps, and C++ examples feed activities. Your manual edits are kept separately. Applying uses this automatic outline.' : 'Applying uses exactly the sections and mini-games shown here.'}</p>
              </div>
              {preview.origin === 'automatic' && <button type="button" className="btn btn-outline-primary" data-testid="pdf-edit-automatic" onClick={editAutomaticOutline}>Edit this automatic outline</button>}
            </div>
            <PdfQuestPreview key={previewRevision} draft={preview.draft} />
          </div>}
          {view === 'source' && <section className="pdf-source-pane" aria-label="Original extracted PDF text">
            <div className="pdf-preview-pagination">
              <button type="button" className="btn btn-outline-secondary" data-testid="pdf-source-previous" disabled={sourcePart === 0} onClick={() => selectSourcePart(sourcePart - 1)}>← Previous</button>
              <label htmlFor="pdf-source-jump">Extracted text part</label>
              <select id="pdf-source-jump" data-testid="pdf-source-jump" className="form-select" value={sourcePart} onChange={event => selectSourcePart(Number(event.target.value))}>{sourceParts.map((_, index) => <option key={index} value={index}>{index + 1} of {sourceParts.length}</option>)}</select>
              <button type="button" className="btn btn-outline-secondary" data-testid="pdf-source-next" disabled={sourcePart === sourceParts.length - 1} onClick={() => selectSourcePart(sourcePart + 1)}>Next →</button>
            </div>
            <p>Original text in parts of up to 6,000 characters. These parts are for navigation and do not represent PDF pages.</p>
            <pre data-testid="pdf-source-text" ref={sourceRef}>{sourceParts[sourcePart]}</pre>
          </section>}
        </div>
        <footer className="pdf-organizer-footer">
          <span role="status">{preview ? `${preview.draft.theory_sections.length} sections ready · ${preview.origin === 'automatic' ? 'automatic' : 'reviewed'} preview` : 'Preview required after edits.'}</span>
          <button type="button" className="btn btn-outline-primary" data-testid="pdf-organizer-auto" onClick={buildAutomaticPreview}>Auto-organize &amp; preview</button>
          <button type="button" className="btn btn-primary" data-testid="pdf-organizer-preview" onClick={buildPreview}>Preview my edits</button>
          <button type="button" className="btn btn-success" data-testid="pdf-organizer-apply" disabled={!preview} onClick={() => {
            try {
              if (!preview) throw new Error('Preview the organized content before applying it to the quest.')
              onApply(preview.draft)
            } catch (caught: unknown) {
              setError(errorMessage(caught))
            }
          }}>Apply preview</button>
        </footer>
      </div>
    </dialog>
  </>
}
