# winui-jsx agent plugin

The [winui-jsx skill](skills/winui-jsx/SKILL.md) helps AI coding agents
scaffold, build, style, debug, and test native WinUI 3 desktop apps written in
TypeScript TSX with fine-grained signals. Install it with **one** of these
clients. For lower-level WinRT, Classic COM, or Flat Win32 codegen outside
WinUI, pair it with the `microsoft/dynwinrt` plugin.

### GitHub Copilot CLI

```sh
copilot plugin marketplace add lei9444/winui-jsx
copilot plugin install winui-jsx@winui-jsx
```

### Claude Code

```sh
claude plugin marketplace add lei9444/winui-jsx
claude plugin install winui-jsx@winui-jsx
```

### Codex

```sh
codex plugin marketplace add lei9444/winui-jsx
codex plugin add winui-jsx@winui-jsx
```

Try: "Build a native WinUI 3 todo list page in winui-jsx with Grid layout,
theme tokens, a controlled TextBox, and a keyed For list."
