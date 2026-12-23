import { defineConfig } from "blume";
import { cloudflare } from "blume/deploy";

export default defineConfig({
  title: "hyper-blood",
  description: "Hyper for Blood - one API definition gives a server, OpenAPI, MCP tools, a CLI and typed clients",
  // Blume also takes the favicon from this file.
  logo: "/icon.svg",
  basePath: "/docs",
  content: {
    root: "../docs",
  },
  github: {
    owner: "tunnckoCoreHQ",
    repo: "hyper-blood",
    branch: "master",
    dir: "site",
  },
  theme: {
    accent: "#22d3ee",
    background: "#050b1a",
    mode: "dark",
    toggle: false,
  },
  navigation: {
    actions: [{ href: "/", label: "Docs" }],
  },
  footer: {
    copyright: "Released under the MIT License.",
    links: [{ label: "GitHub", href: "https://github.com/tunnckoCoreHQ/hyper-blood" }],
  },
  agents: {
    llmsTxt: {
      details: "Hyper for Blood - one API definition gives a server, OpenAPI, MCP tools, a CLI and typed clients",
    },
  },
  deployment: cloudflare({
    output: "static",
    site: "https://hyper-blood.wgw.lol",
  }),
});
