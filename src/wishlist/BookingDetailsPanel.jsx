import { useEffect, useRef, useState } from 'react'
import { GiftActions, GiftBackContent } from './GiftCard.jsx'

function BookingTitleEditor({ title, pending, onSave, onCancel }) {
  const input = useRef(null)
  useEffect(() => {
    input.current.focus()
    input.current.select()
  }, [])

  return <form className="booking-details__editor" onSubmit={event => {
    event.preventDefault()
    if (!pending) onSave(input.current.value.trim() || null)
  }} onKeyDown={event => {
    if (event.key === 'Escape' && !pending) {
      event.preventDefault()
      event.stopPropagation()
      onCancel()
    }
  }}>
    <label htmlFor="booking-title-edit">Ваша бронь</label>
    <input ref={input} id="booking-title-edit" defaultValue={title ?? ''} maxLength={160} readOnly={pending} />
    <div className="booking-details__editor-actions">
      <button type="submit" className="gift-action gift-action--primary" disabled={pending}>Сохранить</button>
      <button type="button" className="gift-action booking-details__quiet" disabled={pending} onClick={onCancel}>Отмена</button>
    </div>
  </form>
}

export function BookingDetailsPanel({ gift, pending, error, onAction }) {
  const [updated, setUpdated] = useState(null)
  const [editing, setEditing] = useState(false)
  const [cancelledTitle, setCancelledTitle] = useState(null)
  const editButton = useRef(null)
  const content = useRef(null)
  const returnFocus = useRef(null)
  const current = updated ?? gift
  const booking = current.ownUnlimitedBooking

  useEffect(() => {
    returnFocus.current?.current?.focus()
    returnFocus.current = null
  }, [updated, editing])

  function stopEditing() {
    returnFocus.current = editButton
    setEditing(false)
  }

  async function change(action, fields) {
    const result = await onAction(current, action, fields)
    if (!result) return
    if (action === 'name-booking') stopEditing()
    else returnFocus.current = content
    if (action === 'cancel') setCancelledTitle(booking.title)
    setUpdated(result)
  }

  const status = !booking ? 'Бронь снята' : booking.delivered ? 'Подарено' : 'Забронировано вами'
  const summary = booking && (editing || booking.title) && <div className="booking-details__summary">
    {editing ? <BookingTitleEditor title={booking.title} pending={pending}
      onSave={bookingTitle => change('name-booking', { bookingTitle })} onCancel={stopEditing} /> : <>
      <span>Ваша бронь</span>
      <p>{booking.title}</p>
    </>}
  </div>

  return <section className="gift-details__panel">
    <div className="gift-details__content" ref={content} tabIndex={0}>
      <GiftBackContent gift={current} modal bookingDetails={{ status, summary }} />
      {error && <p className="board-error" role="alert">{error}</p>}
    </div>
    {!editing && (!booking || booking.delivered) && <footer className="booking-details__result">
      <div>
        {booking && <strong>Подарок отмечен подаренным</strong>}
        <p>{booking ? 'Подарок больше не учитывается в активных бронях.'
          : 'Можно вернуть бронь с прежним названием.'}</p>
      </div>
      <button type="button" className="gift-action booking-details__quiet" disabled={pending}
        onClick={() => booking ? change('undo-delivery') : change('restore-booking', { bookingTitle: cancelledTitle })}>
        {booking ? 'Вернуть в забронированные' : 'Вернуть бронь'}
      </button>
      {booking && <button type="button" className="gift-action booking-details__quiet" ref={editButton}
        disabled={pending} onClick={() => setEditing(true)}>
        {booking.title ? 'Изменить название' : 'Указать, что дарю'}
      </button>}
    </footer>}
    {booking && !booking.delivered && !editing && <footer>
      <button type="button" className="gift-action gift-action--primary"
        disabled={pending} onClick={() => change('mark-delivered')}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4 12 5 5L20 6" /></svg>
        Отметить подаренным
      </button>
      <div className="booking-details__secondary">
        <button type="button" className="gift-action" ref={editButton} disabled={pending} onClick={() => setEditing(true)}>
          {booking.title ? 'Изменить название' : 'Указать, что дарю'}
        </button>
        <GiftActions gift={current} pending={pending} onAction={(_, action) => change(action)} quietCancel />
      </div>
    </footer>}
  </section>
}
