# hyper-blood

This vault says how hyper-blood is built and why: the reasons, the boundaries, and the decisions that the code cannot say. The source, the manifests, and the file tree say the rest.

The documents for users are in [[docs/index.md]]. The glossary at [[docs/reference/glossary.md]] owns the terms.

- [[overview]]: what hyper-blood is for, and its parts
- [[clients]]: how a client is written for each language, and what proves it
- [[store]]: what plugins keep between requests
- [[jose]]: the keys and the tokens, and where RS256 comes from
- [[oauth]]: how people sign in at a provider, and how an API takes its tokens
- [[oauth-provider]]: how the OAuth provider keeps a sign-in, and what it leaves to the app
- [[sessions]]: how sessions, passwords, keys and webhooks find the caller
- [[passkeys]]: how a device signs a person in, and why the app writes so little
- [[development]]: the conventions, the checks, and the merge
- [[openapi]]: the OpenAPI document and JSON Schema
- [[website]]: the site, its previews, and its deploys
- [[release]]: the nightly and the stable release
- [[mcp]]: the tools for models, and why a call has one path
- [[http-plugins]]: what the HTTP plugins refuse, and why
- [[testing]]: the test kit, and what its fuzzer can prove
- [[cli]]: the commands of an app, and the CLI for an API
- [[adr]]: the decisions
