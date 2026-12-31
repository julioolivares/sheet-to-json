# How to publish a release

A guide for the maintainers of `sheet-to-json`. The commands work in PowerShell and in Bash.

The examples publish version 2.1.0. Use your own version instead.

## Before the release: the commits

The changelog is made from the first line of each commit since the last version, so write it for the people who use the package. Make one commit for each change.

| Commit                                                              | In the changelog | Version |
| ------------------------------------------------------------------- | ---------------- | ------- |
| `fix: ...`                                                          | Bug Fixes        | `patch` |
| `feat: ...`                                                         | Features         | `minor` |
| `feat!: ...`, with `BREAKING CHANGE: ...` at the end of the message | Breaking changes | `major` |
| `test: ...`, `ci: ...`, `doc: ...`, `chore: ...`                    | Not included     | —       |

An example of a breaking change:

```
feat!: require Node.js 24

BREAKING CHANGE: Node.js 22 is not supported. Use version 2.x with it.
```

## Steps

### 1. Update `main`

```bash
git switch main
git pull
git status --short
```

The last command must print nothing. `pnpm publish` stops if there are changes without a commit or new files that Git does not ignore.

Check also that the tests of the last commit passed in [GitHub Actions](https://github.com/julioolivares/sheet-to-json/actions).

### 2. Check your npm account

```bash
npm whoami
```

If it gives an error, use `npm login`.

### 3. Build and test from zero

Delete `dist` first. Everything in that folder is published, also the files of older builds.

```bash
rm -r dist
pnpm install --frozen-lockfile
pnpm build
pnpm test
node tests/large-xlsx-memory.mjs
```

### 4. Check the files of the package

```bash
npm pack --dry-run
```

It must list `dist`, `README.md`, `LICENSE` and `package.json`, without `dist/run.mjs` or `.map` files.

> Do not use `pnpm publish --dry-run` or `npm publish --dry-run` for this. They also run `postpublish`, which pushes to GitHub.

### 5. Preview the changelog

```bash
pnpm conventional-changelog -p conventionalcommits -u --stdout
```

The first section, `Unreleased`, is the new one. It says which type of version you need: `major` with breaking changes, `minor` with features, and `patch` with only fixes.

### 6. Create the version

```bash
npm version minor
```

It changes the version in `package.json`, adds the new section to `CHANGELOG.md`, and creates the commit `2.1.0` and the tag `v2.1.0`. Nothing is published or pushed yet.

To write the notes by hand, as in 2.0.0, add the section at the top of `CHANGELOG.md` and commit it. Then skip the automatic one:

```bash
npm version major --ignore-scripts
```

### 7. Publish

```bash
pnpm publish
```

It builds the library, publishes it to npm, and pushes the commit and the tag to GitHub.

> Use `pnpm`, not `npm`. `npm publish` does not run the script `prepublish`, so it would publish the `dist` that you have, without building it.

### 8. Check the published version

```bash
npm view sheet-to-json version
npx sheet-to-json@latest --version
```

### 9. Create the release in GitHub

1. Open [a new release](https://github.com/julioolivares/sheet-to-json/releases/new) and choose the tag `v2.1.0`.
2. Use `2.1.0` as the title.
3. Paste the section of this version from `CHANGELOG.md`.
4. Select **Publish release**.

## If something goes wrong

**The version is wrong, and it is not published yet.** Delete the tag and the commit, which are only in your computer, and go back to step 5:

```bash
git tag -d v2.1.0
git reset --keep HEAD~1
```

**`pnpm publish` failed before publishing.** If you do not have to change any file, for example because you were not logged in, run it again without repeating step 6. If you have to, delete the tag and the commit as above, make the change, and start again.

**It is published in npm, but the push failed.** Do not publish again. Push the commit and the tag:

```bash
git pull --rebase=false
git push --follow-tags
```

**The published version has a bug.** A version of npm cannot be published twice. Fix it, publish a `patch`, and warn the people who install the wrong one:

```bash
npm deprecate sheet-to-json@2.1.0 "It has a bug. Use 2.1.1"
```
