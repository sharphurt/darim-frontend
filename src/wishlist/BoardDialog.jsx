import { GiftVariants, VariantDetails } from './GiftVariants.jsx'
import { useEffect, useRef, useState } from 'react'
import { CompanyFields, GiftEditorFields } from './GiftEditorFields.jsx'
import { GiftActions, GiftBackContent, OwnerGiftActions } from './GiftCard.jsx'
import { SplitDetails, SplitFields } from './GiftSplit.jsx'
import { artworkCategoryNames } from './cardArtwork.js'
import { OhmywishesSettings } from './OhmywishesSettings.jsx'
import { DialogClose } from './DialogClose.jsx'
import { GiftDraftDialog } from './GiftDraftDialog.jsx'
import { UnlimitedBookingList, UnlimitedBookingTitle, UnlimitedGiftMark } from './UnlimitedBooking.jsx'

const actionLabels = {
  'create-company': 'Создать компанию',
  'join-company': 'Вступить по приглашению',
  'manage-companies': 'Управление компаниями',
  'delete-company': 'Удалить компанию?',
  'invite-company': 'Пригласить участника',
  'invite-result': 'Ссылка для приглашения',
  'card-artwork': 'Фоны и узоры',
  reserve: 'Забронировать подарок',
  'name-booking': 'Что вы хотите подарить?',
  'mark-delivered': 'Отметить подаренным',
  split: 'Дарить вместе',
  'split-details': 'Участники распила',
  cancel: 'Снять бронь',
  leave: 'Выйти из распила',
  'close-split': 'Завершить сбор участников',
  transfer: 'Передать координацию',
  buy: 'Отметить купленным',
  archive: 'Желание исполнено?',
  'delete-gift': 'Удалить желание?',
}

