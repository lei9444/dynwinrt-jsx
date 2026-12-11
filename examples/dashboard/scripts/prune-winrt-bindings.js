'use strict'

const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const [
  sourceRootValue,
  outputRootValue,
  applicationSourceValue,
  reportPathValue,
] = process.argv.slice(2)

if (
  !sourceRootValue ||
  !outputRootValue ||
  !applicationSourceValue ||
  !reportPathValue
) {
  throw new Error(
    'Usage: node prune-winrt-bindings.js <bindings> <output> <application-source> <report>',
  )
}

const sourceRoot = path.resolve(sourceRootValue)
const outputRoot = path.resolve(outputRootValue)
const applicationSource = path.resolve(applicationSourceValue)
const reportPath = path.resolve(reportPathValue)
const indexPath = path.join(sourceRoot, 'index.js')
const runtimeClassesPath = path.join(sourceRoot, '_runtime_classes.js')
const runtimeClassRegisterPattern =
  /^__register\(\s*['"][^'"]+['"]\s*,\s*\(\)\s*=>\s*require\(\s*['"](\.[^'"]+\.[cm]?js)['"]\s*\)/

const frameworkRequired = new Set([
  'Application',
  'Window',
  'createProjectedLifetimeScope',
  'releaseProjected',
])
const frameworkOptional = new Set([
  'AccessibilitySettings',
  'ApplicationTheme',
  'AutomationProperties',
  'Canvas',
  'ElementTheme',
  'Grid',
  'IVector_UIElement',
  'RelativePanel',
  'ResourceDictionary',
  'TextBlock',
  'TitleBarTheme',
  'ToolTipService',
  'UISettings',
  'VariableSizedWrapGrid',
  'disposeComposition',
  'getCompositionOwner',
])
const controlCompanionOptional = new Map([
  ['Grid', ['RowDefinition', 'ColumnDefinition']],
  ['ComboBox', ['Selector']],
  ['ListView', ['Selector']],
  ['GridView', ['Selector']],
  ['FlipView', ['Selector']],
  ['CheckBox', ['ToggleButton']],
  ['RadioButton', ['ToggleButton']],
  ['ToggleButton', ['ToggleButton']],
  [
    'ItemsRepeater',
    [
      'ContentControl',
      'IElementFactory',
      'IObservableVector_Object',
      'StackLayout',
    ],
  ],
  [
    'ItemsView',
    [
      'ItemContainer',
      'IElementFactory',
      'IObservableVector_Object',
    ],
  ],
  ['BreadcrumbBar', ['IObservableVector_Object']],
])
const ignoredProxyProperties = new Set([
  'then',
  'catch',
  'finally',
  'toString',
  'valueOf',
  'hasOwnProperty',
  'constructor',
])
const bindingsImportSpecifiers = new Set([
  '#winapp/bindings',
])
const jsxPackageSpecifiers = new Set([
  'dynwinrt-jsx',
])

function walkFiles(root, predicate) {
  const files = []
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const entryPath = path.join(root, entry.name)
    if (entry.isDirectory()) {
      files.push(...walkFiles(entryPath, predicate))
    } else if (predicate(entryPath)) {
      files.push(entryPath)
    }
  }
  return files
}

function getPropertyNameText(propertyName) {
  if (!propertyName) {
    return null
  }
  if (
    ts.isIdentifier(propertyName) ||
    ts.isStringLiteralLike(propertyName)
  ) {
    return propertyName.text
  }
  return null
}

function isRequireCall(node, matchSpecifier) {
  if (
    !ts.isCallExpression(node) ||
    !ts.isIdentifier(node.expression) ||
    node.expression.text !== 'require' ||
    node.arguments.length !== 1
  ) {
    return null
  }
  const arg = node.arguments[0]
  if (!ts.isStringLiteralLike(arg)) {
    return null
  }
  return matchSpecifier(arg.text) ? arg.text : null
}

function resolveLocalSourceFile(fromFile, specifier, knownFiles) {
  if (!specifier.startsWith('.')) {
    return null
  }
  const base = path.resolve(path.dirname(fromFile), specifier)
  const stripped = base.replace(/\.[cm]?[jt]sx?$/, '')
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.jsx`,
    `${base}.mts`,
    `${base}.cts`,
    `${base}.mjs`,
    `${base}.cjs`,
    `${stripped}.ts`,
    `${stripped}.tsx`,
    `${stripped}.js`,
    `${stripped}.jsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
    path.join(base, 'index.js'),
    path.join(base, 'index.jsx'),
  ]
  return candidates.find((candidate) => knownFiles.has(candidate)) ?? null
}

