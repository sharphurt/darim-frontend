import { chromium } from '@playwright/test'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const input = process.argv[2] ?? 'test-results'
const output = process.argv[3] ?? path.join(input, 'sheets')
const dirs = (await readdir(input, { withFileTypes: true })).filter(entry => entry.isDirectory())
await mkdir(output, { recursive: true })
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  for (const project of ['mobile', 'desktop']) {
    const items = []
    for (const dir of dirs.filter(entry => entry.name.endsWith(`-${project}`)).sort((a, b) => a.name.localeCompare(b.name))) {
      const folder = path.join(input, dir.name)
      const files = await readdir(folder, { withFileTypes: true })
      for (const file of files.filter(entry => entry.isFile() && entry.name.endsWith('.png')).sort((a, b) => a.name.localeCompare(b.name))) {
        const data = await readFile(path.join(folder, file.name))
        items.push({ src: `data:image/png;base64,${data.toString('base64')}`, test: dir.name, file: file.name })
      }
    }
    for (let index = 0; index < items.length; index += 16) {
      const group = items.slice(index, index + 16)
      const uri = await page.evaluate(async ({ group, project }) => {
        const canvas = document.createElement('canvas')
        const cellWidth = 310
        const fontHeight = 13
        const ctx = canvas.getContext('2d')
        ctx.font = '11px sans-serif'
        function linesFor(text) {
          const lines = []
          let line = ''
          for (const letter of text) {
            if (ctx.measureText(line + letter).width > cellWidth - 8 && line) { lines.push(line); line = '' }
            line += letter
          }
          if (line) lines.push(line)
          return lines
        }
        const labels = group.map(item => [project, ...linesFor(item.test), ...linesFor(item.file)])
        const lines = Math.max(...labels.map(label => label.length))
        const cellHeight = 250 + lines * fontHeight + 8
        canvas.width = cellWidth * 4
        canvas.height = cellHeight * 4
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.font = '11px sans-serif'
        ctx.textBaseline = 'top'
        for (let i = 0; i < group.length; i++) {
          const image = new Image()
          image.src = group[i].src
          await image.decode()
          const x = (i % 4) * cellWidth
          const y = Math.floor(i / 4) * cellHeight
          const scale = Math.min(cellWidth / image.width, 250 / image.height)
          ctx.drawImage(image, x + (cellWidth - image.width * scale) / 2, y, image.width * scale, image.height * scale)
          ctx.fillStyle = '#222'
          labels[i].forEach((line, row) => ctx.fillText(line, x + 4, y + 252 + row * fontHeight))
        }
        return canvas.toDataURL('image/png')
      }, { group, project })
      const file = path.join(output, `${project}-${Math.floor(index / 16) + 1}.png`)
      await writeFile(file, Buffer.from(uri.split(',')[1], 'base64'))
    }
    console.log(`${project}: ${items.length} images`)
  }
} finally {
  await browser.close()
}
