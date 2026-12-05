import { unlimitedBookingCount } from './giftPresentation.js'

export function UnlimitedGiftMark({ gift }) {
  return gift.unlimited && (
    <span className="unlimited-gift-mark" role="img" aria-label="Бесконечное желание" title="Бесконечное желание">∞</span>
  )
}

export function UnlimitedBookingCount({ gift }) {
  const label = unlimitedBookingCount(gift)
  return label && <p className="unlimited-booking-count">{label}</p>
}

export function UnlimitedBookingTitle({ title, pending }) {
  return <>
    <label>Что вы хотите подарить?
      <input name="bookingTitle" defaultValue={title ?? ''} maxLength={160} disabled={pending}
        aria-describedby="booking-title-hint" />
    </label>
    <p id="booking-title-hint" className="gift-editor__hint">Необязательно. Название увидят другие дарители.</p>
  </>
}

export function UnlimitedBookingList({ gift }) {
  const named = gift.unlimitedBookings?.named
  return <>
    <UnlimitedBookingCount gift={gift} />
    {named?.length > 0 && <section aria-labelledby="booking-list-title">
      <h3 id="booking-list-title">Уже выбрали</h3>
      <ul className="unlimited-booking-list">
        {named.map(({ title, delivered }, index) => (
          <li key={index}>{title} <span>· {delivered ? 'Подарено' : 'Забронировано'}</span></li>
        ))}
      </ul>
    </section>}
  </>
}
