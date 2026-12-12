import { DialogShell } from './DialogShell.jsx'
import { useEffect, useRef, useState } from 'react'
import { DialogClose } from './DialogClose.jsx'
import { GiftEditorFields } from './GiftEditorFields.jsx'
import { readDraftFields } from './draftFields.js'
import { useMiniApp } from './useMiniApp.js'
import { usePrivateImage } from '../api/usePrivateImage.js'
import './gift-drafts.css'

const narrowLayout = '(width < 1152px)'
const date = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' })
const time = new Intl.DateTimeFormat('ru', { timeStyle: 'short' })

function updatedLabel(value) {
  const updated = new Date(value)
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  if (updated.toDateString() === today.toDateString()) return `Сегодня, ${time.format(updated)}`
  if (updated.toDateString() === yesterday.toDateString()) return `Вчера, ${time.format(updated)}`
  return date.format(updated)
}

function draftTitle(draft) {
  return draft.title?.trim() || 'Без названия'
}

function DraftPreview({ url }) {
  const src = usePrivateImage(url)
  const [failedSource, setFailedSource] = useState(null)
  return <span className="gift-drafts-list__preview" aria-hidden="true">
    {src && src !== failedSource
      ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailedSource(src)} />
      : <span className="gift-drafts-list__placeholder" />}
  </span>
}

function editorSession(draft) {
  return { draft, id: draft?.id ?? crypto.randomUUID(), dirty: false, photo: null, removed: false, attempt: null }
}