function CardArtworkFields({ catalog, pending, uploaded, onRemove }) {
  const [category, setCategory] = useState('dark')
  const images = catalog.filter(image => image.category === category)
  return <>
    <label>Тип изображения
      <select name="category" value={category} onChange={event => setCategory(event.target.value)} disabled={pending}>
        {Object.entries(artworkCategoryNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
    <label>Файл PNG
      <input key={uploaded} name="artwork" type="file" accept="image/png,.png" required disabled={pending}
        aria-describedby="card-artwork-format" />
    </label>
    <p id="card-artwork-format" className="gift-editor__hint">До 5 МБ. Рекомендуемый размер — 640 × 900 пикселей.</p>
    {images.length > 0 && <ul className="card-artwork-list" aria-label="Изображения этой категории">
      {images.map((image, index) => <li key={image.id}>
        <img src={image.src} width="64" height="90" alt="" loading="lazy" />
        <button type="button" className="gift-action" disabled={pending}
          aria-label={`Удалить изображение ${index + 1}`} onClick={() => onRemove(image.id)}>Удалить</button>
      </li>)}
    </ul>}
  </>
}

export function BoardDialog(props) {
  if (props.dialog.kind === 'create') return <GiftDraftDialog api={props.ohmywishesApi} companies={props.companies}
    company={props.company} onClose={props.onClose} onPublished={props.onPublished} />
  return <StandardBoardDialog {...props} />
}

function StandardBoardDialog({ dialog, me, company, companies, managedCompanies, onCompanyAction, pending, error, onClose, onSubmit, onLogout, onGiftAction, onCardAction, canSplit, artworkCatalog, onRemoveArtwork, ohmywishesApi, importCompany, onGiftsChanged, manageUnlimitedBooking }) {
  const ref = useRef(null)
  const { kind, gift, link, managedCompany } = dialog
  const unlimitedReserve = kind === 'reserve' && gift.unlimited
  const bookingGiftId = unlimitedReserve ? gift.id : null
  const companyId = importCompany?.id
  const [bookingLoad, setBookingLoad] = useState(null)
  const [bookingRetry, setBookingRetry] = useState(0)

  useEffect(() => {
    if (!bookingGiftId || !companyId) return
    const controller = new AbortController()
    const { signal } = controller
    ohmywishesApi.gifts('board', companyId, signal).then(gifts => {
      if (!signal.aborted) setBookingLoad({ gift: gifts.find(item => item.id === bookingGiftId) })
    }).catch(() => {
      if (!signal.aborted) setBookingLoad({ failed: true })
    })
    return () => controller.abort()
  }, [bookingGiftId, companyId, ohmywishesApi, bookingRetry])

  useEffect(() => {
    const element = ref.current
    element.showModal()
    return () => element.close()
  }, [])

  const edit = kind === 'edit'
  const visibilityOnly = kind === 'edit' && gift.fromOhmywishes
  const giftDetails = kind === 'gift-details'
  const bookingDetails = giftDetails && manageUnlimitedBooking && gift.ownUnlimitedBooking && !gift.archived
  const own = gift?.owner.id === me.user.id
  const splitDetails = kind === 'split-details'
  const editArtwork = kind === 'card-artwork'
  const manageCompanies = kind === 'manage-companies'
  const choosingVariant = kind === 'reserve' || kind === 'split'
  const unavailable = choosingVariant && (gift.participation?.mode !== 'free' ||
    (unlimitedReserve && bookingLoad && !bookingLoad.failed && bookingLoad.gift?.participation?.mode !== 'free'))
  const waitingForBookings = unlimitedReserve && !bookingLoad?.gift
  const variantConfirmation = choosingVariant && gift.variants?.length > 0
  const confirmedVariant = variantConfirmation && gift.variantsVersion === dialog.initialVariantsVersion
    ? gift.variants.find(item => item.id === dialog.initialVariantId) : null
  const splitCancel = kind === 'cancel' && gift?.participation?.mode === 'split'
  const title = edit ? 'Редактировать желание'
    : kind === 'profile' ? 'Мой профиль' : splitCancel ? 'Выйти из распила' : actionLabels[kind]
  const confirm = variantConfirmation ? kind === 'split' ? 'Распилить этот вариант' : 'Подарить этот вариант'
    : kind === 'split' ? 'Распилить и занять долю'
    : kind === 'archive' ? 'Исполнено'
    : kind === 'delete-gift' ? 'Удалить'
    : kind === 'delete-company' ? 'Удалить компанию'
    : kind === 'invite-company' ? 'Создать ссылку'
    : kind === 'mark-delivered' ? 'Отметить подаренным'
    : unlimitedReserve ? 'Забронировать'
    : editArtwork ? 'Загрузить'
    : edit || kind === 'profile' || kind === 'name-booking' ? 'Сохранить' : 'Подтвердить'
  const state = gift?.participation
  const canManageSplit = splitDetails && gift && !gift.archived && !state.bought
  const dialogStyle = edit && !visibilityOnly ? ' board-dialog--gift' : editArtwork ? ' board-dialog--artwork'
    : kind === 'archive' ? ' board-dialog--archive'
    : kind === 'delete-gift' ? ' board-dialog--delete-gift'
    : kind === 'transfer' ? ' board-dialog--transfer'
    : splitDetails ? ' board-dialog--split board-dialog--split-details'
    : kind === 'split' ? ' board-dialog--split'
    : bookingDetails ? ' board-dialog--gift-details board-dialog--booking-details'
    : giftDetails ? ' board-dialog--gift-details' : ''

  return (
    <dialog ref={ref} className={`board-dialog${dialogStyle}`}
      aria-labelledby="dialog-title" onClick={event => {
      if (giftDetails && !pending && event.target === event.currentTarget) onClose()
    }} onCancel={event => {
      event.preventDefault()
      if (!pending) onClose()
    }}>
      {giftDetails ? (
        <section className="gift-details__panel">
          <div className="gift-details__content" tabIndex={0}>
            <GiftBackContent gift={gift} own={own} canSplit={canSplit} pending={pending} onAction={onCardAction} modal bookingDetails={bookingDetails} />
            {error && <p className="board-error" role="alert">{error}</p>}
          </div>
          <footer>
            {own ? <div className="gift-card__actions">
              <OwnerGiftActions gift={gift} pending={pending} onAction={onCardAction} />
            </div> : bookingDetails ? <>
              {!gift.ownUnlimitedBooking.delivered && <button type="button" className="gift-action gift-action--primary"
                disabled={pending} onClick={() => onGiftAction('mark-delivered', gift)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
                  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4 12 5 5L20 6" /></svg>
                Отметить подаренным
              </button>}
              <div className="booking-details__secondary">
                <button type="button" className="gift-action" disabled={pending} onClick={() => onGiftAction('name-booking', gift)}>
                  {gift.ownUnlimitedBooking.title ? 'Изменить название' : 'Указать, что дарю'}
                </button>
                <GiftActions gift={gift} canSplit={canSplit} pending={pending} onAction={onCardAction} quietCancel />
              </div>
            </> : <GiftActions gift={gift} canSplit={canSplit} pending={pending} onAction={onCardAction} />}
          </footer>
        </section>
      ) : <div className="board-dialog__body"><form onSubmit={event => {
        event.preventDefault()
        if (event.currentTarget.querySelector('[data-deck-busy="true"]')) return
        if (!pending && !link && !splitDetails && !manageCompanies && !unavailable && !waitingForBookings) onSubmit(new FormData(event.currentTarget))
      }}>
        <h2 id="dialog-title">{title}</h2>
        {visibilityOnly && <>
          <p>{gift.details.title}</p>
          <CompanyFields gift={gift} companies={companies} />
        </>}
        {edit && !visibilityOnly && <GiftEditorFields gift={gift} company={company} companies={companies} pending={pending} />}
        {editArtwork && <CardArtworkFields catalog={artworkCatalog} pending={pending}
          uploaded={dialog.uploaded} onRemove={onRemoveArtwork} />}
        {editArtwork && dialog.artworkStatus && !pending && !error && <p role="status">{dialog.artworkStatus}</p>}
        {kind === 'create-company' && <label>Название компании<input name="name" required maxLength="100" /></label>}
        {manageCompanies && <ul className="company-management-list">
          {managedCompanies.map(item => <li key={item.id}>
            <h3>{item.name}</h3>
            <div>
              <button type="button" className="gift-action gift-action--primary" disabled={pending}
                onClick={() => onCompanyAction('invite-company', item)}>Создать приглашение</button>
              <button type="button" className="gift-action" disabled={pending}
                onClick={() => onCompanyAction('delete-company', item)}>Удалить</button>
            </div>
          </li>)}
        </ul>}
        {managedCompany && <p>{managedCompany.name}</p>}
        {kind === 'delete-company' && <p>Доска компании и её ссылки станут недоступны всем участникам. Личные желания и существующие бронирования сохранятся.</p>}
        {kind === 'join-company' && <label>Ссылка или код приглашения
          <input name="token" defaultValue={dialog.token} autoComplete="off" required />
        </label>}
        {kind === 'invite-company' && <label>Сколько человек могут вступить
          <select name="inviteLimit" defaultValue="1"><option value="1">Один человек</option><option value="5">До пяти человек</option><option value="unlimited">Без ограничения</option></select>
          Новая ссылка заменит предыдущее приглашение.
        </label>}
        {link && <label>Ссылка для приглашения<input value={link} readOnly onFocus={event => event.currentTarget.select()} /></label>}
        {kind === 'profile' && <>
          <label>Имя<input name="name" required defaultValue={me.user.name} /></label>
          <label>Контакт для участников распила<input name="contact" defaultValue={me.user.contact} /></label>
        </>}
        {!edit && !splitDetails && kind !== 'split' && gift && <p>{gift.details.title}<UnlimitedGiftMark gift={gift} /></p>}
        {unlimitedReserve && !unavailable && <>
          {bookingLoad?.gift && <UnlimitedBookingList gift={bookingLoad.gift} />}
          {bookingLoad?.failed && <>
            <p role="alert">Не удалось загрузить брони.</p>
            <button type="button" className="gift-action" onClick={() => {
              setBookingLoad(null)
              setBookingRetry(value => value + 1)
            }}>Повторить попытку</button>
          </>}
          {!bookingLoad && <p role="status">Загружаем брони…</p>}
          <UnlimitedBookingTitle pending={pending} />
        </>}
        {kind === 'name-booking' && <UnlimitedBookingTitle title={gift.ownUnlimitedBooking?.title} pending={pending} />}
        {kind === 'mark-delivered' && gift.ownUnlimitedBooking?.title && <p>{gift.ownUnlimitedBooking.title}</p>}
        {kind === 'archive' && <p>Карточка переместится в архив. Все бронирования с неё снимутся.</p>}
        {kind === 'delete-gift' && <p>Восстановить желание будет нельзя. Брони и сборы будут удалены, а их участники получат уведомление.</p>}
        {kind === 'split' && <SplitFields gift={gift} maxSlots={(company?.members.length ?? 0) - 1} />}
        {variantConfirmation && !unavailable && (confirmedVariant ? <>
          <input type="hidden" name="variantId" value={confirmedVariant.id} />
          <input type="hidden" name="variantsVersion" value={gift.variantsVersion} />
          <VariantDetails variant={confirmedVariant} />
        </> : <GiftVariants key={gift.variantsVersion} gift={gift} choose pending={pending} />)}
        {unavailable && !error && <p role="status">Желание больше недоступно для бронирования.</p>}
        {(kind === 'leave' || splitCancel) && <p>Остальные участники сохранят свои доли. Если вы координатор, роль перейдёт первому вступившему из оставшихся. При выходе последнего участника бронь снимется.</p>}
        {kind === 'close-split' && <p>Новые участники больше не смогут вступить. Доли будут рассчитаны на {state.taken} человек. Если кто-то выйдет до покупки, сбор откроется снова.</p>}
        {kind === 'transfer' && <label>Новый координатор<select name="userId" required>
          {state.participants.filter(person => person.id !== me.user.id).map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
        </select></label>}
        {splitDetails && (gift ? <SplitDetails gift={gift} /> : <p>Этот распил больше недоступен.</p>)}
        {error && <p className="board-error" role="alert">{error}</p>}
        <footer>
          {splitDetails ? <>
            {canManageSplit && <button type="button" className="gift-action" disabled={pending}
              onClick={() => onGiftAction('leave', gift)}>
              Выйти из распила
            </button>}
            {canManageSplit && state.isCoordinator && state.taken >= 2 && <button type="button" className="gift-action" disabled={pending}
              onClick={() => onGiftAction('transfer', gift)}>Передать координацию</button>}
            {canManageSplit && state.isCoordinator && state.open && state.taken >= 2 && <button type="button" className="gift-action gift-action--primary" disabled={pending}
              onClick={() => onGiftAction('close-split', gift)}>Завершить сбор</button>}
            {canManageSplit && state.isCoordinator && !state.open && state.taken >= 2 && <button type="button"
              className="gift-action gift-action--primary" disabled={pending} onClick={() => onGiftAction('buy', gift)}>
              Отметить купленным
            </button>}
          </> : link || manageCompanies ? <button type="button" className="gift-action gift-action--primary board-dialog__dismiss"
            onClick={onClose}>{link ? 'Готово' : 'Закрыть'}</button> : <>
            {kind !== 'split' && kind !== 'profile' && <button type="button" className="gift-action board-dialog__dismiss" disabled={pending}
              onClick={onClose}>{editArtwork ? 'Закрыть' : 'Отмена'}</button>}
            <button type="submit" className="gift-action gift-action--primary" disabled={pending || unavailable || waitingForBookings}>
              {pending ? (kind === 'delete-gift' ? 'Удаляем…' : 'Сохраняем…') : confirm}
            </button>
          </>}
        </footer>
      </form>
      {kind === 'profile' && <>
        <OhmywishesSettings api={ohmywishesApi} company={importCompany}
          outcome={dialog.outcome} profilePending={pending} onGiftsChanged={onGiftsChanged} />
        <footer className="board-dialog__profile-footer">
          <button type="button" className="gift-action board-dialog__logout" disabled={pending} onClick={onLogout}>Выйти</button>
        </footer>
      </>}
      </div>}
      {kind !== 'transfer' && <DialogClose disabled={pending} onClose={onClose} />}
    </dialog>
  )
}