function isInTypeOnlyContext(node) {
  let current = node.parent
  while (current) {
    if (
      ts.isTypeNode(current) ||
      ts.isInterfaceDeclaration(current) ||
      ts.isTypeAliasDeclaration(current)
    ) {
      return true
    }
    current = current.parent
  }
  return false
}

function isCreateWinUIControlsCall(
  node,
  createWinUIControlsIdentifiers,
  jsxNamespaceIdentifiers,
) {
  if (!ts.isCallExpression(node)) {
    return false
  }
  const callee = node.expression
  if (
    ts.isIdentifier(callee) &&
    createWinUIControlsIdentifiers.has(callee.text)
  ) {
    return true
  }
  if (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    jsxNamespaceIdentifiers.has(callee.expression.text) &&
    callee.name.text === 'createWinUIControls'
  ) {
    return true
  }
  return false
}

function isRunAppCall(
  node,
  runAppIdentifiers,
  jsxNamespaceIdentifiers,
) {
  if (!ts.isCallExpression(node)) {
    return false
  }
  const callee = node.expression
  if (
    ts.isIdentifier(callee) &&
    runAppIdentifiers.has(callee.text)
  ) {
    return true
  }
  if (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    jsxNamespaceIdentifiers.has(callee.expression.text) &&
    callee.name.text === 'runApp'
  ) {
    return true
  }
  return false
}

function collectObjectBindingNames(pattern, outSet) {
  for (const element of pattern.elements) {
    if (element.dotDotDotToken) {
      continue
    }
    const propName = element.propertyName
      ? getPropertyNameText(element.propertyName)
      : ts.isIdentifier(element.name)
        ? element.name.text
        : null
    if (propName && !ignoredProxyProperties.has(propName)) {
      outSet.add(propName)
    }
  }
}

function collectOverrideKeys(callExpr, overrideKeys) {
  const optionsArg = callExpr.arguments[1]
  if (!optionsArg || !ts.isObjectLiteralExpression(optionsArg)) {
    return
  }
  for (const prop of optionsArg.properties) {
    if (
      ts.isPropertyAssignment(prop) &&
      getPropertyNameText(prop.name) === 'overrides' &&
      ts.isObjectLiteralExpression(prop.initializer)
    ) {
      for (const overrideProp of prop.initializer.properties) {
        const key = getPropertyNameText(overrideProp.name)
        if (key) {
          overrideKeys.add(key)
        }
      }
    }
  }
}