export function GiftDraftDialog({ api, companies, company, onClose, onPublished }) {
  const form = useRef(null)
  const listToggle = useRef(null)
  const returnToForm = useRef(null)
  const timer = useRef(null)
  const inFlight = useRef(null)
  const session = useRef(null)
  const locked = useRef(false)
  const loadRequest = useRef(null)
  const listRevision = useRef(0)
  const [editor, setEditor] = useState({ key: 0, draft: null })
  const [active, setActive] = useState(null)
  const [photoUrl, setPhotoUrl] = useState(null)
  const [drafts, setDrafts] = useState(null)
  const [listError, setListError] = useState('')
  const [status, setStatus] = useState('')
  const [failure, setFailure] = useState(null)
  const [pendingAction, setPendingAction] = useState(null)
  const [warning, setWarning] = useState(null)
  const pending = pendingAction !== null
  const [showList, setShowList] = useState(false)
  const [narrow, setNarrow] = useState(() => matchMedia(narrowLayout).matches)
  const [deleteError, setDeleteError] = useState('')
  const listVisible = !narrow || showList

  function loadList() {
    loadRequest.current?.abort()
    const controller = new AbortController()
    const revision = listRevision.current
    loadRequest.current = controller
    setListError('')
    api.drafts(controller.signal).then(items => {
      if (controller.signal.aborted) return
      if (revision === listRevision.current) setDrafts(items)
      else loadList()
    }).catch(error => {
      if (!controller.signal.aborted) setListError(error.message)
    })
  }

  useEffect(() => {
    const media = matchMedia(narrowLayout)
    const onResize = event => setNarrow(event.matches)
    media.addEventListener('change', onResize)
    return () => {
      media.removeEventListener('change', onResize)
      clearTimeout(timer.current)
      loadRequest.current?.abort()
    }
  }, [])

  useEffect(() => {
    loadList()
    // Refresh after the authenticated client changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api])

  useEffect(() => {
    if (narrow && showList) returnToForm.current?.focus()
  }, [narrow, showList])

  function showEditor() {
    setShowList(false)
    if (narrow && showList) requestAnimationFrame(() => listToggle.current?.focus())
  }

  function setSaved(saved) {
    listRevision.current += 1
    setDrafts(items => items === null ? items : [
      saved, ...items.filter(item => item.id !== saved.id),
    ].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.id.localeCompare(b.id)))
  }

  async function savePending() {
    clearTimeout(timer.current)
    if (inFlight.current) return inFlight.current
    const current = session.current
    if (current?.conflict) return false
    if (!current?.dirty && !current?.attempt) return true

    async function write() {
      setStatus('Сохраняем…')
      setFailure(null)
      try {
        while (current.dirty || current.attempt) {
          if (!current.attempt) {
            const data = new FormData(form.current)
            const selected = form.current.elements.namedItem('photo').files[0]
            const photo = selected?.size && selected !== current.photo ? selected : null
            const removePhoto = !photo && data.has('removePhoto') && !current.removed && Boolean(current.draft?.photoUrl)
            current.attempt = { fields: readDraftFields(data), photo, removePhoto, mutationId: crypto.randomUUID() }
            current.dirty = false
          }
          const attempt = current.attempt
          const saved = await api.saveDraft(current.id, current.draft?.version, attempt.fields, attempt.mutationId,
            attempt.photo, attempt.removePhoto)
          current.draft = saved
          if (attempt.photo) {
            current.photo = attempt.photo
            current.removed = false
          }
          if (attempt.removePhoto) current.removed = true
          current.attempt = null
          setActive(saved.id)
          setPhotoUrl(saved.photoUrl)
          setSaved(saved)
        }
        setStatus('Черновик сохранён')
        return true
      } catch (error) {
        if ([400, 413, 422].includes(error.status)) {
          current.attempt = null
          current.dirty = true
        }
        current.conflict = error.status === 409
        setStatus('')
        setFailure({ message: error.message, conflict: current.conflict, kind: 'save' })
        return false
      }
    }

    inFlight.current = write()
    try {
      return await inFlight.current
    } finally {
      inFlight.current = null
    }
  }

  function scheduleSave() {
    clearTimeout(timer.current)
    timer.current = setTimeout(savePending, 800)
  }

  function change() {
    session.current ??= editorSession(null)
    session.current.dirty = true
    if (session.current.conflict) return
    setStatus('Ожидаем сохранения…')
    scheduleSave()
  }

  function openEditor(draft = null) {
    session.current = draft ? editorSession(draft) : null
    setEditor(previous => ({ key: previous.key + 1, draft }))
    setActive(draft?.id ?? null)
    setPhotoUrl(draft?.photoUrl ?? null)
    setStatus(draft ? 'Черновик сохранён' : '')
    setFailure(null)
    showEditor()
  }

  async function withLock(action, kind = 'write') {
    if (locked.current) return
    locked.current = true
    setPendingAction(kind)
    try {
      await action()
    } catch (error) {
      setFailure({ message: error.message })
      showEditor()
    } finally {
      locked.current = false
      setPendingAction(null)
    }
  }

  function askBeforeDiscard(message, label) {
    return new Promise(resolve => setWarning({ message, label, resolve }))
  }

  function answer(confirmed) {
    warning.resolve(confirmed)
    setWarning(null)
    requestAnimationFrame(() => form.current?.querySelector('[name="title"]')?.focus())
  }

  async function continueWith(action) {
    if (await savePending()) {
      await action()
      return
    }
    showEditor()
    if (await askBeforeDiscard('Не удалось сохранить последние изменения. Если продолжить, они пропадут.', 'Продолжить без сохранения')) await action()
  }

  function selectDraft(id) {
    if (id === active) return showEditor()
    void withLock(() => continueWith(async () => openEditor(await api.draft(id))), 'switch')
  }

  function closeEditor() {
    void withLock(() => continueWith(onClose))
  }

  function back() {
    if (warning) return answer(false)
    if (narrow && showList) showEditor()
    else closeEditor()
  }

  useMiniApp(true, back)

  function publish(event) {
    event.preventDefault()
    void withLock(async () => {
      if (!await savePending()) return
      const current = session.current
      if (!current?.draft) return
      try {
        await api.publishDraft(current.id, current.draft.version)
      } catch (error) {
        current.conflict = error.status === 409
        setFailure({ message: error.message, conflict: current.conflict, kind: 'publish' })
        return
      }
      onPublished()
    })
  }

  function removeDraft(draft) {
    void withLock(async () => {
      setDeleteError('')
      if (draft.id === active) {
        clearTimeout(timer.current)
        if (inFlight.current) await inFlight.current
      }
      const version = draft.id === active ? session.current.draft.version : draft.version
      try {
        await api.deleteDraft(draft.id, version)
      } catch (error) {
        if (error.status === 409) loadList()
        if (error.status !== 404) {
          setDeleteError(error.message)
          const current = session.current
          if (draft.id === active && !current.conflict && (current.dirty || current.attempt)) scheduleSave()
          return
        }
      }
      listRevision.current += 1
      setDrafts(items => items?.filter(item => item.id !== draft.id) ?? null)
      if (draft.id === active) openEditor()
    })
  }

  function reloadDraft() {
    void withLock(async () => {
      if (!await askBeforeDiscard('Текущие правки заменятся сохранённой версией.', 'Загрузить версию')) return
      const id = session.current?.id
      if (!id) return
      openEditor(await api.draft(id))
      loadList()
    })
  }

  return (
    <DialogShell className={warning ? '' : 'gift-drafts-dialog'} onClose={back}
      labelledBy={warning ? 'discard-title' : 'gift-drafts-title'}>
      {warning && <div className="board-dialog__body">
        <div className="draft-warning">
          <h2 id="discard-title">Отменить правки?</h2>
          <p>{warning.message}</p>
          <div className="dialog-actions">
            <button type="button" autoFocus className="gift-action gift-action--primary" onClick={() => answer(false)}>Вернуться к форме</button>
            <button type="button" className="gift-action" onClick={() => answer(true)}>{warning.label}</button>
          </div>
        </div>
        <DialogClose onClose={() => answer(false)} />
      </div>}
      <div hidden={Boolean(warning)} className="gift-drafts-dialog__layout" data-show-list={narrow && showList}>
        <section className="gift-drafts-dialog__editor">
          <header className="gift-drafts-dialog__header">
            {narrow && showList && <button ref={returnToForm} type="button" className="gift-action" onClick={showEditor}>‹ К форме</button>}
            <h2 id="gift-drafts-title">{narrow && showList ? 'Черновики' : 'Загадать желание'}</h2>
            <DialogClose disabled={pending} onClose={closeEditor} />
          </header>
          {narrow && !showList && <button ref={listToggle} type="button" className="gift-action gift-drafts-dialog__toggle"
            onClick={() => setShowList(true)}>Черновики{drafts ? ` · ${drafts.length}` : ''}</button>}
          <form ref={form} hidden={narrow && showList} onChange={change} onSubmit={publish}>
            <div className="gift-drafts-dialog__fields" inert={pending}>
              <GiftEditorFields draftRevision={editor.key} companies={companies} company={company} onDraftChange={change}
                draftFields={editor.draft?.fields} draftPhoto={photoUrl} />
            </div>
            <footer className="gift-drafts-dialog__footer">
              <p className="gift-drafts-dialog__status" role="status">{status}</p>
              {failure && <div className="gift-drafts-dialog__error">
                <p role="alert">{failure.kind === 'save' ? 'Не удалось сохранить. ' : ''}{failure.message}</p>
                {failure.conflict && <button type="button" className="gift-action" onClick={reloadDraft}>Загрузить свежую версию</button>}
                {failure.kind === 'save' && !failure.conflict &&
                  <button type="button" className="gift-action" onClick={() => void savePending()}>Повторить</button>}
              </div>}
              <div className="gift-drafts-dialog__actions" data-switching={pendingAction === 'switch'}>
                <button type="button" className="gift-action" disabled={pending} onClick={closeEditor}>Закрыть</button>
                <button type="submit" className="gift-action gift-action--primary" disabled={pending}>Добавить желание</button>
              </div>
            </footer>
          </form>
        </section>
        <aside hidden={!listVisible} className="gift-drafts-list" aria-label="Сохранённые черновики">
          {!narrow && <h3>Черновики{drafts ? ` · ${drafts.length}` : ''}</h3>}
          {listError ? <div className="gift-drafts-list__message">
            <p role="alert">{listError}</p>
            <button className="gift-action" type="button" onClick={loadList}>Повторить загрузку</button>
          </div> : drafts === null ? <p className="gift-drafts-list__message" role="status">Загружаем черновики…</p>
            : !drafts.length ? <p className="gift-drafts-list__message">Черновиков пока нет</p>
              : <ul>{drafts.map(draft => <li key={draft.id} data-active={draft.id === active}>
                <button className="gift-drafts-list__row" type="button" disabled={pending} onClick={() => selectDraft(draft.id)}
                  aria-current={draft.id === active || undefined}>
                  <DraftPreview url={draft.photoUrl} />
                  <span className="gift-drafts-list__details">
                    <strong>{draftTitle(draft)}</strong>
                    <time dateTime={draft.updatedAt}>{updatedLabel(draft.updatedAt)}</time>
                  </span>
                </button>
                <button type="button" className="gift-action gift-drafts-list__delete" disabled={pending}
                  aria-label={`Удалить черновик «${draftTitle(draft)}»`} title="Удалить черновик"
                  onClick={() => removeDraft(draft)}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 10v7m4-7v7" />
                  </svg>
                </button>
              </li>)}</ul>}
          <button type="button" className="gift-action" disabled={pending}
            onClick={() => void withLock(() => continueWith(() => openEditor()), 'switch')}>+ Новое желание</button>
          {deleteError && <p className="gift-drafts-list__message" role="alert">Не удалось удалить черновик. {deleteError}</p>}
        </aside>
      </div>
    </DialogShell>
  )
}
