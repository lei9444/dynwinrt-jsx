# dynwinrt-jsx agent plugin

The [dynwinrt-jsx skill](skills/dynwinrt-jsx/SKILL.md) helps AI coding agents
scaffold, build, style, debug, and test native WinUI 3 desktop apps written in
TypeScript TSX with fine-grained signals. Install it with **one** of these
clients. For lower-level WinRT, Classic COM, or Flat Win32 codegen outside
WinUI, pair it with the `microsoft/dynwinrt` plugin.

### GitHub Copilot CLI

```sh
copilot plugin marketplace add lei9444/dynwinrt-jsx
copilot plugin install dynwinrt-jsx@dynwinrt-jsx
```

### Claude Code

```sh
claude plugin marketplace add lei9444/dynwinrt-jsx
claude plugin install dynwinrt-jsx@dynwinrt-jsx
```

### Codex

```sh
codex plugin marketplace add lei9444/dynwinrt-jsx
codex plugin add dynwinrt-jsx@dynwinrt-jsx
```

Try: "Build a native WinUI 3 todo list page in dynwinrt-jsx with Grid layout,
theme tokens, a controlled TextBox, and a keyed For list."
