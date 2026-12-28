# Security

Please [report a security problem privately](https://github.com/imoDDomi/Domi-Website/security/advisories/new).
Include the affected revision, the component and the impact. Omit credentials, personal
information and private infrastructure details. Please use a local copy for testing.

The maintained version is the latest revision of `master`. Only the contents of
`dist/` belong on the public web server. The editor, preview server, build tools,
source files and deployment configuration stay outside the web root.

Everything committed to this repository is public, including past revisions.
The editor's *private* and *confidential* options affect how a project is displayed.
They do not restrict access to its description, source JSON or committed images.

## Maintenance

- Review changes to workflows, deployment configuration, dependencies, vendored
  scripts and the local editor before merging. Check the workflow changes before
  approving any external contributor's Actions run.
- Keep Actions restricted to GitHub-owned actions pinned to full commit SHAs.
  Leave the default workflow token read-only and PR approval by Actions disabled.
- Keep secret scanning, push protection, Dependabot alerts, security updates
  and GitHub-hosted CodeQL enabled. Revoke any exposed token at its issuer first.
  Deleting the file leaves the token in history.
- Run `npm audit` for the lockfile. Three.js is vendored separately. Verify its
  upstream release, license and advisories when updating [the assets](docs/CREDITS.md).

See [deployment instructions](docs/DEPLOYMENT.md) for the production boundary.
