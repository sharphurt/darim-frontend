export function readDraftFields(form) {
  const field = name => form.get(name) ?? ''
  const urls = form.getAll('variantUrls')
  const prices = form.getAll('variantPrices')
  const descriptions = form.getAll('variantDescriptions')
  return {
    title: field('title'),
    url: field('url'),
    price: field('price'),
    comment: field('comment'),
    companyIds: form.getAll('companyIds'),
    unlimited: form.has('unlimited'),
    variants: form.getAll('variantTitles').map((title, index) => ({
      title, url: urls[index], price: prices[index], description: descriptions[index],
    })),
  }
}
