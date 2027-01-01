# Setting up for development

You can work in a dev container, which has everything installed, or directly on your computer. The commands are the same in both, and are listed in the [README](../README.md#development).

## With the dev container
You need Docker, and an editor that supports [dev containers](https://containers.dev/supporting), such as VS Code with the Dev Containers extension.

1. Clone the repository and open it in the editor.
2. Choose "Reopen in Container", then one of:
   - **Cleffolio**: uses SQLite. Choose this one unless you are working on the database.
   - **Cleffolio with PostgreSQL**: adds a PostgreSQL server, and `pnpm check` runs the database tests on it as well.
3. Wait for the setup to finish. The first time takes a few minutes. Then every command works, with nothing else to install.

The container has pnpm, the pinned Node.js, the dependencies, Poppler, the Bravura music font and Playwright's Chromium. The editor makes the web app available at http://localhost:5173 on your computer while `pnpm dev` is running.

Without an editor, use the [Dev Container CLI](https://github.com/devcontainers/cli). It doesn't make the ports available on your computer.

```
devcontainer up --workspace-folder .
devcontainer exec --workspace-folder . pnpm check
```

For PostgreSQL, add `--config .devcontainer/postgresql/devcontainer.json` to both.

### Running the app on PostgreSQL
`pnpm dev` uses SQLite in both containers. In the one with PostgreSQL, this uses the server instead:

```
DATABASE_URL=postgres://postgres:postgres@db:5432/cleffolio pnpm dev
```

The data stays when the container is rebuilt. It is in a Docker volume whose name ends in `_devcontainer_postgres`.

### If something is wrong
- **A dependency or Playwright changed on `main`:** rebuild the container, or run `pnpm install` and `pnpm exec playwright install --with-deps chromium` in it.
- **You use the same clone inside and outside the container:** run `pnpm install` each time you switch. The two can't share `node_modules`, so pnpm makes it again.
- **"Permission denied" with rootless Docker:** the container's user can't write to a folder from your computer.
  - For **Cleffolio**, use "Dev Containers: Clone Repository in Container Volume" in VS Code instead. If VS Code can't find Docker, set `dev.containers.dockerSocketPath` to the rootless socket, usually `/run/user/<your user ID>/docker.sock`.
  - **Cleffolio with PostgreSQL** doesn't open from a volume, because it needs the folder from your computer. To test on PostgreSQL, work [without the dev container](#without-the-dev-container) and start only the server in Docker, as in [packages/db](../packages/db/README.md#testing-on-postgresql).

## Without the dev container
1. Install [pnpm](https://pnpm.io/installation) 12. It downloads the pinned Node.js itself.
2. Install the dependencies and the browser for the end-to-end tests:
   ```
   pnpm install
   pnpm exec playwright install chromium
   ```
   On Linux, add `--with-deps` to the second command to install the system libraries that Chromium needs. It asks for your password.
3. Install Poppler and the Bravura font. The app will use them to make thumbnails; nothing needs them yet.
   - Poppler: `sudo apt install poppler-utils` on Debian or Ubuntu, or `brew install poppler` on macOS. `pdftoppm -v` shows whether it works.
   - Bravura: download `Bravura.otf` from [its releases](https://github.com/steinbergmedia/bravura/releases) and install it like any other font. On Linux, put it in `~/.local/share/fonts` and run `fc-cache -f`. `fc-match Bravura` shows whether it works.
4. Optional: to run the database tests on PostgreSQL as well, see [packages/db](../packages/db/README.md#testing-on-postgresql).

Run `pnpm check` to see that it all works.

## Wording
Everything the web app says is in `apps/web/src/messages/en-GB.json`, grouped by screen. That includes errors, labels and text for screen readers. Lint refuses wording that is typed into a screen.

### Adding a message
1. Add it to the group of its screen in `en-GB.json`. Its name says where and how it is used, because that is all a translator sees: `signIn.passwordLabel`, `waiting.checkAgainButton`. Names have only letters and `_`.
2. Use it by that name:
   ```tsx
   const { t } = useTranslation();
   return <Field label={t('signIn.passwordLabel')} />;
   ```

- **A name or other value** goes in a gap: `"introText": "You signed in as {{username}} with a temporary password."`, then `t('chooseOwnPassword.introText', { username })`. Never join a sentence from pieces, because other languages put them in another order.
- **A number** is written `{{count, number}}`, which formats it for the language.
- **Plurals** have one message for each form, and take a `count`. English has `_one` and `_other`. Use the name without the ending: `t('fieldErrors.too_short', { count })`.
- **Dates and numbers outside a message** use `formatDate` and `formatNumber` in `apps/web/src/messages/formats.ts`.
- **Errors from the API, `contracts` and `score-viewer`** come with a code or reason. Add a message for it under `problemNotices`, `fieldErrors` or `scoreErrors`. Their own messages are for developers, so lint refuses to read `.message` in the web app.
- **A link inside a sentence** needs `<Trans>` from `react-i18next`. Nothing uses it yet, and lint refuses it until `tools/eslint/message-values.ts` can check its values.

`pnpm check` fails if a name doesn't exist, a value is left out, or a messages file isn't valid. Another language is a file beside `en-GB.json`, such as `fr.json`. It may lack messages, which then show in English, but can't have any that English doesn't. The app only loads `en-GB.json` so far.

### The test language
A made-up language with longer words and an accent on every letter shows what isn't a message yet, and what doesn't fit. While `pnpm dev` is running, open http://localhost:5173/?testLanguage=on. It stays on in that tab until you open `?testLanguage=off`. It is made from `en-GB.json`, so there is nothing to update, and it isn't in the built app.

`e2e/test-language.spec.ts` opens every screen with it in all three layouts. Add each new screen there, with its errors and other states.
