'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')

const repoRoot = path.resolve(__dirname, '..')
const rootPackage = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'),
)

function readJson(relativePath) {
  const fullPath = path.join(repoRoot, relativePath)
  assert.ok(fs.existsSync(fullPath), `Missing manifest: ${relativePath}`)
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'))
}

function collectMarkdownLinks(markdown) {
  const relative = []
  const repoCanonical = []
  const repoPrefix = /^https:\/\/github\.com\/lei9444\/dynwinrt-jsx\/(?:tree|blob)\/main\/([^#]+)/
  const pattern = /\[[^\]]+\]\(([^)]+)\)/g
  let match
  while ((match = pattern.exec(markdown)) !== null) {
    const target = match[1].trim()
    const repoMatch = repoPrefix.exec(target)
    if (repoMatch) {
      repoCanonical.push(repoMatch[1])
      continue
    }
    if (
      target.startsWith('http://') ||
      target.startsWith('https://') ||
      target.startsWith('#') ||
      target.startsWith('mailto:')
    ) {
      continue
    }
    relative.push(target.split('#')[0])
  }
  return { relative, repoCanonical }
}

function collectImportSymbols(markdown) {
  const found = []
  const pattern =
    /import\s+(type\s+)?\{([^}]+)\}\s*from\s*['"](dynwinrt-jsx(?:\/(?:host|native|diagnostics))?)['"]/g
  let match
  while ((match = pattern.exec(markdown)) !== null) {
    const isTypeImport = Boolean(match[1])
    const specifier = match[3]
    const parts = match[2]
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
    for (const part of parts) {
      const isTypeOnly = isTypeImport || /^type\s+/.test(part)
      const name = part.replace(/^type\s+/, '').split(/\s+as\s+/)[0].trim()
      found.push({ specifier, name, isTypeOnly })
    }
  }
  const requirePattern =
    /const\s*\{([^}]+)\}\s*=\s*require\(\s*['"](dynwinrt-jsx(?:\/(?:host|native|diagnostics))?)['"]\s*\)/g
  while ((match = requirePattern.exec(markdown)) !== null) {
    const specifier = match[2]
    const names = match[1]
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => part.split(':')[0].trim())
    for (const name of names) {
      found.push({ specifier, name, isTypeOnly: false })
    }
  }
  return found
}

function collectExportedTypeSymbols(dtsSource) {
  const exported = new Set()
  const exportBlockPattern = /export\s+(?:type\s+)?\{([^}]+)\}\s*from\s*['"][^'"]+['"]/g
  let match
  while ((match = exportBlockPattern.exec(dtsSource)) !== null) {
    for (const raw of match[1].split(',')) {
      const cleaned = raw.trim().replace(/^type\s+/, '')
      if (!cleaned) continue
      const aliasParts = cleaned.split(/\s+as\s+/)
      exported.add((aliasParts[1] ?? aliasParts[0]).trim())
    }
  }
  return exported
}

test('agent plugin and marketplace manifests stay synchronized and resolve valid skill paths', () => {
  const rootPlugin = readJson('plugin.json')
  const claudeMarketplace = readJson('.claude-plugin/marketplace.json')
  const codexMarketplace = readJson('.agents/plugins/marketplace.json')
  const pluginRoot = readJson('plugins/dynwinrt-jsx/plugin.json')
  const claudePlugin = readJson('plugins/dynwinrt-jsx/.claude-plugin/plugin.json')
  const codexPlugin = readJson('plugins/dynwinrt-jsx/.codex-plugin/plugin.json')

  for (const manifest of [
    rootPlugin,
    claudeMarketplace,
    pluginRoot,
    claudePlugin,
    codexPlugin,
  ]) {
    assert.equal(manifest.name, 'dynwinrt-jsx')
    assert.equal(manifest.version, rootPackage.version)
  }

  assert.equal(codexMarketplace.name, 'dynwinrt-jsx')
  assert.equal(claudeMarketplace.plugins.length, 1)
  assert.equal(codexMarketplace.plugins.length, 1)
  assert.equal(claudeMarketplace.plugins[0].name, 'dynwinrt-jsx')
  assert.equal(claudeMarketplace.plugins[0].version, rootPackage.version)
  assert.equal(codexMarketplace.plugins[0].name, 'dynwinrt-jsx')

  const claudeSource = path.resolve(repoRoot, claudeMarketplace.plugins[0].source)
  const codexSource = path.resolve(repoRoot, codexMarketplace.plugins[0].source.path)
  assert.equal(claudeSource, path.join(repoRoot, 'plugins', 'dynwinrt-jsx'))
  assert.equal(codexSource, path.join(repoRoot, 'plugins', 'dynwinrt-jsx'))

  const rootSkillsDir = path.resolve(repoRoot, rootPlugin.skills)
  const claudeSkillsDir = path.resolve(claudeSource, claudePlugin.skills)
  const codexSkillsDir = path.resolve(codexSource, codexPlugin.skills)
  assert.equal(rootSkillsDir, claudeSkillsDir)
  assert.equal(rootSkillsDir, codexSkillsDir)
  assert.ok(
    fs.existsSync(path.join(rootSkillsDir, 'dynwinrt-jsx', 'SKILL.md')),
    'Expected SKILL.md inside configured skills directory',
  )
})

