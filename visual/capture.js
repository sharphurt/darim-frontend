import { writeFile } from 'node:fs/promises'

function safeName(name) {
  return String(name).replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '') || 'capture'
}

/** Save the viewport, or a viewport-clipped region around an element, with a little context. */
export async function shot(page, testInfo, name, locator) {
  // Font loading can change line wrapping, while short entrance transitions can
  // temporarily move or fade a dialog. Paused midpoint captures are excluded.
  await page.evaluate(async () => {
    await Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 400))])
  })
  const scope = locator?.first() ?? page.locator('body')
  if (await scope.count()) {
    await scope.evaluate(async element => {
      const running = element.getAnimations({ subtree: true }).filter(animation => {
        const duration = animation.effect?.getComputedTiming().endTime
        return (animation instanceof CSSTransition || animation instanceof CSSAnimation) &&
          animation.playState === 'running' && Number.isFinite(duration) && duration > 0 && duration <= 400
      })
      await Promise.race([
        Promise.allSettled(running.map(animation => animation.finished)),
        new Promise(resolve => setTimeout(resolve, 400)),
      ])
    })
  }
  const filename = `${safeName(name)}.png`
  const path = testInfo.outputPath(filename)
  let clip
  if (locator && await locator.count() && await locator.first().isVisible()) {
    const box = await locator.first().boundingBox()
    const viewport = page.viewportSize()
    if (box && viewport) {
      const margin = 24
      const left = Math.max(0, box.x - margin)
      const top = Math.max(0, box.y - margin)
      const right = Math.min(viewport.width, box.x + box.width + margin)
      const bottom = Math.min(viewport.height, box.y + box.height + margin)
      if (right > left && bottom > top) {
        clip = { x: left, y: top, width: right - left, height: bottom - top }
      }
    }
  }
  await page.screenshot({ path, ...(clip ? { clip } : {}), animations: 'allow' })
  await testInfo.attach(name, { path, contentType: 'image/png' })
  return path
}

/** Capture before, a deterministic midpoint, and the settled result of an interaction. */
export async function transition(page, testInfo, name, action, locator) {
  await shot(page, testInfo, `${name}-before`, locator)
  await action()
  if (locator) await locator.first().waitFor({ state: 'visible' })
  // Wait for the browser to create transitions after the interaction changes styles.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const scope = locator?.first() ?? page.locator('body')
  const animations = await scope.evaluateHandle(element => {
    const finite = element.getAnimations({ subtree: true }).filter(animation => {
      const end = animation.effect?.getComputedTiming().endTime
      return (animation instanceof CSSTransition || animation instanceof CSSAnimation) &&
        animation.playState === 'running' && Number.isFinite(end) && end > 0
    })
    const midpoint = Math.max(0, ...finite.map(animation => animation.effect.getComputedTiming().endTime)) / 2
    for (const animation of finite) {
      animation.pause()
      animation.currentTime = Math.min(midpoint, animation.effect.getComputedTiming().endTime)
    }
    return finite
  })
  try {
    const count = await animations.evaluate(items => items.length)
    if (!count) testInfo.annotations.push({ type: 'visual-capture', description: `${name}: no running finite CSS animations sampled` })
    await shot(page, testInfo, `${name}-middle`, locator)
  } finally {
    await animations.evaluate(items => {
      for (const animation of items) {
        if (animation.playState !== 'paused') continue
        const end = animation.effect.getComputedTiming().endTime
        if (animation.currentTime >= end) animation.finish()
        else animation.play()
      }
    })
    try {
      // Bound the wait even if the interaction starts another looping animation.
      await animations.evaluate(items => Promise.race([
        Promise.allSettled(items.map(animation => animation.finished)),
        new Promise(resolve => setTimeout(resolve, 1500)),
      ]))
    } finally {
      await animations.dispose()
    }
  }
  await shot(page, testInfo, `${name}-after`, locator)
  await captureOverflow(page, testInfo, name, locator)
}

/** Attach horizontal overflow findings for inspection, without treating intentional scrolling as a failure. */
async function captureOverflow(page, testInfo, name, locator) {
  const scope = locator?.first() ?? page.locator('body')
  const findings = await scope.evaluate(element => [element, ...element.querySelectorAll('*')]
    .filter(node => {
      const style = getComputedStyle(node)
      return node.clientWidth > 0 && node.scrollWidth > node.clientWidth + 2 &&
        !['auto', 'scroll'].includes(style.overflowX)
    })
    .slice(0, 25)
    .map(node => ({ tag: node.tagName.toLowerCase(), className: typeof node.className === 'string' ? node.className : '',
      width: node.clientWidth, scrollWidth: node.scrollWidth })))
  if (!findings.length) return
  const path = testInfo.outputPath(`${safeName(name)}-overflow.json`)
  await writeFile(path, JSON.stringify(findings, null, 2), 'utf8')
  await testInfo.attach(`${name}-overflow`, { path, contentType: 'application/json' })
}