function collectApplicationExports() {
  const exports = new Set()
  const overrideControlNames = new Set()
  let usesRunApp = false
  const sourceFiles = walkFiles(
    applicationSource,
    (filePath) => /\.[cm]?[jt]sx?$/.test(filePath),
  )
  const knownFiles = new Set(sourceFiles)

  const fileInfos = new Map()
  for (const filePath of sourceFiles) {
    const sourceText = fs.readFileSync(filePath, 'utf8')
    const sourceFile = ts.createSourceFile(
      filePath,
      sourceText,
      ts.ScriptTarget.Latest,
      true,
      filePath.endsWith('x')
        ? ts.ScriptKind.TSX
        : ts.ScriptKind.TS,
    )

    const namespaceIdentifiers = new Set()
    const controlProxyIdentifiers = new Set()
    const runAppContextIdentifiers = new Set()
    const createWinUIControlsIdentifiers = new Set([
      'createWinUIControls',
    ])
    const runAppIdentifiers = new Set(['runApp'])
    const jsxNamespaceIdentifiers = new Set()
    const exportedControlProxies = new Set()
    const exportedNamespaces = new Set()
    const localImports = [] // { fromFile, importedName, localName }
    const reExports = [] // { fromFile, importedName, exportedName, isStar }

    for (const statement of sourceFile.statements) {
      if (
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteralLike(statement.moduleSpecifier) &&
        !statement.importClause?.isTypeOnly
      ) {
        const specifier = statement.moduleSpecifier.text
        const clause = statement.importClause
        const namedBindings = clause?.namedBindings

        if (bindingsImportSpecifiers.has(specifier)) {
          if (clause?.name) {
            namespaceIdentifiers.add(clause.name.text)
          }
          if (namedBindings && ts.isNamedImports(namedBindings)) {
            for (const element of namedBindings.elements) {
              if (!element.isTypeOnly) {
                exports.add(
                  (element.propertyName ?? element.name).text,
                )
              }
            }
          } else if (
            namedBindings &&
            ts.isNamespaceImport(namedBindings)
          ) {
            namespaceIdentifiers.add(namedBindings.name.text)
          }
          continue
        }

        if (jsxPackageSpecifiers.has(specifier)) {
          if (namedBindings && ts.isNamedImports(namedBindings)) {
            for (const element of namedBindings.elements) {
              if (element.isTypeOnly) {
                continue
              }
              const imported = (
                element.propertyName ?? element.name
              ).text
              if (imported === 'createWinUIControls') {
                createWinUIControlsIdentifiers.add(
                  element.name.text,
                )
              } else if (imported === 'runApp') {
                runAppIdentifiers.add(element.name.text)
              }
            }
          } else if (
            namedBindings &&
            ts.isNamespaceImport(namedBindings)
          ) {
            jsxNamespaceIdentifiers.add(namedBindings.name.text)
          }
          continue
        }

        const resolvedLocal = resolveLocalSourceFile(
          filePath,
          specifier,
          knownFiles,
        )
        if (resolvedLocal) {
          if (clause?.name) {
            localImports.push({
              fromFile: resolvedLocal,
              importedName: 'default',
              localName: clause.name.text,
            })
          }
          if (namedBindings && ts.isNamedImports(namedBindings)) {
            for (const element of namedBindings.elements) {
              if (!element.isTypeOnly) {
                localImports.push({
                  fromFile: resolvedLocal,
                  importedName: (
                    element.propertyName ?? element.name
                  ).text,
                  localName: element.name.text,
                })
              }
            }
          }
        }
      } else if (
        ts.isExportDeclaration(statement) &&
        !statement.isTypeOnly &&
        statement.moduleSpecifier &&
        ts.isStringLiteralLike(statement.moduleSpecifier)
      ) {
        const resolvedLocal = resolveLocalSourceFile(
          filePath,
          statement.moduleSpecifier.text,
          knownFiles,
        )
        if (resolvedLocal) {
          if (!statement.exportClause) {
            reExports.push({
              fromFile: resolvedLocal,
              isStar: true,
            })
          } else if (
            ts.isNamedExports(statement.exportClause)
          ) {
            for (const element of statement.exportClause.elements) {
              if (!element.isTypeOnly) {
                reExports.push({
                  fromFile: resolvedLocal,
                  importedName: (
                    element.propertyName ?? element.name
                  ).text,
                  exportedName: element.name.text,
                  isStar: false,
                })
              }
            }
          }
        }
      }
    }

    // Track CommonJS requires and local variable declarations
    const discoverDeclarations = (node) => {
      if (ts.isVariableDeclaration(node) && node.initializer) {
        const init = node.initializer
        const reqBindings = isRequireCall(init, (spec) =>
          bindingsImportSpecifiers.has(spec),
        )
        if (reqBindings) {
          if (ts.isIdentifier(node.name)) {
            namespaceIdentifiers.add(node.name.text)
          } else if (ts.isObjectBindingPattern(node.name)) {
            collectObjectBindingNames(node.name, exports)
          }
        }
        const reqJsx = isRequireCall(init, (spec) =>
          jsxPackageSpecifiers.has(spec),
        )
        if (reqJsx) {
          if (ts.isIdentifier(node.name)) {
            jsxNamespaceIdentifiers.add(node.name.text)
          } else if (ts.isObjectBindingPattern(node.name)) {
            for (const el of node.name.elements) {
              const prop = el.propertyName
                ? getPropertyNameText(el.propertyName)
                : ts.isIdentifier(el.name)
                  ? el.name.text
                  : null
              if (
                prop === 'createWinUIControls' &&
                ts.isIdentifier(el.name)
              ) {
                createWinUIControlsIdentifiers.add(el.name.text)
              } else if (
                prop === 'runApp' &&
                ts.isIdentifier(el.name)
              ) {
                runAppIdentifiers.add(el.name.text)
              }
            }
          }
        }
        const reqLocalSpec = isRequireCall(init, (spec) =>
          spec.startsWith('.'),
        )
        if (reqLocalSpec) {
          const resolvedLocal = resolveLocalSourceFile(
            filePath,
            reqLocalSpec,
            knownFiles,
          )
          if (resolvedLocal) {
            if (ts.isIdentifier(node.name)) {
              localImports.push({
                fromFile: resolvedLocal,
                importedName: 'default',
                localName: node.name.text,
              })
            } else if (ts.isObjectBindingPattern(node.name)) {
              for (const el of node.name.elements) {
                if (ts.isIdentifier(el.name)) {
                  const imported = el.propertyName
                    ? getPropertyNameText(el.propertyName)
                    : el.name.text
                  if (imported) {
                    localImports.push({
                      fromFile: resolvedLocal,
                      importedName: imported,
                      localName: el.name.text,
                    })
                  }
                }
              }
            }
          }
        }

        if (
          isCreateWinUIControlsCall(
            init,
            createWinUIControlsIdentifiers,
            jsxNamespaceIdentifiers,
          )
        ) {
          collectOverrideKeys(init, overrideControlNames)
          if (ts.isIdentifier(node.name)) {
            controlProxyIdentifiers.add(node.name.text)
          } else if (ts.isObjectBindingPattern(node.name)) {
            collectObjectBindingNames(node.name, exports)
          }
        }
      }

      // Track runApp({ ..., root: ({ ui: UI }) => <UI.Button /> }) and root: (ctx) => <ctx.ui.Button />
      if (
        isRunAppCall(
          node,
          runAppIdentifiers,
          jsxNamespaceIdentifiers,
        )
      ) {
        usesRunApp = true
        const firstArg = node.arguments[0]
        if (firstArg && ts.isObjectLiteralExpression(firstArg)) {
          for (const prop of firstArg.properties) {
            if (
              (ts.isPropertyAssignment(prop) ||
                ts.isMethodDeclaration(prop)) &&
              getPropertyNameText(prop.name) === 'root'
            ) {
              const fn = ts.isPropertyAssignment(prop)
                ? prop.initializer
                : prop
              if (
                ts.isArrowFunction(fn) ||
                ts.isFunctionExpression(fn) ||
                ts.isMethodDeclaration(fn)
              ) {
                const firstParam = fn.parameters[0]
                if (firstParam) {
                  if (ts.isIdentifier(firstParam.name)) {
                    runAppContextIdentifiers.add(
                      firstParam.name.text,
                    )
                  } else if (
                    ts.isObjectBindingPattern(firstParam.name)
                  ) {
                    for (const el of firstParam.name.elements) {
                      const propName = el.propertyName
                        ? getPropertyNameText(el.propertyName)
                        : ts.isIdentifier(el.name)
                          ? el.name.text
                          : null
                      if (
                        propName === 'ui' &&
                        ts.isIdentifier(el.name)
                      ) {
                        controlProxyIdentifiers.add(el.name.text)
                      } else if (
                        propName === 'bindings' &&
                        ts.isIdentifier(el.name)
                      ) {
                        namespaceIdentifiers.add(el.name.text)
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }

      ts.forEachChild(node, discoverDeclarations)
    }
    discoverDeclarations(sourceFile)

    fileInfos.set(filePath, {
      filePath,
      sourceFile,
      namespaceIdentifiers,
      controlProxyIdentifiers,
      runAppContextIdentifiers,
      exportedControlProxies,
      exportedNamespaces,
      localImports,
      reExports,
    })
  }

  // Propagate local aliases, exports, and cross-file imports to a fixed point
  let changed = true
  while (changed) {
    changed = false
    for (const info of fileInfos.values()) {
      // 1. Propagate local variable aliases (const B = WinUIBindings; const C = UI;)
      const propagateLocalAliases = (node) => {
        if (
          ts.isVariableDeclaration(node) &&
          node.initializer &&
          ts.isIdentifier(node.name) &&
          ts.isIdentifier(node.initializer)
        ) {
          const rhs = node.initializer.text
          const lhs = node.name.text
          if (
            info.namespaceIdentifiers.has(rhs) &&
            !info.namespaceIdentifiers.has(lhs)
          ) {
            info.namespaceIdentifiers.add(lhs)
            changed = true
          }
          if (
            info.controlProxyIdentifiers.has(rhs) &&
            !info.controlProxyIdentifiers.has(lhs)
          ) {
            info.controlProxyIdentifiers.add(lhs)
            changed = true
          }
        }
        ts.forEachChild(node, propagateLocalAliases)
      }
      propagateLocalAliases(info.sourceFile)

      // 2. Discover exported proxies/namespaces from this file
      for (const stmt of info.sourceFile.statements) {
        const hasExportModifier =
          ts.canHaveModifiers(stmt) &&
          ts.getModifiers(stmt)?.some(
            (m) => m.kind === ts.SyntaxKind.ExportKeyword,
          )
        if (hasExportModifier && ts.isVariableStatement(stmt)) {
          for (const decl of stmt.declarationList.declarations) {
            if (!ts.isIdentifier(decl.name)) {
              continue
            }
            const name = decl.name.text
            if (
              info.controlProxyIdentifiers.has(name) &&
              !info.exportedControlProxies.has(name)
            ) {
              info.exportedControlProxies.add(name)
              changed = true
            }
            if (
              info.namespaceIdentifiers.has(name) &&
              !info.exportedNamespaces.has(name)
            ) {
              info.exportedNamespaces.add(name)
              changed = true
            }
          }
        } else if (
          ts.isExportDeclaration(stmt) &&
          !stmt.moduleSpecifier &&
          stmt.exportClause &&
          ts.isNamedExports(stmt.exportClause)
        ) {
          for (const el of stmt.exportClause.elements) {
            const local = (el.propertyName ?? el.name).text
            const exported = el.name.text
            if (
              info.controlProxyIdentifiers.has(local) &&
              !info.exportedControlProxies.has(exported)
            ) {
              info.exportedControlProxies.add(exported)
              changed = true
            }
            if (
              info.namespaceIdentifiers.has(local) &&
              !info.exportedNamespaces.has(exported)
            ) {
              info.exportedNamespaces.add(exported)
              changed = true
            }
          }
        } else if (
          ts.isExportAssignment(stmt) &&
          ts.isIdentifier(stmt.expression)
        ) {
          const name = stmt.expression.text
          if (
            info.controlProxyIdentifiers.has(name) &&
            !info.exportedControlProxies.has('default')
          ) {
            info.exportedControlProxies.add('default')
            changed = true
          }
          if (
            info.namespaceIdentifiers.has(name) &&
            !info.exportedNamespaces.has('default')
          ) {
            info.exportedNamespaces.add('default')
            changed = true
          }
        } else if (
          ts.isExpressionStatement(stmt) &&
          ts.isBinaryExpression(stmt.expression) &&
          stmt.expression.operatorToken.kind ===
            ts.SyntaxKind.EqualsToken
        ) {
          const left = stmt.expression.left
          const right = stmt.expression.right
          if (
            ts.isPropertyAccessExpression(left) &&
            ts.isIdentifier(left.expression) &&
            left.expression.text === 'exports' &&
            ts.isIdentifier(right)
          ) {
            const exported = left.name.text
            const local = right.text
            if (
              info.controlProxyIdentifiers.has(local) &&
              !info.exportedControlProxies.has(exported)
            ) {
              info.exportedControlProxies.add(exported)
              changed = true
            }
            if (
              info.namespaceIdentifiers.has(local) &&
              !info.exportedNamespaces.has(exported)
            ) {
              info.exportedNamespaces.add(exported)
              changed = true
            }
          } else if (
            ts.isPropertyAccessExpression(left) &&
            ts.isIdentifier(left.expression) &&
            left.expression.text === 'module' &&
            left.name.text === 'exports' &&
            ts.isObjectLiteralExpression(right)
          ) {
            for (const prop of right.properties) {
              if (
                ts.isShorthandPropertyAssignment(prop) &&
                ts.isIdentifier(prop.name)
              ) {
                const name = prop.name.text
                if (
                  info.controlProxyIdentifiers.has(name) &&
                  !info.exportedControlProxies.has(name)
                ) {
                  info.exportedControlProxies.add(name)
                  changed = true
                }
                if (
                  info.namespaceIdentifiers.has(name) &&
                  !info.exportedNamespaces.has(name)
                ) {
                  info.exportedNamespaces.add(name)
                  changed = true
                }
              } else if (
                ts.isPropertyAssignment(prop) &&
                ts.isIdentifier(prop.initializer)
              ) {
                const exported = getPropertyNameText(prop.name)
                const local = prop.initializer.text
                if (exported) {
                  if (
                    info.controlProxyIdentifiers.has(local) &&
                    !info.exportedControlProxies.has(exported)
                  ) {
                    info.exportedControlProxies.add(exported)
                    changed = true
                  }
                  if (
                    info.namespaceIdentifiers.has(local) &&
                    !info.exportedNamespaces.has(exported)
                  ) {
                    info.exportedNamespaces.add(exported)
                    changed = true
                  }
                }
              }
            }
          }
        }
      }

      // 3. Propagate re-exports
      for (const reExport of info.reExports) {
        const target = fileInfos.get(reExport.fromFile)
        if (!target) {
          continue
        }
        if (reExport.isStar) {
          for (const name of target.exportedControlProxies) {
            if (
              name !== 'default' &&
              !info.exportedControlProxies.has(name)
            ) {
              info.exportedControlProxies.add(name)
              changed = true
            }
          }
          for (const name of target.exportedNamespaces) {
            if (
              name !== 'default' &&
              !info.exportedNamespaces.has(name)
            ) {
              info.exportedNamespaces.add(name)
              changed = true
            }
          }
        } else {
          if (
            target.exportedControlProxies.has(
              reExport.importedName,
            ) &&
            !info.exportedControlProxies.has(
              reExport.exportedName,
            )
          ) {
            info.exportedControlProxies.add(reExport.exportedName)
            changed = true
          }
          if (
            target.exportedNamespaces.has(
              reExport.importedName,
            ) &&
            !info.exportedNamespaces.has(reExport.exportedName)
          ) {
            info.exportedNamespaces.add(reExport.exportedName)
            changed = true
          }
        }
      }

      // 4. Propagate local imports from sibling modules
      for (const imp of info.localImports) {
        const target = fileInfos.get(imp.fromFile)
        if (!target) {
          continue
        }
        if (
          target.exportedControlProxies.has(imp.importedName) &&
          !info.controlProxyIdentifiers.has(imp.localName)
        ) {
          info.controlProxyIdentifiers.add(imp.localName)
          changed = true
        }
        if (
          target.exportedNamespaces.has(imp.importedName) &&
          !info.namespaceIdentifiers.has(imp.localName)
        ) {
          info.namespaceIdentifiers.add(imp.localName)
          changed = true
        }
      }
    }
  }

  // Final pass: collect property accesses, JSX member tags (<UI.Button />), element accesses, and destructuring
  for (const info of fileInfos.values()) {
    const visit = (node) => {
      if (isInTypeOnlyContext(node)) {
        return
      }
      if (ts.isPropertyAccessExpression(node)) {
        const expr = node.expression
        const propName = node.name.text
        if (ts.isIdentifier(expr)) {
          if (info.namespaceIdentifiers.has(expr.text)) {
            exports.add(propName)
          } else if (
            info.controlProxyIdentifiers.has(expr.text) &&
            !ignoredProxyProperties.has(propName) &&
            !overrideControlNames.has(propName)
          ) {
            exports.add(propName)
          }
        } else if (
          ts.isPropertyAccessExpression(expr) &&
          ts.isIdentifier(expr.expression) &&
          info.runAppContextIdentifiers.has(
            expr.expression.text,
          ) &&
          (expr.name.text === 'ui' ||
            expr.name.text === 'bindings') &&
          !ignoredProxyProperties.has(propName) &&
          !overrideControlNames.has(propName)
        ) {
          exports.add(propName)
        }
      } else if (
        ts.isElementAccessExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.argumentExpression &&
        ts.isStringLiteralLike(node.argumentExpression)
      ) {
        const exprName = node.expression.text
        const propName = node.argumentExpression.text
        if (
          info.namespaceIdentifiers.has(exprName) ||
          (info.controlProxyIdentifiers.has(exprName) &&
            !ignoredProxyProperties.has(propName) &&
            !overrideControlNames.has(propName))
        ) {
          exports.add(propName)
        }
      } else if (
        ts.isVariableDeclaration(node) &&
        ts.isObjectBindingPattern(node.name) &&
        node.initializer &&
        ts.isIdentifier(node.initializer)
      ) {
        const rhs = node.initializer.text
        if (
          info.namespaceIdentifiers.has(rhs) ||
          info.controlProxyIdentifiers.has(rhs)
        ) {
          collectObjectBindingNames(node.name, exports)
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(info.sourceFile)
  }

  return { exports, usesRunApp }
}

function isNativeEsmBindings() {
  const pkgPath = path.join(sourceRoot, 'package.json')
  if (fs.existsSync(pkgPath)) {
    try {
      const manifest = JSON.parse(
        fs.readFileSync(pkgPath, 'utf8'),
      )
      if (manifest.type === 'module') {
        return true
      }
    } catch {
      // Fall through to index inspection.
    }
  }
  if (!fs.existsSync(indexPath)) {
    return false
  }
  const indexSource = fs.readFileSync(indexPath, 'utf8')
  return (
    !/__exportLazy\s*\(/.test(indexSource) &&
    /^\s*export\s+(?:\{|const|let|var|function|class|\*)/m.test(
      indexSource,
    )
  )
}

function collectEsmExportNames() {
  if (!fs.existsSync(indexPath)) {
    return []
  }
  const sourceText = fs.readFileSync(indexPath, 'utf8')
  const sf = ts.createSourceFile(
    indexPath,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.JS,
  )
  const names = new Set()
  for (const stmt of sf.statements) {
    if (
      ts.isExportDeclaration(stmt) &&
      stmt.exportClause &&
      ts.isNamedExports(stmt.exportClause)
    ) {
      for (const el of stmt.exportClause.elements) {
        names.add(el.name.text)
      }
    }
  }
  return [...names].sort()
}

function copyNativeEsmRuntimeFiles() {
  const runtimeFiles = walkFiles(
    sourceRoot,
    (filePath) => {
      if (!fs.statSync(filePath).isFile()) {
        return false
      }
      if (
        /\.d\.[cm]?ts(?:\.map)?$/i.test(filePath) ||
        /\.js\.map$/i.test(filePath)
      ) {
        return false
      }
      return /\.(?:[cm]?js|json)$/i.test(filePath)
    },
  )
  recreateDirectory(outputRoot)
  for (const sourcePath of runtimeFiles) {
    const relativePath = path.relative(sourceRoot, sourcePath)
    const destination = path.join(outputRoot, relativePath)
    fs.mkdirSync(path.dirname(destination), { recursive: true })
    fs.copyFileSync(sourcePath, destination)
  }
  return runtimeFiles
}

function readExportMap() {
  const indexSource = fs.readFileSync(indexPath, 'utf8')
  const exportMap = new Map()
  const pattern =
    /__exportLazy\(\s*['"]([^'"]+)['"]\s*,\s*(?:\(\)\s*=>\s*require\(\s*['"](\.[^'"]+\.[cm]?js)['"]\s*\)|['"](\.[^'"]+\.[cm]?js)['"])\s*\);/g
  for (const match of indexSource.matchAll(pattern)) {
    exportMap.set(match[1], match[2] ?? match[3])
  }
  return exportMap
}

function resolveRelativeModule(fromFile, specifier) {
  const candidate = path.resolve(path.dirname(fromFile), specifier)
  const candidates = path.extname(candidate)
    ? [candidate]
    : [`${candidate}.js`, `${candidate}.cjs`, `${candidate}.json`]
  const resolved = candidates.find((value) => fs.existsSync(value))
  if (!resolved) {
    throw new Error(
      `Generated binding ${fromFile} requires missing module ${specifier}.`,
    )
  }
  if (
    resolved !== sourceRoot &&
    !resolved.startsWith(`${sourceRoot}${path.sep}`)
  ) {
    throw new Error(
      `Generated binding dependency escapes the binding root: ${resolved}`,
    )
  }
  return resolved
}

function collectRuntimeFiles(seedFiles) {
  const reached = new Set()
  const pending = [...seedFiles]
  const requirePattern =
    /require\(\s*['"](\.[^'"]+)['"]\s*\)/g
  while (pending.length > 0) {
    const filePath = pending.pop()
    if (reached.has(filePath)) {
      continue
    }
    reached.add(filePath)
    const ext = path.extname(filePath)
    if (ext !== '.js' && ext !== '.cjs') {
      continue
    }
    const source = fs.readFileSync(filePath, 'utf8')
    const scanSource =
      filePath === runtimeClassesPath
        ? source
            .split(/\r?\n/)
            .filter((line) => !runtimeClassRegisterPattern.test(line))
            .join('\n')
        : source
    for (const match of scanSource.matchAll(requirePattern)) {
      const dependency = resolveRelativeModule(
        filePath,
        match[1],
      )
      if (!reached.has(dependency)) {
        pending.push(dependency)
      }
    }
  }
  return reached
}

function recreateDirectory(directory) {
  fs.rmSync(directory, { recursive: true, force: true })
  fs.mkdirSync(directory, { recursive: true })
}

function copyRuntimeFiles(files) {
  for (const sourcePath of files) {
    const relativePath = path.relative(sourceRoot, sourcePath)
    const destination = path.join(outputRoot, relativePath)
    fs.mkdirSync(path.dirname(destination), { recursive: true })
    if (sourcePath === runtimeClassesPath) {
      const sourceText = fs.readFileSync(sourcePath, 'utf8')
      const filteredLines = sourceText.split(/\r?\n/).filter((line) => {
        const match = runtimeClassRegisterPattern.exec(line)
        if (!match) {
          return true
        }
        const target = resolveRelativeModule(sourcePath, match[1])
        return files.has(target)
      })
      fs.writeFileSync(destination, filteredLines.join('\n'), 'utf8')
      continue
    }
    fs.copyFileSync(sourcePath, destination)
  }
}

function sumBytes(files) {
  return [...files].reduce(
    (total, filePath) => total + fs.statSync(filePath).size,
    0,
  )
}

if (isNativeEsmBindings()) {
  copyNativeEsmRuntimeFiles()
  const allGeneratedFiles = walkFiles(
    sourceRoot,
    (filePath) => fs.statSync(filePath).isFile(),
  )
  const outputFiles = walkFiles(
    outputRoot,
    (filePath) => fs.statSync(filePath).isFile(),
  )
  const report = {
    schemaVersion: 1,
    mode: 'native-esm-passthrough',
    sourceRoot,
    applicationSource,
    selectedExports: collectEsmExportNames(),
    source: {
      files: allGeneratedFiles.length,
      bytes: sumBytes(allGeneratedFiles),
    },
    runtime: {
      files: outputFiles.length,
      bytes: sumBytes(outputFiles),
    },
  }
  const savedBytes = report.source.bytes - report.runtime.bytes
  report.saved = {
    files: report.source.files - report.runtime.files,
    bytes: savedBytes,
    percent:
      report.source.bytes > 0
        ? Math.round((savedBytes / report.source.bytes) * 1000) /
          10
        : 0,
  }
  fs.mkdirSync(path.dirname(reportPath), { recursive: true })
  fs.writeFileSync(
    reportPath,
    `${JSON.stringify(report, null, 2)}\n`,
    'utf8',
  )
  console.log(JSON.stringify(report))
  process.exit(0)
}

const exportMap = readExportMap()
const {
  exports: applicationExports,
  usesRunApp,
} = collectApplicationExports()
const selectedExports = new Set([
  ...applicationExports,
  ...frameworkRequired,
])
for (const name of frameworkOptional) {
  if (exportMap.has(name)) {
    selectedExports.add(name)
  }
}
if (usesRunApp) {
  for (const runAppOptional of [
    'MicaBackdrop',
    'DesktopAcrylicBackdrop',
    'TitleBarTheme',
  ]) {
    if (exportMap.has(runAppOptional)) {
      selectedExports.add(runAppOptional)
    }
  }
}
for (const name of [...selectedExports]) {
  const companions = controlCompanionOptional.get(name)
  if (!companions) {
    continue
  }
  for (const companion of companions) {
    if (exportMap.has(companion)) {
      selectedExports.add(companion)
    }
  }
}
const missing = [...selectedExports]
  .filter((name) => !exportMap.has(name))
  .sort()
if (missing.length > 0) {
  throw new Error(
    `Generated binding exports are missing: ${missing.join(', ')}`,
  )
}

const seedFiles = new Set(
  [...selectedExports].map((name) =>
    resolveRelativeModule(indexPath, exportMap.get(name))),
)
const runtimeFiles = collectRuntimeFiles(seedFiles)
recreateDirectory(outputRoot)
copyRuntimeFiles(runtimeFiles)

const sortedExports = [...selectedExports].sort()
const indexLines = [
  '// Generated runtime binding index - declarations and unreachable modules pruned',
  'const __exportLazy = (name, load) => {',
  '    let mod;',
  '    Object.defineProperty(exports, name, {',
  '        enumerable: true,',
  '        configurable: true,',
  '        get() { return (mod ??= load())[name]; },',
  '    });',
  '};',
]
for (const name of sortedExports) {
  indexLines.push(
    `__exportLazy(${JSON.stringify(name)}, () => require(${JSON.stringify(exportMap.get(name))}));`,
  )
}
if (sortedExports.length > 0) {
  indexLines.push('0 && (module.exports = {')
  for (const name of sortedExports) {
    indexLines.push(`    ${name},`)
  }
  indexLines.push('});')
}
indexLines.push('')
fs.writeFileSync(
  path.join(outputRoot, 'index.js'),
  indexLines.join('\n'),
  'utf8',
)

const allGeneratedFiles = walkFiles(
  sourceRoot,
  (filePath) => fs.statSync(filePath).isFile(),
)
const outputFiles = walkFiles(
  outputRoot,
  (filePath) => fs.statSync(filePath).isFile(),
)
const report = {
  schemaVersion: 1,
  mode: 'cjs-pruned',
  sourceRoot,
  applicationSource,
  selectedExports: [...selectedExports].sort(),
  source: {
    files: allGeneratedFiles.length,
    bytes: sumBytes(allGeneratedFiles),
  },
  runtime: {
    files: outputFiles.length,
    bytes: sumBytes(outputFiles),
  },
}
const savedBytes = report.source.bytes - report.runtime.bytes
report.saved = {
  files: report.source.files - report.runtime.files,
  bytes: savedBytes,
  percent: Math.round(
    savedBytes / report.source.bytes * 1000,
  ) / 10,
}
fs.mkdirSync(path.dirname(reportPath), { recursive: true })
fs.writeFileSync(
  reportPath,
  `${JSON.stringify(report, null, 2)}\n`,
  'utf8',
)
console.log(JSON.stringify(report))