test('agent skill markdown files have valid frontmatter, links, and exported API symbols', () => {
  const skillDir = path.join(
    repoRoot,
    'plugins',
    'dynwinrt-jsx',
    'skills',
    'dynwinrt-jsx',
  )
  const skillPath = path.join(skillDir, 'SKILL.md')
  const skillContent = fs.readFileSync(skillPath, 'utf8')

  const frontmatterMatch = skillContent.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  assert.ok(frontmatterMatch, 'SKILL.md must begin with YAML frontmatter')
  assert.match(frontmatterMatch[1], /^name:\s*dynwinrt-jsx\s*$/m)
  assert.match(frontmatterMatch[1], /^description:\s*.{20,}/m)

  const markdownFiles = [
    skillPath,
    path.join(repoRoot, 'plugins', 'dynwinrt-jsx', 'README.md'),
    path.join(repoRoot, 'llms.txt'),
    path.join(repoRoot, 'README.md'),
    path.join(repoRoot, '.github', 'skills', 'dynwinrt-jsx', 'SKILL.md'),
    ...fs
      .readdirSync(path.join(skillDir, 'references'))
      .filter((name) => name.endsWith('.md'))
      .map((name) => path.join(skillDir, 'references', name)),
  ]

  const entrypoints = {
    'dynwinrt-jsx': require('../dist/index.js'),
    'dynwinrt-jsx/host': require('../dist/host.js'),
    'dynwinrt-jsx/native': require('../dist/native.js'),
    'dynwinrt-jsx/diagnostics': require('../dist/diagnostics.js'),
  }
  const dtsExports = {
    'dynwinrt-jsx': collectExportedTypeSymbols(
      fs.readFileSync(path.join(repoRoot, 'dist', 'index.d.ts'), 'utf8'),
    ),
    'dynwinrt-jsx/host': collectExportedTypeSymbols(
      fs.readFileSync(path.join(repoRoot, 'dist', 'host.d.ts'), 'utf8'),
    ),
    'dynwinrt-jsx/native': collectExportedTypeSymbols(
      fs.readFileSync(path.join(repoRoot, 'dist', 'native.d.ts'), 'utf8'),
    ),
    'dynwinrt-jsx/diagnostics': collectExportedTypeSymbols(
      fs.readFileSync(path.join(repoRoot, 'dist', 'diagnostics.d.ts'), 'utf8'),
    ),
  }

  for (const filePath of markdownFiles) {
    const content = fs.readFileSync(filePath, 'utf8')
    const baseDir = path.dirname(filePath)
    const { relative, repoCanonical } = collectMarkdownLinks(content)
    for (const link of relative) {
      const resolved = path.resolve(baseDir, link)
      assert.ok(
        fs.existsSync(resolved),
        `Broken relative link "${link}" in ${path.relative(repoRoot, filePath)}`,
      )
    }
    for (const repoRel of repoCanonical) {
      const resolved = path.join(repoRoot, repoRel)
      assert.ok(
        fs.existsSync(resolved),
        `Broken GitHub repo link "${repoRel}" in ${path.relative(repoRoot, filePath)}`,
      )
    }
    for (const { specifier, name, isTypeOnly } of collectImportSymbols(content)) {
      const mod = entrypoints[specifier]
      const declared = dtsExports[specifier]
      if (isTypeOnly) {
        assert.ok(
          declared.has(name),
          `Type symbol "${name}" imported from "${specifier}" in ${path.relative(repoRoot, filePath)} is not exported by dist .d.ts`,
        )
      } else {
        assert.ok(
          Object.prototype.hasOwnProperty.call(mod, name),
          `Runtime symbol "${name}" imported from "${specifier}" in ${path.relative(repoRoot, filePath)} is not exported at runtime`,
        )
      }
    }
  }
})
