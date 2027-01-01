# Releasing `winui-jsx` and `winui-jsx-bindings`

## Local verification before tagging

Prepare and verify the `winui-jsx` tarball and manifest locally without
publishing:

```powershell
npm run release:prepare
```

The script:

1. runs `npm run check` (`typecheck`, full test suite, documentation & public API baseline);
2. verifies that `CHANGELOG.md` contains a `## <version>` section for `package.json`;
3. packs `winui-jsx-<version>.tgz` and checks required entry points, templates, and docs;
4. writes SHA-256 digests and commit metadata to `release-manifest.json`.

## Automated npm + GitHub Release workflow

`.github/workflows/release.yml` coordinates both packages in dependency order:

1. **`build-bindings`**: installs pinned `@microsoft/winappcli` + `@microsoft/dynwinrt-codegen`, generates & verifies pure-JS `winui-jsx-bindings-<version>.tgz` (zero native binaries).
2. **`prepare-core`**: runs `scripts/prepare-release.ps1` and packs `winui-jsx-<version>.tgz` + `release-manifest.json`.
3. **`publish`**: publishes `winui-jsx-bindings` first and `winui-jsx` second to `https://registry.npmjs.org` with `--provenance --access public`, then creates the GitHub Release attaching both tarballs and `release-manifest.json`.

### Authentication (OIDC Trusted Publishing or `NPM_TOKEN`)

The workflow supports both authentication methods automatically:

- **Recommended — npm Trusted Publishing (OIDC, no long-lived secret)**:
  - For first-time package creation on npmjs.com (packages that do not exist yet), either publish `0.1.0` once using a granular `NPM_TOKEN` Secret and then configure Trusted Publishers on npmjs.com for `winui-jsx` and `winui-jsx-bindings` pointing to `lei9444/winui-jsx` / `release.yml`, and delete `NPM_TOKEN` afterward.
- **Classic token — `NPM_TOKEN` Repository Secret**:
  - Add a granular npm publish token as repository secret `NPM_TOKEN`; the workflow uses it automatically when present.

### Triggering a dry-run or live release

- **Dry-run (no npm publish)**: GitHub Actions → **Release packages** → **Run workflow** with `publish_npm: false`.
- **Live release**: push a matching tag (for example `v0.1.0`):

```powershell
git tag v0.1.0
git push origin v0.1.0
```

For updating only `winui-jsx-bindings` (e.g. a new Windows App SDK baseline without changing `winui-jsx`), use `.github/workflows/winui-bindings.yml` (`winui-bindings-v*` tag or manual dispatch).

For x64/ARM64 Dashboard MSIX packages and multi-architecture bundles, see `docs/sea-packaging.md`.
